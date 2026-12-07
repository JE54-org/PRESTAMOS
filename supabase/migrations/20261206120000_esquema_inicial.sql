-- T-05 · Esquema inicial de Préstamos JE (R-01, R-12; base para R-04, R-06, R-07, R-08).
-- Montos en pesos enteros (bigint). Tasa en centésimas de punto porcentual (10 % = 1000).
-- Las reglas del motor (src/lib/prestamo.ts) se repiten aquí como restricciones para que la base
-- nunca guarde un préstamo que el motor no podría haber calculado.
-- Vuelta atrás: supabase/rollback/20261206120000_esquema_inicial.sql
-- Nota: corregida tras la revisión de T-05 antes de aplicarse en un entorno compartido (solo local).

-- Tipos ------------------------------------------------------------------------------------------

create type public.rol_usuario as enum ('admin', 'cobrador');
create type public.frecuencia_pago as enum ('semanal', 'quincenal', 'mensual');
create type public.estado_prestamo as enum ('activo', 'pagado', 'anulado');
create type public.tipo_evento as enum ('creacion', 'abono', 'renovacion', 'anulacion');

-- Usuarios del portal (administrador; cobrador reservado para la fase siguiente) ------------------

create table public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null check (length(trim(nombre)) > 0),
  rol public.rol_usuario not null default 'admin',
  creado_en timestamptz not null default now()
);

comment on table public.perfiles is 'Usuarios del portal con su rol (R-12).';

-- Clientes ---------------------------------------------------------------------------------------

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  cedula text not null unique check (cedula ~ '^[0-9]{4,}$'),
  nombre text not null check (length(trim(nombre)) > 0),
  telefono text not null check (length(trim(telefono)) > 0),
  direccion text not null check (length(trim(direccion)) > 0),
  barrio text not null check (length(trim(barrio)) > 0),
  creado_en timestamptz not null default now()
);

comment on table public.clientes is 'Clientes de la cartera; la cédula es única y solo dígitos (R-01).';

-- Credenciales del cliente: aparte, sin acceso desde la API. Solo funciones del servidor (T-06).
-- Decisión del responsable (Docs/decisiones.md, 2026-12-06): el PIN son los últimos 4 dígitos de la
-- cédula. Se guarda con hash (bcrypt de pgcrypto) y se calcula aquí, no en la aplicación.

create table public.credenciales_clientes (
  cliente_id uuid primary key references public.clientes (id) on delete cascade,
  pin_hash text not null,
  intentos_fallidos integer not null default 0 check (intentos_fallidos >= 0),
  bloqueado_hasta timestamptz
);

comment on table public.credenciales_clientes is
  'PIN del cliente con hash e intentos fallidos (R-08). Sin políticas: la API no la puede leer.';

create function public.sincronizar_pin_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.credenciales_clientes (cliente_id, pin_hash)
  values (new.id, extensions.crypt(right(new.cedula, 4), extensions.gen_salt('bf')))
  on conflict (cliente_id) do update
    set pin_hash = excluded.pin_hash,
        intentos_fallidos = 0,
        bloqueado_hasta = null;
  return new;
end;
$$;

create trigger clientes_pin_al_crear
after insert on public.clientes
for each row execute function public.sincronizar_pin_cliente();

-- Solo si la cédula cambia de verdad: un formulario que reenvía la misma cédula no debe borrar
-- el bloqueo por intentos fallidos.
create trigger clientes_pin_al_cambiar_cedula
after update of cedula on public.clientes
for each row when (old.cedula is distinct from new.cedula)
execute function public.sincronizar_pin_cliente();

-- Préstamos --------------------------------------------------------------------------------------
-- Un préstamo se renueva sobre sí mismo (R-06): cada renovación abre un ciclo nuevo con su capital,
-- cuotas y abonos; los ciclos anteriores quedan como historial.

create table public.prestamos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes (id) on delete restrict,
  ciclo integer not null default 1 check (ciclo >= 1),
  capital bigint not null check (capital > 0 and capital <= 10000000),
  meses integer not null check (meses between 1 and 12),
  frecuencia public.frecuencia_pago not null,
  tasa integer not null check (tasa >= 0),
  interes bigint not null check (interes >= 0),
  total bigint not null,
  numero_cuotas integer not null check (numero_cuotas > 0),
  valor_cuota bigint not null check (valor_cuota > 0 and valor_cuota % 100 = 0),
  ultima_cuota bigint not null check (ultima_cuota > 0 and ultima_cuota <= valor_cuota),
  desembolso date not null,
  estado public.estado_prestamo not null default 'activo',
  creado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  constraint prestamos_total_cuadra check (total = capital + interes),
  -- El motor solo calcula si capital × tasa × meses es un entero seguro de JavaScript (2^53 − 1).
  constraint prestamos_calculo_seguro check (capital::numeric * tasa * meses <= 9007199254740991),
  -- Interés simple redondeado al peso (Math.round del motor; todo es positivo).
  constraint prestamos_interes_del_motor check (
    interes = round(capital::numeric * tasa * meses / 10000)
  ),
  -- Cuota redondeada hacia arriba a la centena (Math.ceil del motor).
  constraint prestamos_cuota_del_motor check (
    valor_cuota = ceil(total::numeric / nullif(numero_cuotas, 0) / 100) * 100
  ),
  constraint prestamos_cuotas_por_frecuencia check (
    numero_cuotas = meses * case frecuencia
      when 'semanal' then 4
      when 'quincenal' then 2
      else 1
    end
  ),
  constraint prestamos_cuotas_suman_total check (
    valor_cuota * (numero_cuotas - 1) + ultima_cuota = total
  )
);

