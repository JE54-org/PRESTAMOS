-- Vuelta atrás de supabase/migrations/20261224140000_renovar_con_fecha.sql (T-31).
-- Quita corregir_renovacion y deja renovar_prestamo como en 20261222100000_plazo_medio_mes.sql (siempre
-- con fecha de hoy), con sus permisos. No toca datos: las renovaciones con fecha pasada o corregidas
-- quedan como están y se siguen pudiendo deshacer.
-- Antes hay que devolver la app: la nueva llama a renovar_prestamo con p_fecha.
-- Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261224140000';

begin;

drop function public.corregir_renovacion(
  uuid, bigint, bigint, numeric, public.frecuencia_pago, integer, integer, date, bigint, bigint
);
drop function public.renovar_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint, date
);

create function public.renovar_prestamo(
  p_prestamo_id uuid,
  p_entregado bigint,
  p_meses numeric,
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
  v_total_viejo bigint;
  v_abonado bigint;
  v_saldo bigint;
  v_interes_trabajador_viejo bigint;
  v_arrastrado bigint := 0;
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

  -- Total y abonado del ciclo vigente (como la vista ciclos_caja).
  select coalesce(sum(q.valor), 0) into v_total_viejo
  from public.cuotas q
  where q.prestamo_id = p_prestamo_id and q.ciclo = v_prestamo.ciclo;
  select coalesce(sum(a.valor), 0) into v_abonado
  from public.abonos a
  where a.prestamo_id = p_prestamo_id and a.ciclo = v_prestamo.ciclo;
  v_saldo := v_total_viejo - v_abonado;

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
  -- T-29: plazo en medios meses; con cuota mensual, meses enteros (como src/lib/prestamo.ts).
  if p_meses is null or p_meses not between 1 and 12 or p_meses * 2 <> trunc(p_meses * 2) then
    raise exception 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).'
      using errcode = 'PR001';
  end if;
  if p_frecuencia is null then
    raise exception 'Elige la frecuencia de pago.' using errcode = 'PR001';
  end if;
  if p_frecuencia = 'mensual' and p_meses <> trunc(p_meses) then
    raise exception 'Con cuota mensual el plazo va en meses enteros: elige otro plazo o pago semanal o quincenal.'
      using errcode = 'PR001';
  end if;
  if p_tasa is null or p_tasa < 0 then
    raise exception 'Escribe el interés mensual.' using errcode = 'PR001';
  end if;

  v_capital := v_saldo + p_entregado;
  if v_capital > 10000000 then
    raise exception 'Con lo entregado, el préstamo queda en % y el máximo es 10.000.000.', v_capital
      using errcode = 'PR001';
  end if;
  -- En medios meses, como el motor y la restricción prestamos_calculo_seguro (T-29).
  if v_capital::numeric * p_tasa * (p_meses * 2) > 9007199254740991 then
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

    -- T-24: el interés del trabajador que el cliente no ha pagado pasa al ciclo nuevo. Su parte de
    -- lo abonado sale con el reparto de src/lib/reparto.ts (la del dueño, hacia abajo).
    v_interes_trabajador_viejo :=
      v_prestamo.interes - v_prestamo.interes_dueno + v_prestamo.interes_trabajador_arrastrado;
    if v_interes_trabajador_viejo > 0 and v_abonado < v_total_viejo then
      v_arrastrado := v_interes_trabajador_viejo - (
        v_abonado
        - floor(v_abonado::numeric * (v_total_viejo - v_interes_trabajador_viejo) / v_total_viejo)::bigint
      );
    end if;
  end if;

  -- Mismas reglas del motor (calcularPrestamo) y de las restricciones de public.prestamos.
  v_interes := round(v_capital::numeric * p_tasa * p_meses / 10000);
  v_total := v_capital + v_interes;
  -- Entero: 1,5 meses = 6 semanales o 3 quincenales; la mensual ya se validó entera arriba.
  v_cuotas := (p_meses * case p_frecuencia when 'semanal' then 4 when 'quincenal' then 2 else 1 end)::integer;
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
    tasa_dueno = p_tasa_dueno, interes_trabajador_arrastrado = v_arrastrado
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
      'interes_trabajador', v_interes - v_interes_dueno + v_arrastrado,
      'interes_trabajador_arrastrado', v_arrastrado,
      'anterior', jsonb_build_object(
        'ciclo', v_prestamo.ciclo, 'capital', v_prestamo.capital, 'meses', v_prestamo.meses,
        'frecuencia', v_prestamo.frecuencia, 'tasa', v_prestamo.tasa,
        'interes', v_prestamo.interes, 'total', v_prestamo.total,
        'numero_cuotas', v_prestamo.numero_cuotas, 'valor_cuota', v_prestamo.valor_cuota,
        'ultima_cuota', v_prestamo.ultima_cuota, 'desembolso', v_prestamo.desembolso,
        'tasa_dueno', v_prestamo.tasa_dueno,
        'interes_trabajador_arrastrado', v_prestamo.interes_trabajador_arrastrado
      )
    ),
    (select auth.uid())
  );

  return jsonb_build_object('ciclo', v_ciclo, 'capital', v_capital, 'total', v_total);
end;
$$;


comment on function public.renovar_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint
) is
  'Renueva un préstamo activo con dinero nuevo: capital = saldo + entregado, ciclo nuevo de hoy; el interés pendiente del trabajador pasa al ciclo nuevo (R-06, T-04, T-24).';

revoke all on function public.renovar_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint
) from public, anon;
grant execute on function public.renovar_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint
) to authenticated;

commit;
