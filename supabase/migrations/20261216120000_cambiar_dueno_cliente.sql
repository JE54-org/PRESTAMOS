-- T-25 · Cambiar el dueño de un cliente (R-15, R-01, R-16; decisión del responsable del 2026-12-16).
--
-- Desde la ficha, el administrador pasa un cliente a sí mismo (trabajador_id vacío) o a otro
-- trabajador activo. Así un cliente cuyo trabajador quedó inactivo puede volver a recibir préstamos.
-- Los préstamos viejos siguen siendo del trabajador anterior (no se mueve lo que se le debe ni lo que
-- se le pagó); los préstamos nuevos salen a nombre del dueño nuevo.
--
-- - cambiar_dueno_cliente: solo el administrador. Bloquea el cliente, compara el dueño que vio la
--   pantalla (para no pisar un cambio que entró mientras tanto), exige un dueño distinto y, si es un
--   trabajador, que exista y esté activo. No cambia el dueño mientras el cliente tenga una solicitud
--   de crédito pendiente (decisión del responsable del 2026-12-16: el administrador la aprueba o la rechaza antes; así
--   ninguna solicitud queda a nombre de un trabajador que ya no es el dueño).
-- - cambios_dueno_cliente: registro de cada cambio (de quién a quién, quién y cuándo). La tabla
--   `eventos` es solo de préstamos (prestamo_id obligatorio), por eso va aparte. Lo llena un trigger
--   de clientes, así queda registrado también un cambio hecho por otro camino.
-- - Solicitudes: el trabajador solo pide para un cliente que es suyo al momento de guardar (se
--   bloquea el cliente y se vuelve a leer su dueño); con el bloqueo de cambiar_dueno_cliente, una
--   solicitud y un cambio de dueño simultáneos no dejan una solicitud pendiente del dueño anterior.
--   Al aprobarla se revisa otra vez que el cliente siga siendo de ese trabajador.
-- - RLS: el trabajador también ve los clientes de sus préstamos, aunque ya no sean suyos: sigue
--   cobrando su parte de lo que pagan sus préstamos viejos (T-23) y su cartera no los pierde.
-- - crear_prestamo_de_cliente: préstamo nuevo para un cliente que ya existe con el dueño que vio la
--   pantalla. Bloquea el cliente, compara ese dueño y crea el préstamo a nombre del dueño actual
--   con crear_prestamo (T-07b).
--
-- Los mensajes con código PR001 son para mostrarle al usuario tal cual.
-- Vuelta atrás: supabase/rollback/20261216120000_cambiar_dueno_cliente.sql

-- Registro de los cambios de dueño ----------------------------------------------------------------

create table public.cambios_dueno_cliente (
  id bigint generated always as identity primary key,
  cliente_id uuid not null references public.clientes (id) on delete restrict,
  -- Vacío = el dueño (el administrador).
  trabajador_antes uuid references public.trabajadores (id) on delete restrict,
  trabajador_despues uuid references public.trabajadores (id) on delete restrict,
  cambiado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  constraint cambios_dueno_distinto check (trabajador_antes is distinct from trabajador_despues)
);

create index cambios_dueno_cliente_cliente on public.cambios_dueno_cliente (cliente_id, creado_en);

comment on table public.cambios_dueno_cliente is
  'Cada cambio de dueño de un cliente: de quién a quién (vacío = el dueño), quién y cuándo (R-15, T-25).';

alter table public.cambios_dueno_cliente enable row level security;

create policy "administrador ve los cambios de dueño" on public.cambios_dueno_cliente
  for select to authenticated
  using ((select public.es_admin()));

-- Solo lo escribe el trigger (security definer).
revoke all on public.cambios_dueno_cliente from anon, authenticated;
grant select on public.cambios_dueno_cliente to authenticated;

create function public.registrar_cambio_dueno_cliente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.cambios_dueno_cliente (cliente_id, trabajador_antes, trabajador_despues, cambiado_por)
  values (new.id, old.trabajador_id, new.trabajador_id, (select auth.uid()));
  return null;
end;
$$;

revoke execute on function public.registrar_cambio_dueno_cliente() from public, anon, authenticated;

create trigger clientes_registrar_cambio_dueno
  after update of trabajador_id on public.clientes
  for each row
  when (old.trabajador_id is distinct from new.trabajador_id)
  execute function public.registrar_cambio_dueno_cliente();

-- Cambiar el dueño --------------------------------------------------------------------------------

