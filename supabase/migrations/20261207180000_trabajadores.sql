-- T-13 · Trabajadores y reparto de la ganancia (R-15).
-- El dueño le presta al trabajador a su tasa (10 % por defecto) y el trabajador le cobra al cliente a
-- otra mayor (20 % por defecto). Las cuotas, el saldo y la mora salen de la tasa del cliente
-- (columna `tasa`, como siempre); el préstamo guarda además la tasa del dueño (`tasa_dueno`) y la
-- base calcula su interés (`interes_dueno`). Lo demás del interés es del trabajador.
-- Un préstamo sin trabajador es del dueño: `tasa_dueno` queda vacía y todo el interés es suyo. Por
-- eso los préstamos que ya existían no cambian y no hace falta actualizar filas.
-- Vuelta atrás: supabase/rollback/20261207180000_trabajadores.sql

-- Trabajadores -----------------------------------------------------------------------------------

create table public.trabajadores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 1 and 80),
  telefono text not null check (length(trim(telefono)) between 1 and 30),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Dos trabajadores con el mismo nombre se confundirían al elegir a quién se asigna un préstamo.
create unique index trabajadores_nombre_unico on public.trabajadores (lower(trim(nombre)));

comment on table public.trabajadores is
  'Trabajadores del dueño: cobran a sus clientes a su tasa y le pagan al dueño la suya (R-15).';

alter table public.trabajadores enable row level security;

create policy "administrador gestiona trabajadores" on public.trabajadores
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

-- Se leen, se crean y se editan (nombre, teléfono, activo); no se borran: sus préstamos los
-- necesitan. id y fecha los pone la base.
revoke all on public.trabajadores from anon, authenticated;
grant select on public.trabajadores to authenticated;
grant insert (nombre, telefono) on public.trabajadores to authenticated;
grant update (nombre, telefono, activo) on public.trabajadores to authenticated;

-- Préstamos: trabajador y tasa del dueño ---------------------------------------------------------

alter table public.prestamos
  add column trabajador_id uuid references public.trabajadores (id) on delete restrict,
  add column tasa_dueno integer,
  -- Interés del dueño, redondeado al peso como el del cliente (mismo cálculo del motor). Sin
  -- trabajador es el interés completo.
  add column interes_dueno bigint generated always as (
    round(capital::numeric * coalesce(tasa_dueno, tasa) * meses / 10000)::bigint
  ) stored,
  add constraint prestamos_tasa_dueno_con_trabajador check (
    (trabajador_id is null) = (tasa_dueno is null)
  ),
  add constraint prestamos_tasa_dueno_valida check (
    tasa_dueno is null or (tasa_dueno >= 0 and tasa_dueno <= tasa)
  );

create index prestamos_trabajador on public.prestamos (trabajador_id)
  where trabajador_id is not null;

comment on column public.prestamos.tasa_dueno is
  'Tasa mensual del dueño (centésimas de punto, 10 % = 1000) en préstamos de un trabajador; vacía si el préstamo es del dueño.';
comment on column public.prestamos.interes_dueno is
  'Parte del interés que es del dueño; el resto (interes − interes_dueno) es del trabajador.';

-- crear_prestamo y el alta con préstamo reciben el trabajador y la tasa del dueño ----------------
-- Se cambian de firma (dos parámetros al final, vacíos por defecto): un préstamo del dueño se crea
-- igual que antes.

drop function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb
);
drop function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb
);

