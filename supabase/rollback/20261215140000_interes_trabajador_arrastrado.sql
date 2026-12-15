-- Vuelta atrás de supabase/migrations/20261215140000_interes_trabajador_arrastrado.sql (T-24).
-- Devuelve renovar_prestamo, anular_renovacion (copias de 20261215120000_renovacion.sql) y la vista
-- ciclos_caja (copia de 20261207180000_trabajadores.sql) a como estaban, y quita la columna
-- prestamos.interes_trabajador_arrastrado. Ojo: lo arrastrado en el ciclo vigente de un préstamo
-- renovado se pierde (vuelve a contar como del dueño); los eventos ya guardados no cambian.
-- Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261215140000';

begin;

create or replace view public.ciclos_caja with (security_invoker = true) as
with inicio as (
  select min(m.fecha) as fecha from public.movimientos_caja m where m.tipo = 'ingreso'
),
ciclos as (
  select
    q.prestamo_id,
    p.estado,
    q.ciclo,
    sum(q.valor)::bigint as total,
    coalesce((
      select sum(a.valor) from public.abonos a
      where a.prestamo_id = q.prestamo_id and a.ciclo = q.ciclo
    ), 0)::bigint as abonado,
    coalesce((
      select sum(a.valor) from public.abonos a, inicio i
      where a.prestamo_id = q.prestamo_id and a.ciclo = q.ciclo and a.fecha >= i.fecha
    ), 0)::bigint as abonado_en_caja,
    case
      when q.ciclo = 1 then coalesce(
        (select (e.datos ->> 'capital')::bigint from public.eventos e
         where e.prestamo_id = q.prestamo_id and e.tipo = 'creacion'
         order by e.id limit 1),
        case when p.ciclo = 1 then p.capital end
      )
      else (
        select (e.datos ->> 'entregado')::bigint from public.eventos e
        where e.prestamo_id = q.prestamo_id and e.tipo = 'renovacion'
          and (e.datos ->> 'ciclo')::integer = q.ciclo
        order by e.id desc limit 1
      )
    end as entregado,
    case
      when q.ciclo = p.ciclo then p.desembolso
      when q.ciclo = 1 then (
        select coalesce((e.datos ->> 'desembolso')::date, (e.creado_en at time zone 'America/Bogota')::date)
        from public.eventos e
        where e.prestamo_id = q.prestamo_id and e.tipo = 'creacion'
        order by e.id limit 1
      )
      else (
        select coalesce((e.datos ->> 'desembolso')::date, (e.creado_en at time zone 'America/Bogota')::date)
        from public.eventos e
        where e.prestamo_id = q.prestamo_id and e.tipo = 'renovacion'
          and (e.datos ->> 'ciclo')::integer = q.ciclo
        order by e.id desc limit 1
      )
    end as desembolso,
    p.trabajador_id,
    case
      when q.ciclo = p.ciclo then p.interes - p.interes_dueno
      else coalesce((
        select (e.datos ->> 'interes_trabajador')::bigint from public.eventos e
        where e.prestamo_id = q.prestamo_id
          and ((q.ciclo = 1 and e.tipo = 'creacion')
            or (e.tipo = 'renovacion' and (e.datos ->> 'ciclo')::integer = q.ciclo))
        order by e.id desc limit 1
      ), 0)
    end as interes_trabajador
  from public.cuotas q
  join public.prestamos p on p.id = q.prestamo_id
  group by q.prestamo_id, p.estado, p.ciclo, p.capital, p.desembolso, p.trabajador_id, p.interes,
    p.interes_dueno, q.ciclo
)
select
  c.prestamo_id,
  c.estado,
  c.ciclo,
  c.total,
  c.abonado,
  c.entregado,
  c.desembolso,
  coalesce(c.desembolso >= i.fecha, false) as en_caja,
  c.abonado_en_caja,
  c.trabajador_id,
  c.interes_trabajador::bigint as interes_trabajador
from ciclos c cross join inicio i;

comment on view public.ciclos_caja is 'Por préstamo y ciclo: total, abonado, dinero entregado, desde cuándo y qué parte pasó por la caja, trabajador e interés del trabajador (R-14, R-15). Respeta RLS (security_invoker).';

