-- T-14b · Pagos que registra el trabajador y que el dueño aprueba (R-16, R-04; decisiones del
-- 2026-12-10 y 2026-12-11).
--
-- El trabajador registra el pago de un cliente suyo (un préstamo vigente suyo): valor, fecha y nota.
-- Queda "pendiente": no es un abono, no baja el saldo, no entra a la caja y el cliente no lo ve en su
-- portal (cuenta_cliente solo lee public.abonos). El administrador lo aprueba o lo rechaza:
-- - aprobar_cobro_trabajador: guarda el abono con la MISMA función del abono rápido
--   (public.registrar_abono, T-07c: cuota más antigua y caja en una transacción), con el préstamo y el
--   pago bloqueados para que no se apruebe dos veces. Si el préstamo cambió (se renovó, ya no está
--   activo o su saldo ahora es menor) falla con un mensaje para el usuario (PR001).
-- - rechazar_cobro_trabajador: guarda el motivo; el trabajador lo ve y puede registrarlo de nuevo.
--
-- La tabla se llama cobros_trabajador (y no "pagos") para no confundirla con pagos_trabajadores (T-17),
-- que es lo que el dueño le paga al trabajador.
--
-- Tope: no se registra más que el saldo del ciclo vigente menos los pagos pendientes de ese préstamo.
-- Lo revisa el trigger de inserción con el préstamo bloqueado (FOR UPDATE, como registrar_abono), así
-- que dos registros al mismo tiempo no pasan del saldo.
--
-- Los mensajes con código PR001 son para mostrarle al usuario tal cual.
-- Vuelta atrás: supabase/rollback/20261222120000_pagos_trabajador.sql

create type public.estado_cobro as enum ('pendiente', 'aprobado', 'rechazado');

create table public.cobros_trabajador (
  id uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  prestamo_id uuid not null references public.prestamos (id) on delete restrict,
  -- Ciclo vigente del préstamo cuando se registró (lo pone el trigger). Si el préstamo se renueva,
  -- el pago ya no se puede aprobar.
  ciclo integer not null check (ciclo >= 1),
  valor bigint not null check (valor > 0),
  fecha date not null,
  nota text check (nota is null or length(trim(nota)) between 1 and 300),
  estado public.estado_cobro not null default 'pendiente',
  motivo_rechazo text check (motivo_rechazo is null or length(trim(motivo_rechazo)) between 1 and 300),
  -- Abono que se creó al aprobar. Sin llave foránea a propósito: anular_abono (T-07c) borra la fila
  -- del abono y el pago aprobado conserva el id como registro.
  abono_id uuid unique,
  registrado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  resuelto_por uuid references public.perfiles (id) on delete set null,
  resuelto_en timestamptz,
  constraint cobros_aprobado_con_abono check ((estado = 'aprobado') = (abono_id is not null)),
  constraint cobros_rechazado_con_motivo check ((estado = 'rechazado') = (motivo_rechazo is not null)),
  constraint cobros_resuelto_con_fecha check ((estado <> 'pendiente') = (resuelto_en is not null))
);

create index cobros_pendientes on public.cobros_trabajador (creado_en) where estado = 'pendiente';
create index cobros_pendientes_prestamo on public.cobros_trabajador (prestamo_id, ciclo)
  where estado = 'pendiente';
create index cobros_trabajador_recientes on public.cobros_trabajador (trabajador_id, creado_en desc);

comment on table public.cobros_trabajador is
  'Pagos de clientes que registra un trabajador; quedan pendientes hasta que el dueño los aprueba (se vuelven abono) o los rechaza (R-16, T-14b).';

