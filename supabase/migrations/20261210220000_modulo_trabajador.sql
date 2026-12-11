-- T-14a · Módulo del trabajador: su usuario, lo que ve y sus solicitudes de crédito (R-16, R-12).
-- - Un usuario con rol `cobrador` queda enlazado a un trabajador (`perfiles.trabajador_id`) y solo
--   ve sus clientes (`clientes.trabajador_id`, de T-18), sus préstamos, sus cuotas y sus abonos (políticas de SELECT
--   nuevas; las del administrador no cambian). Si el trabajador se desactiva, su usuario deja de ver.
-- - El trabajador no crea préstamos: pide un crédito (`solicitudes_credito`) para un cliente suyo o
--   para uno nuevo. El administrador lo aprueba (crea el cliente si es nuevo y el préstamo, con la
--   fecha en que transfiere, en una transacción) o lo rechaza con un motivo.
-- Depende de T-18 (20261210200000_clientes_dueno.sql): el cliente es de un trabajador por
-- `clientes.trabajador_id`.
-- Vuelta atrás: supabase/rollback/20261210220000_modulo_trabajador.sql

-- Usuario del trabajador -------------------------------------------------------------------------

alter table public.perfiles
  add column trabajador_id uuid unique references public.trabajadores (id) on delete restrict,
  add constraint perfiles_cobrador_con_trabajador check (
    (rol = 'cobrador') = (trabajador_id is not null)
  );

comment on column public.perfiles.trabajador_id is
  'Trabajador al que pertenece un usuario con rol cobrador (uno por trabajador); vacío para el administrador.';

-- Trabajador de la sesión: el del usuario cobrador, si está activo. Security definer como es_admin:
-- las políticas la llaman sin depender de las políticas de perfiles y trabajadores.
create function public.trabajador_de_la_sesion()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.trabajador_id
  from public.perfiles p
  join public.trabajadores t on t.id = p.trabajador_id
  where p.id = (select auth.uid()) and p.rol = 'cobrador' and t.activo;
$$;

revoke execute on function public.trabajador_de_la_sesion() from public, anon;
grant execute on function public.trabajador_de_la_sesion() to authenticated;

-- Lo que ve el trabajador (solo lectura) --------------------------------------------------------

create policy "trabajador ve su ficha" on public.trabajadores
  for select to authenticated
  using (id = (select public.trabajador_de_la_sesion()));

create policy "trabajador ve sus préstamos" on public.prestamos
  for select to authenticated
  using (trabajador_id = (select public.trabajador_de_la_sesion()));

create policy "trabajador ve las cuotas de sus préstamos" on public.cuotas
  for select to authenticated
  using (exists (
    select 1 from public.prestamos p
    where p.id = cuotas.prestamo_id and p.trabajador_id = (select public.trabajador_de_la_sesion())
  ));

create policy "trabajador ve los abonos de sus préstamos" on public.abonos
  for select to authenticated
  using (exists (
    select 1 from public.prestamos p
    where p.id = abonos.prestamo_id and p.trabajador_id = (select public.trabajador_de_la_sesion())
  ));

create policy "trabajador ve sus clientes" on public.clientes
  for select to authenticated
  using (trabajador_id = (select public.trabajador_de_la_sesion()));

-- Solicitudes de crédito -------------------------------------------------------------------------

create type public.estado_solicitud as enum ('pendiente', 'aprobada', 'rechazada');

create table public.solicitudes_credito (
  id uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  -- Cliente que ya es del trabajador, o los datos de uno nuevo (se crea al aprobar).
  cliente_id uuid references public.clientes (id) on delete restrict,
  cedula text check (cedula ~ '^[0-9]{4,12}$'),
  nombre text check (length(trim(nombre)) between 1 and 80),
  telefono text check (telefono ~ '^[0-9]{10}$'),
  direccion text check (length(trim(direccion)) between 1 and 120),
  barrio text check (length(trim(barrio)) between 1 and 60),
  -- Lo que pide; el administrador puede ajustarlo al aprobar.
  capital bigint not null check (capital > 0 and capital <= 10000000),
  meses integer not null check (meses between 1 and 12),
  frecuencia public.frecuencia_pago not null,
  tasa integer not null check (tasa >= 0),
  nota text check (nota is null or length(trim(nota)) between 1 and 300),
  estado public.estado_solicitud not null default 'pendiente',
  motivo_rechazo text check (motivo_rechazo is null or length(trim(motivo_rechazo)) between 1 and 300),
  prestamo_id uuid unique references public.prestamos (id) on delete restrict,
  solicitado_por uuid default auth.uid() references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  resuelto_por uuid references public.perfiles (id) on delete set null,
  resuelto_en timestamptz,
  constraint solicitudes_cliente_o_nuevo check (
    (cliente_id is not null and cedula is null and nombre is null and telefono is null
      and direccion is null and barrio is null)
    or (cliente_id is null and cedula is not null and nombre is not null and telefono is not null
      and direccion is not null and barrio is not null)
  ),
  constraint solicitudes_calculo_seguro check (capital::numeric * tasa * meses <= 9007199254740991),
  constraint solicitudes_aprobada_con_prestamo check ((estado = 'aprobada') = (prestamo_id is not null)),
  constraint solicitudes_rechazada_con_motivo check ((estado = 'rechazada') = (motivo_rechazo is not null)),
  constraint solicitudes_resuelta_con_fecha check ((estado <> 'pendiente') = (resuelto_en is not null))
);

create index solicitudes_pendientes on public.solicitudes_credito (creado_en)
  where estado = 'pendiente';
create index solicitudes_trabajador on public.solicitudes_credito (trabajador_id, creado_en desc);