create or replace function public.renovar_prestamo(
  p_prestamo_id uuid,
  p_entregado bigint,
  p_meses integer,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_tasa_dueno integer,
  p_saldo_visto bigint,
  p_total_visto bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_saldo bigint;
  v_capital bigint;
  v_interes bigint;
  v_total bigint;
  v_cuotas integer;
  v_valor_cuota bigint;
  v_ultima bigint;
  v_ciclo integer;
  v_interes_dueno bigint;
begin
  -- security definer se salta RLS: el rol se revisa aquí.
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador renueva préstamos' using errcode = '42501';
  end if;

  select * into v_prestamo from public.prestamos where id = p_prestamo_id for update;
  if not found then
    raise exception 'El préstamo no existe' using errcode = 'PR001';
  end if;
  if v_prestamo.estado <> 'activo' then
    raise exception 'Solo se renuevan préstamos activos (este está %).', v_prestamo.estado
      using errcode = 'PR001';
  end if;

  select coalesce(sum(q.valor), 0) - coalesce((
    select sum(a.valor) from public.abonos a
    where a.prestamo_id = p_prestamo_id and a.ciclo = v_prestamo.ciclo
  ), 0)
    into v_saldo
  from public.cuotas q
  where q.prestamo_id = p_prestamo_id and q.ciclo = v_prestamo.ciclo;

  if v_saldo <= 0 then
    raise exception 'Este préstamo ya está pagado: hazle un préstamo nuevo.' using errcode = 'PR001';
  end if;
  if p_saldo_visto is distinct from v_saldo then
    raise exception 'El saldo cambió mientras renovabas (ahora es %). Revisa y vuelve a intentar.',
      v_saldo using errcode = 'PR001';
  end if;
  if p_entregado is null or p_entregado <= 0 then
    raise exception 'Para renovar hay que entregarle dinero nuevo.' using errcode = 'PR001';
  end if;
  if p_meses is null or p_meses not between 1 and 12 then
    raise exception 'El plazo es de 1 a 12 meses.' using errcode = 'PR001';
  end if;
  if p_frecuencia is null then
    raise exception 'Elige la frecuencia de pago.' using errcode = 'PR001';
  end if;
  if p_tasa is null or p_tasa < 0 then
    raise exception 'Escribe el interés mensual.' using errcode = 'PR001';
  end if;

  v_capital := v_saldo + p_entregado;
  if v_capital > 10000000 then
    raise exception 'Con lo entregado, el préstamo queda en % y el máximo es 10.000.000.', v_capital
      using errcode = 'PR001';
  end if;
  if v_capital::numeric * p_tasa * p_meses > 9007199254740991 then
    raise exception 'La tasa es demasiado alta para calcular el préstamo.' using errcode = 'PR001';
  end if;

  if v_prestamo.trabajador_id is null then
    if p_tasa_dueno is not null then
      raise exception 'Este préstamo es tuyo: no lleva interés de trabajador.' using errcode = 'PR001';
    end if;
  else
    if p_tasa_dueno is null or p_tasa_dueno < 0 or p_tasa_dueno > p_tasa then
      raise exception 'Tu interés no puede ser mayor que el que paga el cliente.' using errcode = 'PR001';
    end if;
    if not exists (
      select 1 from public.trabajadores t where t.id = v_prestamo.trabajador_id and t.activo
    ) then
      raise exception 'El trabajador de este préstamo no está activo: no se le renuevan préstamos.'
        using errcode = 'PR001';
    end if;
  end if;

  -- Mismas reglas del motor (calcularPrestamo) y de las restricciones de public.prestamos.
  v_interes := round(v_capital::numeric * p_tasa * p_meses / 10000);
  v_total := v_capital + v_interes;
  v_cuotas := p_meses * case p_frecuencia when 'semanal' then 4 when 'quincenal' then 2 else 1 end;
  v_valor_cuota := ceil(v_total::numeric / v_cuotas / 100) * 100;
  v_ultima := v_total - v_valor_cuota * (v_cuotas - 1);
  if v_ultima <= 0 then
    raise exception 'El monto es demasiado pequeño para tantas cuotas: usa menos cuotas.'
      using errcode = 'PR001';
  end if;
  if p_total_visto is distinct from v_total then
    raise exception 'El cálculo no coincide con el de la pantalla. Recarga y vuelve a intentar.'
      using errcode = 'PR001';
  end if;

  v_ciclo := v_prestamo.ciclo + 1;
  update public.prestamos set
    ciclo = v_ciclo, capital = v_capital, meses = p_meses, frecuencia = p_frecuencia,
    tasa = p_tasa, interes = v_interes, total = v_total, numero_cuotas = v_cuotas,
    valor_cuota = v_valor_cuota, ultima_cuota = v_ultima, desembolso = v_hoy,
    tasa_dueno = p_tasa_dueno
  where id = p_prestamo_id
  returning interes_dueno into v_interes_dueno;

  insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
  select p_prestamo_id, v_ciclo, n,
    case p_frecuencia
      when 'semanal' then v_hoy + 7 * n
      when 'quincenal' then v_hoy + 15 * n
      else (v_hoy + make_interval(months => n))::date
    end,
    case when n = v_cuotas then v_ultima else v_valor_cuota end
  from generate_series(1, v_cuotas) as n;

  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    p_prestamo_id,
    'renovacion',
    jsonb_build_object(
      'ciclo', v_ciclo, 'saldo_anterior', v_saldo, 'entregado', p_entregado,
      'capital_nuevo', v_capital, 'desembolso', v_hoy,
      'meses', p_meses, 'frecuencia', p_frecuencia, 'tasa', p_tasa, 'total', v_total,
      'numero_cuotas', v_cuotas, 'valor_cuota', v_valor_cuota, 'ultima_cuota', v_ultima,
      'trabajador_id', v_prestamo.trabajador_id, 'tasa_dueno', p_tasa_dueno,
      'interes_trabajador', v_interes - v_interes_dueno,
      'anterior', jsonb_build_object(
        'ciclo', v_prestamo.ciclo, 'capital', v_prestamo.capital, 'meses', v_prestamo.meses,
        'frecuencia', v_prestamo.frecuencia, 'tasa', v_prestamo.tasa,
        'interes', v_prestamo.interes, 'total', v_prestamo.total,
        'numero_cuotas', v_prestamo.numero_cuotas, 'valor_cuota', v_prestamo.valor_cuota,
        'ultima_cuota', v_prestamo.ultima_cuota, 'desembolso', v_prestamo.desembolso,
        'tasa_dueno', v_prestamo.tasa_dueno
      )
    ),
    (select auth.uid())
  );

  return jsonb_build_object('ciclo', v_ciclo, 'capital', v_capital, 'total', v_total);