create function public.cambiar_dueno_cliente(
  p_cliente_id uuid,
  p_trabajador_id uuid,
  p_dueno_visto uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes uuid;
  v_pendiente text;
begin
  -- security definer se salta RLS: el rol se revisa aquí.
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador cambia el dueño de un cliente' using errcode = '42501';
  end if;

  -- FOR UPDATE: un préstamo nuevo (crear_prestamo_de_cliente) o una solicitud del trabajador para
  -- este cliente esperan a que termine el cambio, y al revés.
  select c.trabajador_id into v_antes from public.clientes c where c.id = p_cliente_id for update;
  if not found then
    raise exception 'El cliente no existe.' using errcode = 'PR001';
  end if;
  if v_antes is distinct from p_dueno_visto then
    raise exception 'El dueño de este cliente cambió mientras lo revisabas. Recarga la ficha.'
      using errcode = 'PR001';
  end if;
  if v_antes is not distinct from p_trabajador_id then
    raise exception 'El cliente ya es de ese dueño: elige otro.' using errcode = 'PR001';
  end if;
  -- FOR SHARE: el trabajador no se desactiva mientras tanto.
  if p_trabajador_id is not null then
    perform 1 from public.trabajadores t where t.id = p_trabajador_id and t.activo for share;
    if not found then
      raise exception 'Ese trabajador no existe o ya no está activo: elige otro.'
        using errcode = 'PR001';
    end if;
  end if;

  select t.nombre into v_pendiente
  from public.solicitudes_credito s
  join public.trabajadores t on t.id = s.trabajador_id
  where s.cliente_id = p_cliente_id and s.estado = 'pendiente'
  order by s.creado_en
  limit 1;
  if found then
    raise exception 'Este cliente tiene una solicitud de crédito pendiente de %: apruébala o recházala antes de cambiar el dueño.',
      v_pendiente using errcode = 'PR001';
  end if;

  -- El trigger clientes_registrar_cambio_dueno deja el registro.
  update public.clientes c set trabajador_id = p_trabajador_id where c.id = p_cliente_id;
end;
$$;

comment on function public.cambiar_dueno_cliente(uuid, uuid, uuid) is
  'Pasa un cliente al dueño (trabajador vacío) o a otro trabajador activo; los préstamos viejos no cambian de trabajador (R-15, T-25).';

revoke all on function public.cambiar_dueno_cliente(uuid, uuid, uuid) from public, anon;
grant execute on function public.cambiar_dueno_cliente(uuid, uuid, uuid) to authenticated;

-- Préstamo nuevo con el dueño que vio la pantalla -------------------------------------------------

create function public.crear_prestamo_de_cliente(
  p_cliente_id uuid,
  p_dueno_visto uuid,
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
  p_tasa_dueno integer default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_dueno uuid;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador crea préstamos' using errcode = '42501';
  end if;

  -- FOR SHARE: un cambio de dueño simultáneo espera a que el préstamo quede guardado (o al revés).
  select c.trabajador_id into v_dueno from public.clientes c where c.id = p_cliente_id for share;
  if not found then
    raise exception 'El cliente no existe.' using errcode = 'PR001';
  end if;
  if v_dueno is distinct from p_dueno_visto then
    raise exception 'El dueño de este cliente cambió mientras revisabas el préstamo. Vuelve a la ficha y revísalo otra vez.'
      using errcode = 'PR001';
  end if;

  -- El préstamo es del dueño del cliente (T-18). crear_prestamo revisa las cuotas, la fecha, que el
  -- trabajador esté activo (23503) y RLS.
  return public.crear_prestamo(
    p_cliente_id, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, p_cuotas,
    v_dueno, p_tasa_dueno
  );
end;
$$;

comment on function public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
) is 'Préstamo nuevo para un cliente que ya existe, a nombre de su dueño; falla si el dueño no es el que vio la pantalla (R-02, R-15, T-25).';

revoke all on function public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
) from public, anon;
grant execute on function public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
) to authenticated;

-- Solicitudes: el cliente es del trabajador al guardarla y al aprobarla ----------------------------
-- Al guardar, la política "trabajador pide créditos" lo revisa con la foto de la consulta; este
-- trigger bloquea el cliente y vuelve a leer su dueño, así un cambio de dueño que se confirmó
-- mientras tanto cuenta (42501, el mismo código de la política, que la aplicación ya traduce a "ese
-- cliente ya no es tuyo"). Al aprobar (propuesta del revisor conjunto del 2026-12-11), si el cliente
-- ya no es de ese trabajador (por ejemplo, su dueño se cambió con un update directo), la aprobación
-- falla completa (PR001) y el préstamo no queda a nombre de quien ya no es el dueño.

create function public.solicitud_de_cliente_del_trabajador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dueno uuid;
begin
  if new.cliente_id is null then
    return new;
  end if;
  select c.trabajador_id into v_dueno from public.clientes c where c.id = new.cliente_id for share;
  if found and v_dueno is distinct from new.trabajador_id then
    if tg_op = 'INSERT' then
      raise exception 'El cliente no es de este trabajador' using errcode = '42501';
    end if;
    raise exception 'Este cliente ya no es de ese trabajador (le cambiaron el dueño): rechaza la solicitud.'
      using errcode = 'PR001';
  end if;
  return new;
end;
$$;

revoke execute on function public.solicitud_de_cliente_del_trabajador() from public, anon, authenticated;

create trigger solicitudes_cliente_del_trabajador
  before insert on public.solicitudes_credito
  for each row execute function public.solicitud_de_cliente_del_trabajador();

create trigger solicitudes_cliente_del_trabajador_al_aprobar
  before update of estado on public.solicitudes_credito
  for each row
  when (new.estado = 'aprobada' and old.estado = 'pendiente')
  execute function public.solicitud_de_cliente_del_trabajador();

-- El trabajador ve los clientes de sus préstamos ---------------------------------------------------
-- Solo lectura, como "trabajador ve sus clientes". Sin recursión: las políticas de préstamos no leen
-- clientes. (Con sus solicitudes no se puede: la política de insertar solicitudes lee clientes.)

create policy "trabajador ve los clientes de sus préstamos" on public.clientes
  for select to authenticated
  using (exists (
    select 1 from public.prestamos p
    where p.cliente_id = clientes.id and p.trabajador_id = (select public.trabajador_de_la_sesion())
  ));