create index prestamos_cliente on public.prestamos (cliente_id);

comment on table public.prestamos is 'Préstamos de los clientes (un cliente puede tener varios); ciclo = renovación vigente (R-02, R-06).';

create table public.cuotas (
  prestamo_id uuid not null references public.prestamos (id) on delete cascade,
  ciclo integer not null check (ciclo >= 1),
  numero integer not null check (numero >= 1),
  vence date not null,
  valor bigint not null check (valor > 0),
  primary key (prestamo_id, ciclo, numero)
);

comment on table public.cuotas is 'Calendario de cada ciclo del préstamo (R-03).';

create table public.abonos (
  id uuid primary key default gen_random_uuid(),
  prestamo_id uuid not null references public.prestamos (id) on delete restrict,
  ciclo integer not null check (ciclo >= 1),
  valor bigint not null check (valor > 0),
  fecha date not null,
  registrado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index abonos_prestamo on public.abonos (prestamo_id, ciclo);

comment on table public.abonos is 'Pagos recibidos; se aplican a la cuota más antigua del ciclo (R-04).';

create table public.eventos (
  id bigint generated always as identity primary key,
  prestamo_id uuid not null references public.prestamos (id) on delete restrict,
  tipo public.tipo_evento not null,
  datos jsonb not null default '{}'::jsonb,
  registrado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index eventos_prestamo on public.eventos (prestamo_id);

comment on table public.eventos is 'Historial del préstamo: creación, abonos, renovaciones y anulaciones (R-04, R-06).';

-- Cuotas y abonos solo en ciclos que ya existen (no en uno futuro) --------------------------------

create function public.validar_ciclo_prestamo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.ciclo > (select p.ciclo from public.prestamos p where p.id = new.prestamo_id) then
    raise exception 'El ciclo % no existe todavía en el préstamo %', new.ciclo, new.prestamo_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- El ciclo del préstamo nace en 1 y solo avanza de uno en uno (cada renovación); nunca baja.
create function public.validar_avance_ciclo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.ciclo <> 1 then
    raise exception 'Un préstamo nuevo empieza en el ciclo 1' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.ciclo not in (old.ciclo, old.ciclo + 1) then
    raise exception 'El ciclo solo avanza de % a %', old.ciclo, old.ciclo + 1 using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger prestamos_ciclo_avanza
before insert or update of ciclo on public.prestamos
for each row execute function public.validar_avance_ciclo();

create trigger cuotas_ciclo_valido
before insert or update of ciclo, prestamo_id on public.cuotas
for each row execute function public.validar_ciclo_prestamo();

create trigger abonos_ciclo_valido
before insert or update of ciclo, prestamo_id on public.abonos
for each row execute function public.validar_ciclo_prestamo();

-- Seguridad (RLS) --------------------------------------------------------------------------------
-- Sin sesión no se lee nada. El administrador ve y cambia todo. Los clientes no usan la API:
-- su consulta pasa por el servidor (T-06, T-10).

create function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfiles
    where id = (select auth.uid()) and rol = 'admin'
  );
$$;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke truncate, trigger, references on all tables in schema public from authenticated;
-- Lo que se cree después en public tampoco queda abierto por defecto: tablas y secuencias sin
-- acceso para anon, y funciones sin EXECUTE salvo que se otorgue a mano.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke truncate, trigger, references on tables from authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
-- El EXECUTE a PUBLIC es un permiso por defecto global: con IN SCHEMA no se puede quitar
-- (PostgreSQL, ALTER DEFAULT PRIVILEGES). Se quita para las funciones que cree el rol postgres,
-- que es el que corre las migraciones.
alter default privileges for role postgres revoke execute on functions from public;
revoke all on public.credenciales_clientes from authenticated;
revoke execute on function public.sincronizar_pin_cliente() from public, anon, authenticated;
revoke execute on function public.validar_ciclo_prestamo() from public, anon, authenticated;
revoke execute on function public.validar_avance_ciclo() from public, anon, authenticated;
revoke execute on function public.es_admin() from public, anon;
grant execute on function public.es_admin() to authenticated;

alter table public.perfiles enable row level security;
alter table public.clientes enable row level security;
alter table public.credenciales_clientes enable row level security;
alter table public.prestamos enable row level security;
alter table public.cuotas enable row level security;
alter table public.abonos enable row level security;
alter table public.eventos enable row level security;

create policy "perfil propio" on public.perfiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "administrador gestiona perfiles" on public.perfiles
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

create policy "administrador gestiona clientes" on public.clientes
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

create policy "administrador gestiona préstamos" on public.prestamos
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

create policy "administrador gestiona cuotas" on public.cuotas
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

create policy "administrador gestiona abonos" on public.abonos
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

create policy "administrador gestiona eventos" on public.eventos
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));