end;
$$;

comment on function public.renovar_prestamo(uuid, bigint, integer, public.frecuencia_pago, integer, integer, bigint, bigint) is
  'Renueva un préstamo activo con dinero nuevo: capital = saldo + entregado, ciclo nuevo de hoy (R-06, T-04).';

create or replace function public.anular_renovacion(p_prestamo_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_evento public.eventos%rowtype;
  v_anterior jsonb;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador deshace renovaciones' using errcode = '42501';
  end if;
  if length(v_motivo) < 3 or length(v_motivo) > 200 then
    raise exception 'Escribe por qué la deshaces (de 3 a 200 letras).' using errcode = 'PR001';
  end if;

  select * into v_prestamo from public.prestamos where id = p_prestamo_id for update;
  if not found then
    raise exception 'El préstamo no existe' using errcode = 'PR001';
  end if;
  if v_prestamo.estado <> 'activo' then
    raise exception 'Solo se deshace la renovación de un préstamo activo (este está %).',
      v_prestamo.estado using errcode = 'PR001';
  end if;
  if v_prestamo.ciclo = 1 then
    raise exception 'Este préstamo no tiene renovaciones.' using errcode = 'PR001';
  end if;
  if exists (
    select 1 from public.abonos a
    where a.prestamo_id = p_prestamo_id and a.ciclo = v_prestamo.ciclo
  ) then
    raise exception 'La renovación ya tiene abonos: anúlalos primero si fueron un error.'
      using errcode = 'PR001';
  end if;

  -- La renovación vigente es el último evento 'renovacion' de este ciclo (como en ciclos_caja).
  select * into v_evento from public.eventos e
  where e.prestamo_id = p_prestamo_id and e.tipo = 'renovacion'
    and (e.datos ->> 'ciclo')::integer = v_prestamo.ciclo
  order by e.id desc limit 1;
  v_anterior := v_evento.datos -> 'anterior';
  if v_anterior is null or (v_anterior ->> 'ciclo')::integer <> v_prestamo.ciclo - 1 then
    raise exception 'Esta renovación se cargó sin los datos para deshacerla.' using errcode = 'PR001';
  end if;

  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    p_prestamo_id,
    'anulacion',
    jsonb_build_object('objeto', 'renovacion', 'evento_id', v_evento.id,
      'ciclo', v_prestamo.ciclo, 'renovacion', v_evento.datos,
      'registrado_por', v_evento.registrado_por, 'creado_en', v_evento.creado_en,
      'motivo', v_motivo),
    (select auth.uid())
  );

  delete from public.cuotas where prestamo_id = p_prestamo_id and ciclo = v_prestamo.ciclo;

  perform set_config('prestamos.deshacer_renovacion', 'si', true);
  update public.prestamos set
    ciclo = v_prestamo.ciclo - 1,
    capital = (v_anterior ->> 'capital')::bigint,
    meses = (v_anterior ->> 'meses')::integer,
    frecuencia = (v_anterior ->> 'frecuencia')::public.frecuencia_pago,
    tasa = (v_anterior ->> 'tasa')::integer,
    interes = (v_anterior ->> 'interes')::bigint,
    total = (v_anterior ->> 'total')::bigint,
    numero_cuotas = (v_anterior ->> 'numero_cuotas')::integer,
    valor_cuota = (v_anterior ->> 'valor_cuota')::bigint,
    ultima_cuota = (v_anterior ->> 'ultima_cuota')::bigint,
    desembolso = (v_anterior ->> 'desembolso')::date,
    tasa_dueno = (v_anterior ->> 'tasa_dueno')::integer
  where id = p_prestamo_id;
  perform set_config('prestamos.deshacer_renovacion', '', true);

  return jsonb_build_object('ciclo', v_prestamo.ciclo - 1);
end;
$$;

comment on function public.anular_renovacion(uuid, text) is
  'Deshace la renovación del ciclo vigente si no tiene abonos: copia y motivo en eventos (T-04).';

alter table public.prestamos
  drop constraint if exists prestamos_arrastrado_con_trabajador,
  drop constraint if exists prestamos_arrastrado_no_negativo,
  drop column if exists interes_trabajador_arrastrado;

commit;