create function public.crear_prestamo(
  p_cliente_id uuid,
  p_capital bigint,
  p_meses integer,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_interes bigint,
  p_total bigint,
  p_numero_cuotas integer,
  p_valor_cuota bigint,
  p_ultima_cuota bigint,
  p_desembolso date,
  p_cuotas jsonb,
  p_trabajador_id uuid default null,
  p_tasa_dueno integer default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prestamo uuid;
  v_interes_dueno bigint;
  v_cuotas integer;
  v_suma numeric;
  v_numeros_ok boolean;
  v_fechas_ok boolean;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_ultima bigint;
begin
  if p_cuotas is null or jsonb_typeof(p_cuotas) <> 'array' then
    raise exception 'Las cuotas deben ser una lista' using errcode = '22023';
  end if;

  -- El desembolso puede ser hoy o antes (préstamos que ya estaban en el cuaderno), nunca futuro.
  if p_desembolso is null or p_desembolso > v_hoy then
    raise exception 'El desembolso no puede ser después de hoy' using errcode = '23514';
  end if;

  -- Las cuotas cuadran con el préstamo (ver T-07b, 20261207120000_alta_con_prestamo.sql).
  select count(*),
         sum(c.valor),
         bool_and(c.numero = c.posicion),
         bool_and(c.vence = case p_frecuencia
           when 'semanal' then p_desembolso + 7 * c.numero
           when 'quincenal' then p_desembolso + 14 * c.numero
           else (p_desembolso + make_interval(months => c.numero))::date
         end),
         max(c.valor) filter (where c.numero = p_numero_cuotas)
    into v_cuotas, v_suma, v_numeros_ok, v_fechas_ok, v_ultima
  from (
    select x.numero, x.vence, x.valor,
           row_number() over (order by x.numero) as posicion
    from jsonb_to_recordset(p_cuotas) as x(numero integer, vence date, valor bigint)
  ) c;

  if v_cuotas <> p_numero_cuotas or not v_numeros_ok then
    raise exception 'Las cuotas no son las % del préstamo', p_numero_cuotas using errcode = '23514';
  end if;
  if not v_fechas_ok then
    raise exception 'Las fechas de las cuotas no siguen la frecuencia desde el desembolso'
      using errcode = '23514';
  end if;
  if v_suma <> p_total or v_ultima is distinct from p_ultima_cuota or exists (
    select 1 from jsonb_to_recordset(p_cuotas) as x(numero integer, valor bigint)
    where x.numero < p_numero_cuotas and x.valor <> p_valor_cuota
  ) then
    raise exception 'Los valores de las cuotas no cuadran con el préstamo' using errcode = '23514';
  end if;

  -- RLS (administrador) y la llave foránea del trabajador se revisan al insertar.
  insert into public.prestamos (
    cliente_id, capital, meses, frecuencia, tasa, interes, total,
    numero_cuotas, valor_cuota, ultima_cuota, desembolso, creado_por, trabajador_id, tasa_dueno
  ) values (
    p_cliente_id, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, (select auth.uid()),
    p_trabajador_id, p_tasa_dueno
  )
  returning id, interes_dueno into v_prestamo, v_interes_dueno;

  -- A un trabajador inactivo no se le asignan préstamos nuevos (23503: el mismo código de la llave
  -- foránea, para que la aplicación diga "ese trabajador no está disponible").
  if p_trabajador_id is not null and not exists (
    select 1 from public.trabajadores t where t.id = p_trabajador_id and t.activo
  ) then
    raise exception 'El trabajador no existe o no está activo' using errcode = '23503';
  end if;

  insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
  select v_prestamo, 1, x.numero, x.vence, x.valor
  from jsonb_to_recordset(p_cuotas) as x(numero integer, vence date, valor bigint);

  -- El evento guarda el reparto del ciclo: la vista ciclos_caja lo lee para ciclos anteriores
  -- cuando el préstamo se renueve.
  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    v_prestamo,
    'creacion',
    jsonb_build_object(
      'capital', p_capital, 'meses', p_meses, 'frecuencia', p_frecuencia, 'tasa', p_tasa,
      'total', p_total, 'numero_cuotas', p_numero_cuotas, 'valor_cuota', p_valor_cuota,
      'ultima_cuota', p_ultima_cuota, 'desembolso', p_desembolso,
      'trabajador_id', p_trabajador_id, 'tasa_dueno', p_tasa_dueno,
      'interes_trabajador', p_interes - v_interes_dueno
    ),
    (select auth.uid())
  );

  return v_prestamo;
end;
$$;

comment on function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, uuid, integer
) is 'Crea un préstamo (ciclo 1) con sus cuotas y el evento de creación, en una transacción; con trabajador y tasa del dueño si es de un trabajador (R-02, R-03, R-15).';

create function public.crear_cliente_con_prestamo(
  p_cedula text,
  p_nombre text,
  p_telefono text,
  p_direccion text,
  p_barrio text,
  p_capital bigint,
  p_meses integer,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_interes bigint,
  p_total bigint,
  p_numero_cuotas integer,
  p_valor_cuota bigint,
  p_ultima_cuota bigint,
  p_desembolso date,
  p_cuotas jsonb,
  p_trabajador_id uuid default null,
  p_tasa_dueno integer default null
)
returns table (cliente_id uuid, prestamo_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cliente uuid;
begin
  insert into public.clientes (cedula, nombre, telefono, direccion, barrio)
  values (p_cedula, p_nombre, p_telefono, p_direccion, p_barrio)
  returning id into v_cliente;

  return query select v_cliente, public.crear_prestamo(
    v_cliente, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, p_cuotas,
    p_trabajador_id, p_tasa_dueno
  );
end;
$$;

comment on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
) is 'Alta de un cliente con su primer préstamo, en una transacción (R-01, R-02, R-15).';

-- Solo un usuario con sesión puede llamarlas; RLS decide si es administrador.
revoke execute on function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, uuid, integer
) from public, anon;
revoke execute on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
) from public, anon;
grant execute on function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, uuid, integer
) to authenticated;
grant execute on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
) to authenticated;

-- Vista de la caja: trabajador e interés del trabajador de cada ciclo ----------------------------
-- Mismas columnas de T-12 y dos nuevas al final. El interés del trabajador del ciclo vigente sale
-- del préstamo; el de un ciclo anterior, de su evento (creación o renovación), y si no quedó
-- registrado es 0 (el ciclo fue todo del dueño).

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