comment on table public.solicitudes_credito is
  'Créditos que pide un trabajador para un cliente suyo o nuevo; el administrador los aprueba o rechaza (R-16).';

-- Una solicitud resuelta no cambia más, y solo cambian los campos de la resolución.
create function public.validar_resolucion_solicitud()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.estado <> 'pendiente' then
    raise exception 'La solicitud ya fue resuelta' using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_resolucion_solicitud() from public, anon, authenticated;

create trigger solicitudes_solo_pendientes
before update on public.solicitudes_credito
for each row execute function public.validar_resolucion_solicitud();

alter table public.solicitudes_credito enable row level security;

create policy "administrador gestiona solicitudes" on public.solicitudes_credito
  for all to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

create policy "trabajador ve sus solicitudes" on public.solicitudes_credito
  for select to authenticated
  using (trabajador_id = (select public.trabajador_de_la_sesion()));

-- El trabajador pide a su nombre y solo para un cliente suyo (o uno nuevo). El estado, la
-- resolución y quién la pidió los pone la base (no tiene permiso sobre esas columnas).
create policy "trabajador pide créditos" on public.solicitudes_credito
  for insert to authenticated
  with check (
    trabajador_id = (select public.trabajador_de_la_sesion())
    and (cliente_id is null or exists (
      select 1 from public.clientes c
      where c.id = solicitudes_credito.cliente_id
        and c.trabajador_id = (select public.trabajador_de_la_sesion())
    ))
  );

revoke all on public.solicitudes_credito from anon, authenticated;
grant select on public.solicitudes_credito to authenticated;
grant insert (
  trabajador_id, cliente_id, cedula, nombre, telefono, direccion, barrio,
  capital, meses, frecuencia, tasa, nota
) on public.solicitudes_credito to authenticated;
-- Para aprobar y rechazar (funciones security invoker; RLS exige administrador).
grant update (estado, motivo_rechazo, prestamo_id, resuelto_por, resuelto_en)
  on public.solicitudes_credito to authenticated;

-- Aprobar: crea el cliente (si es nuevo) y el préstamo del trabajador, en una transacción ---------
-- El préstamo nace con la fecha de la transferencia (`p_desembolso`, hoy por defecto en la app): de
-- ahí salen las cuotas. No puede ser antes del día de la solicitud ni después de hoy.

create function public.aprobar_solicitud(
  p_solicitud_id uuid,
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
  p_tasa_dueno integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_solicitud public.solicitudes_credito;
  v_cliente uuid;
  v_prestamo uuid;
begin
  -- FOR UPDATE: dos aprobaciones a la vez no crean dos préstamos. RLS solo deja al administrador.
  select * into v_solicitud
  from public.solicitudes_credito s
  where s.id = p_solicitud_id
  for update;
  if not found then
    raise exception 'La solicitud no existe' using errcode = 'P0002';
  end if;
  if v_solicitud.estado <> 'pendiente' then
    raise exception 'La solicitud ya fue resuelta' using errcode = '55000';
  end if;
  if p_tasa_dueno is null then
    raise exception 'Falta la tasa del dueño' using errcode = '23502';
  end if;
  if p_desembolso < (v_solicitud.creado_en at time zone 'America/Bogota')::date then
    raise exception 'El desembolso no puede ser antes de la solicitud' using errcode = '23514';
  end if;

  v_cliente := v_solicitud.cliente_id;
  if v_cliente is null then
    insert into public.clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id)
    values (v_solicitud.cedula, v_solicitud.nombre, v_solicitud.telefono,
            v_solicitud.direccion, v_solicitud.barrio, v_solicitud.trabajador_id)
    returning id into v_cliente;
  end if;

  v_prestamo := public.crear_prestamo(
    v_cliente, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, p_cuotas,
    v_solicitud.trabajador_id, p_tasa_dueno
  );

  -- El historial del préstamo dice de qué solicitud salió.
  update public.eventos e
  set datos = e.datos || jsonb_build_object('solicitud_id', p_solicitud_id)
  where e.prestamo_id = v_prestamo and e.tipo = 'creacion';

  update public.solicitudes_credito s
  set estado = 'aprobada',
      prestamo_id = v_prestamo,
      resuelto_por = (select auth.uid()),
      resuelto_en = now()
  where s.id = p_solicitud_id;

  return v_prestamo;
end;
$$;

comment on function public.aprobar_solicitud(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
) is 'Aprueba una solicitud pendiente: crea el cliente si es nuevo y el préstamo del trabajador desde la fecha de la transferencia, en una transacción (R-16).';

create function public.rechazar_solicitud(p_solicitud_id uuid, p_motivo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_motivo is null or length(trim(p_motivo)) not between 1 and 300 then
    raise exception 'Escribe el motivo del rechazo (máximo 300 letras)' using errcode = '23514';
  end if;

  perform 1 from public.solicitudes_credito s where s.id = p_solicitud_id for update;
  if not found then
    raise exception 'La solicitud no existe' using errcode = 'P0002';
  end if;

  -- Si ya estaba resuelta, el trigger lo rechaza (55000).
  update public.solicitudes_credito s
  set estado = 'rechazada',
      motivo_rechazo = trim(p_motivo),
      resuelto_por = (select auth.uid()),
      resuelto_en = now()
  where s.id = p_solicitud_id;
end;
$$;

comment on function public.rechazar_solicitud(uuid, text) is
  'Rechaza una solicitud pendiente con su motivo (R-16).';

revoke execute on function public.aprobar_solicitud(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
) from public, anon;
revoke execute on function public.rechazar_solicitud(uuid, text) from public, anon;
grant execute on function public.aprobar_solicitud(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
) to authenticated;
grant execute on function public.rechazar_solicitud(uuid, text) to authenticated;