-- Pesos con puntos de miles para los mensajes (el dinero siempre es entero).
create function public.pesos_texto(p_valor bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select '$' || replace(to_char(p_valor, 'FM999,999,999,999,999'), ',', '.');
$$;

-- Solo da formato (la usan el trigger de registro y la función de aprobar).
revoke execute on function public.pesos_texto(bigint) from public, anon;
grant execute on function public.pesos_texto(bigint) to authenticated;

-- Al registrar: la base pone el estado, el ciclo y quién lo registró, y revisa el préstamo -----------
create function public.preparar_cobro_trabajador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_total bigint;
  v_abonado bigint;
  v_pendiente bigint;
  v_tope bigint;
begin
  -- Security definer se salta RLS: antes de leer nada se revisa quién registra, para no contarle a un
  -- trabajador el saldo de un préstamo ajeno en el mensaje de error.
  if not (select public.es_admin())
    and new.trabajador_id is distinct from (select public.trabajador_de_la_sesion()) then
    raise exception 'Solo registras pagos a tu nombre' using errcode = '42501';
  end if;

  select * into v_prestamo from public.prestamos where id = new.prestamo_id for update;
  if not found or v_prestamo.trabajador_id is distinct from new.trabajador_id then
    raise exception 'Ese préstamo no es de ese trabajador' using errcode = '42501';
  end if;
  if v_prestamo.estado <> 'activo' then
    raise exception 'Este préstamo ya no está activo: no se le registran pagos.' using errcode = 'PR001';
  end if;
  if new.valor is null or new.valor <= 0 then
    raise exception 'El pago debe ser mayor que cero.' using errcode = 'PR001';
  end if;
  if new.fecha is null or new.fecha > v_hoy then
    raise exception 'La fecha del pago no puede ser después de hoy.' using errcode = 'PR001';
  end if;
  if new.fecha < v_prestamo.desembolso then
    raise exception 'La fecha del pago no puede ser antes del desembolso (%).',
      to_char(v_prestamo.desembolso, 'DD/MM/YYYY') using errcode = 'PR001';
  end if;

  select coalesce(sum(valor), 0) into v_total
  from public.cuotas where prestamo_id = new.prestamo_id and ciclo = v_prestamo.ciclo;
  select coalesce(sum(valor), 0) into v_abonado
  from public.abonos where prestamo_id = new.prestamo_id and ciclo = v_prestamo.ciclo;
  select coalesce(sum(valor), 0) into v_pendiente
  from public.cobros_trabajador
  where prestamo_id = new.prestamo_id and ciclo = v_prestamo.ciclo and estado = 'pendiente';
  v_tope := v_total - v_abonado - v_pendiente;

  if new.valor > v_tope then
    if v_pendiente > 0 then
      raise exception 'El pago pasa de lo que falta por cobrar: saldo % menos % por aprobar = %.',
        public.pesos_texto(v_total - v_abonado), public.pesos_texto(v_pendiente),
        public.pesos_texto(greatest(v_tope, 0)) using errcode = 'PR001';
    end if;
    raise exception 'El pago pasa del saldo del préstamo (%).', public.pesos_texto(v_tope)
      using errcode = 'PR001';
  end if;

  new.ciclo := v_prestamo.ciclo;
  new.estado := 'pendiente';
  new.motivo_rechazo := null;
  new.abono_id := null;
  new.registrado_por := (select auth.uid());
  new.creado_en := now();
  new.resuelto_por := null;
  new.resuelto_en := null;
  return new;
end;
$$;

revoke execute on function public.preparar_cobro_trabajador() from public, anon, authenticated;

create trigger cobros_trabajador_preparar
before insert on public.cobros_trabajador
for each row execute function public.preparar_cobro_trabajador();

-- Un pago resuelto ya no cambia. Solo se deja que se vacíe quién lo registró o lo resolvió (cuando se
-- borra ese perfil: on delete set null).
create function public.validar_resolucion_cobro()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.estado <> 'pendiente' and not (
    (to_jsonb(new) - 'registrado_por' - 'resuelto_por')
      = (to_jsonb(old) - 'registrado_por' - 'resuelto_por')
    and (new.registrado_por is null or new.registrado_por = old.registrado_por)
    and (new.resuelto_por is null or new.resuelto_por = old.resuelto_por)
  ) then
    raise exception 'Este pago ya fue resuelto.' using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_resolucion_cobro() from public, anon, authenticated;

create trigger cobros_trabajador_solo_pendientes
before update on public.cobros_trabajador
for each row execute function public.validar_resolucion_cobro();

-- Quién ve y quién registra ---------------------------------------------------------------------

alter table public.cobros_trabajador enable row level security;

-- El administrador solo lee: aprueba y rechaza con las funciones de abajo (security definer), nunca
-- cambiando la fila directo (así no queda un pago "aprobado" sin su abono).
create policy "administrador ve los cobros" on public.cobros_trabajador
  for select to authenticated
  using ((select public.es_admin()));

create policy "trabajador ve sus cobros" on public.cobros_trabajador
  for select to authenticated
  using (trabajador_id = (select public.trabajador_de_la_sesion()));

create policy "trabajador registra cobros de sus préstamos" on public.cobros_trabajador
  for insert to authenticated
  with check (
    trabajador_id = (select public.trabajador_de_la_sesion())
    and exists (
      select 1 from public.prestamos p
      where p.id = cobros_trabajador.prestamo_id
        and p.trabajador_id = (select public.trabajador_de_la_sesion())
    )
  );

revoke all on public.cobros_trabajador from anon, authenticated;
grant select on public.cobros_trabajador to authenticated;
grant insert (trabajador_id, prestamo_id, valor, fecha, nota) on public.cobros_trabajador
  to authenticated;
-- Sin UPDATE ni DELETE para nadie por la API: aprobar_cobro_trabajador y rechazar_cobro_trabajador
-- (security definer) son el único camino para resolver un pago.

-- Cuadre por trabajador: cuánto y cuántos pagos hay en cada estado. Security invoker: el
-- administrador ve el de todos; el trabajador, solo el suyo.
create view public.cuadre_cobros with (security_invoker = true) as
select trabajador_id, estado, count(*)::integer as cantidad, sum(valor)::bigint as valor
from public.cobros_trabajador
group by trabajador_id, estado;

revoke all on public.cuadre_cobros from anon, authenticated;
grant select on public.cuadre_cobros to authenticated;

comment on view public.cuadre_cobros is
  'Pagos registrados por cada trabajador, sumados por estado (cuadre de T-14b).';

-- Aprobar: el pago se vuelve abono con registrar_abono ----------------------------------------------

create function public.aprobar_cobro_trabajador(p_cobro_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo_id uuid;
  v_prestamo public.prestamos%rowtype;
  v_cobro public.cobros_trabajador%rowtype;
  v_total bigint;
  v_abonado bigint;
  v_saldo bigint;
  v_resultado jsonb;
  v_abono uuid;
begin
  -- Security definer se salta RLS y los permisos de la tabla: lo primero es revisar que sea el
  -- administrador.
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador aprueba pagos' using errcode = '42501';
  end if;

  select c.prestamo_id into v_prestamo_id from public.cobros_trabajador c where c.id = p_cobro_id;
  if not found then
    raise exception 'Ese pago no existe' using errcode = 'P0002';
  end if;
  -- Mismo orden de bloqueo que registrar_abono y el registro del pago: primero el préstamo.
  select * into v_prestamo from public.prestamos p where p.id = v_prestamo_id for update;
  select * into v_cobro from public.cobros_trabajador c where c.id = p_cobro_id for update;
  if v_cobro.estado <> 'pendiente' then
    raise exception 'Este pago ya fue resuelto.' using errcode = '55000';
  end if;

  if v_prestamo.estado <> 'activo' then
    raise exception 'El préstamo ya no está activo (%): este pago no se puede aprobar. Recházalo con el motivo.',
      v_prestamo.estado using errcode = 'PR001';
  end if;
  if v_prestamo.ciclo <> v_cobro.ciclo then
    raise exception 'El préstamo se renovó después de este pago: no se puede aprobar. Recházalo y pídele al trabajador que lo registre de nuevo.'
      using errcode = 'PR001';
  end if;

  select coalesce(sum(valor), 0) into v_total
  from public.cuotas where prestamo_id = v_prestamo.id and ciclo = v_prestamo.ciclo;
  select coalesce(sum(valor), 0) into v_abonado
  from public.abonos where prestamo_id = v_prestamo.id and ciclo = v_prestamo.ciclo;
  v_saldo := v_total - v_abonado;
  if v_cobro.valor > v_saldo then
    raise exception 'El saldo del préstamo ahora es % y este pago es de %: no se puede aprobar. Recházalo con el motivo.',
      public.pesos_texto(v_saldo), public.pesos_texto(v_cobro.valor) using errcode = 'PR001';
  end if;

  -- La misma función del abono rápido: revisa todo otra vez, guarda el abono y su evento, y deja el
  -- préstamo "pagado" si llega a cero.
  v_resultado := public.registrar_abono(v_cobro.prestamo_id, v_cobro.valor, v_cobro.fecha);
  v_abono := (v_resultado ->> 'abono_id')::uuid;

  -- El historial del abono dice de qué pago del trabajador salió.
  update public.eventos e
  set datos = e.datos || jsonb_build_object('cobro_id', v_cobro.id, 'trabajador_id', v_cobro.trabajador_id)
  where e.prestamo_id = v_cobro.prestamo_id and e.tipo = 'abono' and e.datos ->> 'abono_id' = v_abono::text;

  update public.cobros_trabajador c
  set estado = 'aprobado',
      abono_id = v_abono,
      resuelto_por = (select auth.uid()),
      resuelto_en = now()
  where c.id = p_cobro_id;

  return v_resultado || jsonb_build_object('cobro_id', p_cobro_id);
end;
$$;

comment on function public.aprobar_cobro_trabajador(uuid) is
  'Aprueba un pago pendiente del trabajador: lo guarda como abono con registrar_abono, en una transacción (R-16, R-04, T-14b).';

create function public.rechazar_cobro_trabajador(p_cobro_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Security definer: lo primero es revisar que sea el administrador.
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador rechaza pagos' using errcode = '42501';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 1 and 300 then
    raise exception 'Escribe el motivo del rechazo (máximo 300 letras)' using errcode = '23514';
  end if;

  perform 1 from public.cobros_trabajador c where c.id = p_cobro_id for update;
  if not found then
    raise exception 'Ese pago no existe' using errcode = 'P0002';
  end if;

  -- Si ya estaba resuelto, el trigger lo rechaza (55000).
  update public.cobros_trabajador c
  set estado = 'rechazado',
      motivo_rechazo = trim(p_motivo),
      resuelto_por = (select auth.uid()),
      resuelto_en = now()
  where c.id = p_cobro_id;
end;
$$;

comment on function public.rechazar_cobro_trabajador(uuid, text) is
  'Rechaza un pago pendiente del trabajador con su motivo, que el trabajador ve (R-16, T-14b).';

revoke execute on function public.aprobar_cobro_trabajador(uuid) from public, anon;
revoke execute on function public.rechazar_cobro_trabajador(uuid, text) from public, anon;
grant execute on function public.aprobar_cobro_trabajador(uuid) to authenticated;
grant execute on function public.rechazar_cobro_trabajador(uuid, text) to authenticated;
