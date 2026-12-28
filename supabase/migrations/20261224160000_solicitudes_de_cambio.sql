-- T-32 · Más solicitudes del trabajador con aprobación del dueño (R-16, R-06, R-04, R-01; decisión del
-- 2026-12-24). Sigue el modelo de 20261222120000_pagos_trabajador.sql.
--
-- Una tabla, solicitudes_cambio, con tres tipos:
-- - renovacion: renovar un préstamo suyo activo con saldo (dinero nuevo, plazo, frecuencia, tasa del
--   cliente y fecha). El dueño puede ajustar todo y pone su tasa al aprobar; esa tasa NO se guarda aquí,
--   porque el trabajador lee esta tabla.
-- - datos_cliente: corregir los datos de un cliente suyo. Guarda los datos nuevos y una copia de los que
--   había (datos_antes) para ver qué cambia y para no pisar otra corrección que entró después.
-- - anular_abono: anular un abono del ciclo vigente de un préstamo suyo. Al aprobar, el abono se borra:
--   por eso abono_id no tiene llave foránea y se guardan su valor y su fecha.
-- Nada cambia hasta que el dueño aprueba. Aprobar llama a renovar_prestamo (T-31) y anular_abono
-- (T-07c): aquí no se repite ningún cálculo.
--
-- Bloqueos: primero el préstamo (o el cliente, si es de sus datos) y después la solicitud, como
-- aprobar_cobro_trabajador. Rechazar y cancelar solo bloquean la solicitud.
--
-- cancelar_solicitud_trabajador: el trabajador cancela algo suyo que sigue pendiente (crédito, pago o
-- cambio). Queda como rechazado con el motivo "Cancelada por el trabajador" y resuelto por él: los enum
-- no cambian (un valor agregado no se puede quitar).
--
-- También: cuadre_cobros separa los pagos aprobados cuyo abono se anuló (antes seguían contando como
-- cobrados), eliminar_prestamo (T-33) borra y copia las solicitudes de cambio del préstamo, y
-- cambiar_dueno_cliente (T-25) no pasa un cliente con una corrección de datos pendiente.
--
-- Los mensajes con código PR001 son para mostrarle al usuario tal cual.
-- Vuelta atrás: supabase/rollback/20261224160000_solicitudes_de_cambio.sql

create type public.tipo_solicitud_cambio as enum ('renovacion', 'datos_cliente', 'anular_abono');

create table public.solicitudes_cambio (
  id uuid primary key default gen_random_uuid(),
  tipo public.tipo_solicitud_cambio not null,
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  -- En renovacion y anular_abono lo pone la base (el cliente del préstamo).
  cliente_id uuid not null references public.clientes (id) on delete restrict,
  prestamo_id uuid references public.prestamos (id) on delete restrict,
  -- Ciclo vigente cuando se pidió: si el préstamo se renueva, ya no se puede aprobar.
  ciclo integer check (ciclo >= 1),
  -- renovacion: lo que pide.
  entregado bigint check (entregado > 0 and entregado <= 10000000),
  meses numeric check (meses between 1 and 12 and meses * 2 = trunc(meses * 2)),
  frecuencia public.frecuencia_pago,
  tasa integer check (tasa >= 0),
  fecha date,
  -- datos_cliente: los datos como deben quedar y los que había.
  cedula text check (cedula ~ '^[0-9]{4,12}$'),
  nombre text check (length(trim(nombre)) between 1 and 80),
  telefono text check (telefono ~ '^[0-9]{10}$'),
  direccion text check (length(trim(direccion)) between 1 and 120),
  barrio text check (length(trim(barrio)) between 1 and 60),
  datos_antes jsonb,
  -- anular_abono: sin llave foránea a propósito (anular_abono borra la fila del abono).
  abono_id uuid,
  abono_valor bigint check (abono_valor > 0),
  abono_fecha date,
  -- Los mismos límites del motivo de anular_abono.
  motivo text check (length(trim(motivo)) between 3 and 200),
  nota text check (length(trim(nota)) between 1 and 300),
  estado public.estado_solicitud not null default 'pendiente',
  motivo_rechazo text check (length(trim(motivo_rechazo)) between 1 and 300),
  solicitado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now(),
  resuelto_por uuid references public.perfiles (id) on delete set null,
  resuelto_en timestamptz,
  constraint cambios_campos_del_tipo check (
    num_nulls(entregado, meses, frecuencia, tasa, fecha) = case tipo when 'renovacion' then 0 else 5 end
    and num_nulls(cedula, nombre, telefono, direccion, barrio, datos_antes)
      = case tipo when 'datos_cliente' then 0 else 6 end
    and num_nulls(abono_id, abono_valor, abono_fecha, motivo)
      = case tipo when 'anular_abono' then 0 else 4 end
    and num_nulls(prestamo_id, ciclo) = case tipo when 'datos_cliente' then 2 else 0 end
  ),
  constraint cambios_meses_mensual_enteros check (frecuencia <> 'mensual' or meses = trunc(meses)),
  constraint cambios_rechazada_con_motivo check ((estado = 'rechazada') = (motivo_rechazo is not null)),
  constraint cambios_resuelta_con_fecha check ((estado <> 'pendiente') = (resuelto_en is not null))
);

-- Una sola solicitud pendiente por objeto y tipo: el abono, el préstamo que se renueva o el cliente.
create unique index cambios_una_pendiente on public.solicitudes_cambio
  (tipo, (coalesce(abono_id, prestamo_id, cliente_id))) where estado = 'pendiente';
create index cambios_pendientes on public.solicitudes_cambio (creado_en) where estado = 'pendiente';
create index cambios_trabajador on public.solicitudes_cambio (trabajador_id, creado_en desc);
create index cambios_prestamo on public.solicitudes_cambio (prestamo_id) where prestamo_id is not null;

comment on table public.solicitudes_cambio is
  'Cambios que pide un trabajador (renovar, corregir datos de un cliente, anular un abono); nada cambia hasta que el dueño aprueba (R-16, T-32).';

-- Los datos de un cliente que se pueden corregir, en un solo valor para compararlos.
create function public.datos_del_cliente(p_cliente public.clientes)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('cedula', p_cliente.cedula, 'nombre', p_cliente.nombre,
    'telefono', p_cliente.telefono, 'direccion', p_cliente.direccion, 'barrio', p_cliente.barrio);
$$;

revoke execute on function public.datos_del_cliente(public.clientes) from public, anon, authenticated;

-- Al pedir: la base pone el estado, quién, cuándo y las copias, y revisa el objeto bloqueado ---------
create function public.preparar_solicitud_cambio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_cliente public.clientes%rowtype;
  v_abono public.abonos%rowtype;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_total bigint;
  v_abonado bigint;
  v_ultimo date;
begin
  -- Security definer se salta RLS: antes de leer nada se revisa quién pide. Lo ajeno y lo que no existe
  -- dan el mismo error, sin datos.
  if new.trabajador_id is null
    or new.trabajador_id is distinct from (select public.trabajador_de_la_sesion()) then
    raise exception 'Solo pides cambios a tu nombre' using errcode = '42501';
  end if;

  if new.tipo = 'datos_cliente' then
    select * into v_cliente from public.clientes
    where id = new.cliente_id and trabajador_id = new.trabajador_id for update;
    if not found then
      raise exception 'Ese cliente no es de ese trabajador' using errcode = '42501';
    end if;
    new.prestamo_id := null;
    new.ciclo := null;
    new.datos_antes := public.datos_del_cliente(v_cliente);
    if new.datos_antes = jsonb_build_object('cedula', new.cedula, 'nombre', new.nombre,
      'telefono', new.telefono, 'direccion', new.direccion, 'barrio', new.barrio) then
      raise exception 'No cambiaste ningún dato del cliente.' using errcode = 'PR001';
    end if;
  else
    new.datos_antes := null;
    if new.tipo = 'anular_abono' then
      new.prestamo_id := (select a.prestamo_id from public.abonos a where a.id = new.abono_id);
    end if;
    select * into v_prestamo from public.prestamos
    where id = new.prestamo_id and trabajador_id = new.trabajador_id for update;
    if not found then
      raise exception 'Ese préstamo o pago no es de ese trabajador' using errcode = '42501';
    end if;
    new.cliente_id := v_prestamo.cliente_id;
    new.ciclo := v_prestamo.ciclo;

    if new.tipo = 'anular_abono' then
      select * into v_abono from public.abonos where id = new.abono_id;
      if not found then
        raise exception 'Ese pago ya se anuló. Recarga la página.' using errcode = 'PR001';
      end if;
      if v_prestamo.estado = 'anulado' then
        raise exception 'El préstamo está anulado: sus pagos no se cambian.' using errcode = 'PR001';
      end if;
      if v_abono.ciclo <> v_prestamo.ciclo then
        raise exception 'El préstamo se renovó después de ese pago: ya no se puede anular.'
          using errcode = 'PR001';
      end if;
      new.abono_valor := v_abono.valor;
      new.abono_fecha := v_abono.fecha;
    else
      if v_prestamo.estado <> 'activo' then
        raise exception 'Este préstamo ya no está activo: no se renueva.' using errcode = 'PR001';
      end if;
      select coalesce(sum(valor), 0) into v_total
      from public.cuotas where prestamo_id = v_prestamo.id and ciclo = v_prestamo.ciclo;
      select coalesce(sum(valor), 0), max(fecha) into v_abonado, v_ultimo
      from public.abonos where prestamo_id = v_prestamo.id and ciclo = v_prestamo.ciclo;
      if v_total - v_abonado <= 0 then
        raise exception 'Este préstamo ya está pagado: pide un crédito nuevo.' using errcode = 'PR001';
      end if;
      if new.fecha > v_hoy then
        raise exception 'La renovación no puede ser después de hoy.' using errcode = 'PR001';
      end if;
      if new.fecha < greatest(v_prestamo.desembolso, v_ultimo) then
        raise exception 'La renovación no puede ser antes del desembolso ni del último pago (%).',
          to_char(greatest(v_prestamo.desembolso, v_ultimo), 'DD/MM/YYYY') using errcode = 'PR001';
      end if;
    end if;
  end if;

  -- Con el objeto bloqueado, dos envíos a la vez no pasan los dos (el índice único lo asegura).
  if exists (
    select 1 from public.solicitudes_cambio s
    where s.estado = 'pendiente' and s.tipo = new.tipo
      and coalesce(s.abono_id, s.prestamo_id, s.cliente_id)
        = coalesce(new.abono_id, new.prestamo_id, new.cliente_id)
  ) then
    raise exception 'Ya hay una solicitud igual pendiente. Espera la respuesta o cancélala en Solicitudes.'
      using errcode = 'PR001';
  end if;

  new.estado := 'pendiente';
  new.motivo_rechazo := null;
  new.solicitado_por := (select auth.uid());
  new.creado_en := now();
  new.resuelto_por := null;
  new.resuelto_en := null;
  return new;
end;
$$;

revoke execute on function public.preparar_solicitud_cambio() from public, anon, authenticated;

create trigger solicitudes_cambio_preparar
before insert on public.solicitudes_cambio
for each row execute function public.preparar_solicitud_cambio();

-- Una solicitud resuelta ya no cambia; solo se deja vaciar quién la pidió o la resolvió (cuando se borra
-- ese perfil: on delete set null).
create function public.validar_resolucion_cambio()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.estado <> 'pendiente' and not (
    (to_jsonb(new) - 'solicitado_por' - 'resuelto_por')
      = (to_jsonb(old) - 'solicitado_por' - 'resuelto_por')
    and (new.solicitado_por is null or new.solicitado_por = old.solicitado_por)
    and (new.resuelto_por is null or new.resuelto_por = old.resuelto_por)
  ) then
    raise exception 'Esta solicitud ya fue resuelta.' using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_resolucion_cambio() from public, anon, authenticated;

create trigger solicitudes_cambio_solo_pendientes
before update on public.solicitudes_cambio
for each row execute function public.validar_resolucion_cambio();

-- Quién ve y quién pide ---------------------------------------------------------------------------

alter table public.solicitudes_cambio enable row level security;

create policy "administrador ve las solicitudes de cambio" on public.solicitudes_cambio
  for select to authenticated
  using ((select public.es_admin()));

create policy "trabajador ve sus solicitudes de cambio" on public.solicitudes_cambio
  for select to authenticated
  using (trabajador_id = (select public.trabajador_de_la_sesion()));

-- Que el préstamo, el cliente o el abono sean suyos lo revisa el trigger, con el objeto bloqueado.
create policy "trabajador pide cambios" on public.solicitudes_cambio
  for insert to authenticated
  with check (trabajador_id = (select public.trabajador_de_la_sesion()));

revoke all on public.solicitudes_cambio from anon, authenticated;
grant select on public.solicitudes_cambio to authenticated;
grant insert (
  tipo, trabajador_id, cliente_id, prestamo_id, entregado, meses, frecuencia, tasa, fecha,
  cedula, nombre, telefono, direccion, barrio, abono_id, motivo, nota
) on public.solicitudes_cambio to authenticated;
-- Sin UPDATE ni DELETE para nadie por la API: se resuelven solo con las funciones de abajo.

-- Aprobar -----------------------------------------------------------------------------------------

-- Bloquea el préstamo (o el cliente) y después la solicitud, y revisa que siga pendiente. Solo la usan
-- las funciones de aprobar, que antes revisan el rol.
create function public.tomar_solicitud_cambio(p_solicitud_id uuid, p_tipo public.tipo_solicitud_cambio)
returns public.solicitudes_cambio
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_solicitud public.solicitudes_cambio%rowtype;
begin
  select * into v_solicitud from public.solicitudes_cambio s
  where s.id = p_solicitud_id and s.tipo = p_tipo;
  if not found then
    raise exception 'Esa solicitud no existe' using errcode = 'P0002';
  end if;
  if v_solicitud.prestamo_id is not null then
    perform 1 from public.prestamos p where p.id = v_solicitud.prestamo_id for update;
  else
    perform 1 from public.clientes c where c.id = v_solicitud.cliente_id for update;
  end if;
  select * into v_solicitud from public.solicitudes_cambio s where s.id = p_solicitud_id for update;
  if not found then
    raise exception 'Esa solicitud no existe' using errcode = 'P0002';
  end if;
  if v_solicitud.estado <> 'pendiente' then
    raise exception 'Esta solicitud ya fue resuelta.' using errcode = '55000';
  end if;
  return v_solicitud;
end;
$$;

revoke execute on function public.tomar_solicitud_cambio(uuid, public.tipo_solicitud_cambio)
  from public, anon, authenticated;

-- Los datos son los que confirmó el dueño (pudo ajustarlos), con su tasa; p_saldo_visto y p_total_visto,
-- lo que vio en la pantalla (los compara renovar_prestamo).
create function public.aprobar_renovacion_pedida(
  p_solicitud_id uuid,
  p_entregado bigint,
  p_meses numeric,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_tasa_dueno integer,
  p_fecha date,
  p_saldo_visto bigint,
  p_total_visto bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_solicitud public.solicitudes_cambio%rowtype;
  v_prestamo public.prestamos%rowtype;
  v_resultado jsonb;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador aprueba solicitudes' using errcode = '42501';
  end if;
  v_solicitud := public.tomar_solicitud_cambio(p_solicitud_id, 'renovacion');

  select * into v_prestamo from public.prestamos p where p.id = v_solicitud.prestamo_id;
  if v_prestamo.trabajador_id is distinct from v_solicitud.trabajador_id then
    raise exception 'Este préstamo ya no es de ese trabajador: rechaza la solicitud.'
      using errcode = 'PR001';
  end if;
  if v_prestamo.estado <> 'activo' then
    raise exception 'El préstamo ya no está activo (%): no se puede renovar. Rechaza la solicitud.',
      v_prestamo.estado using errcode = 'PR001';
  end if;
  if v_prestamo.ciclo <> v_solicitud.ciclo then
    raise exception 'El préstamo ya se renovó después de esta solicitud: recházala.'
      using errcode = 'PR001';
  end if;
  -- Lo que espera respuesta cambia el saldo: un pago ya cobrado se contaría como deuda en el préstamo
  -- nuevo, y un abono del ciclo anterior ya no se podría anular.
  if exists (
    select 1 from public.cobros_trabajador c
    where c.prestamo_id = v_prestamo.id and c.estado = 'pendiente'
  ) then
    raise exception 'Este préstamo tiene pagos por aprobar: apruébalos o recházalos antes de renovar.'
      using errcode = 'PR001';
  end if;
  if exists (
    select 1 from public.solicitudes_cambio s
    where s.prestamo_id = v_prestamo.id and s.tipo = 'anular_abono' and s.estado = 'pendiente'
  ) then
    raise exception 'Te pidieron anular un pago de este préstamo: responde eso antes de renovar.'
      using errcode = 'PR001';
  end if;
  -- En renovar_prestamo null es hoy: aquí se exige la que vio el dueño.
  if p_fecha is null then
    raise exception 'Elige la fecha de la renovación.' using errcode = 'PR001';
  end if;

  v_resultado := public.renovar_prestamo(
    v_prestamo.id, p_entregado, p_meses, p_frecuencia, p_tasa, p_tasa_dueno,
    p_saldo_visto, p_total_visto, p_fecha
  );

  -- El historial dice de qué solicitud salió.
  update public.eventos e
  set datos = e.datos || jsonb_build_object('solicitud_id', v_solicitud.id)
  where e.id = (
    select max(u.id) from public.eventos u
    where u.prestamo_id = v_prestamo.id and u.tipo = 'renovacion'
  );

  update public.solicitudes_cambio s
  set estado = 'aprobada', resuelto_por = (select auth.uid()), resuelto_en = now()
  where s.id = v_solicitud.id;
  return v_resultado;
end;
$$;

comment on function public.aprobar_renovacion_pedida(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, date, bigint, bigint
) is 'Aprueba la renovación que pidió un trabajador, con los ajustes y la tasa del dueño, usando renovar_prestamo (R-16, R-06, T-32).';

create function public.aprobar_datos_cliente(p_solicitud_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_solicitud public.solicitudes_cambio%rowtype;
  v_cliente public.clientes%rowtype;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador aprueba solicitudes' using errcode = '42501';
  end if;
  v_solicitud := public.tomar_solicitud_cambio(p_solicitud_id, 'datos_cliente');

  select * into v_cliente from public.clientes c where c.id = v_solicitud.cliente_id;
  if v_cliente.trabajador_id is distinct from v_solicitud.trabajador_id then
    raise exception 'Este cliente ya no es de ese trabajador (le cambiaron el dueño): rechaza la solicitud.'
      using errcode = 'PR001';
  end if;
  if public.datos_del_cliente(v_cliente) <> v_solicitud.datos_antes then
    raise exception 'Los datos del cliente cambiaron después de esta solicitud: recházala y pídele al trabajador que la haga de nuevo.'
      using errcode = 'PR001';
  end if;

  -- Si cambia la cédula, el PIN del cliente pasa a sus últimos 4 dígitos (trigger de T-05).
  begin
    update public.clientes c
    set cedula = v_solicitud.cedula, nombre = v_solicitud.nombre, telefono = v_solicitud.telefono,
      direccion = v_solicitud.direccion, barrio = v_solicitud.barrio
    where c.id = v_cliente.id;
  exception when unique_violation then
    raise exception 'Ya hay otro cliente con la cédula %: rechaza la solicitud.', v_solicitud.cedula
      using errcode = 'PR001';
  end;

  update public.solicitudes_cambio s
  set estado = 'aprobada', resuelto_por = (select auth.uid()), resuelto_en = now()
  where s.id = v_solicitud.id;
end;
$$;

comment on function public.aprobar_datos_cliente(uuid) is
  'Aprueba la corrección de los datos de un cliente que pidió su trabajador (R-16, R-01, T-32).';

create function public.aprobar_anulacion_pedida(p_solicitud_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_solicitud public.solicitudes_cambio%rowtype;
  v_ciclo integer;
  v_resultado jsonb;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador aprueba solicitudes' using errcode = '42501';
  end if;
  v_solicitud := public.tomar_solicitud_cambio(p_solicitud_id, 'anular_abono');

  if not exists (select 1 from public.abonos a where a.id = v_solicitud.abono_id) then
    raise exception 'Ese pago ya no existe (ya se anuló): rechaza la solicitud.' using errcode = 'PR001';
  end if;
  select p.ciclo into v_ciclo from public.prestamos p where p.id = v_solicitud.prestamo_id;
  if v_ciclo <> v_solicitud.ciclo then
    raise exception 'El préstamo se renovó después de esta solicitud: ese pago ya no se puede anular. Recházala.'
      using errcode = 'PR001';
  end if;

  -- Copia y motivo en eventos, borra el abono y reactiva el préstamo si estaba pagado (T-07c).
  v_resultado := public.anular_abono(v_solicitud.abono_id, v_solicitud.motivo);

  update public.eventos e
  set datos = e.datos || jsonb_build_object('solicitud_id', v_solicitud.id)
  where e.prestamo_id = v_solicitud.prestamo_id and e.tipo = 'anulacion'
    and e.datos ->> 'abono_id' = v_solicitud.abono_id::text;

  update public.solicitudes_cambio s
  set estado = 'aprobada', resuelto_por = (select auth.uid()), resuelto_en = now()
  where s.id = v_solicitud.id;
  return v_resultado;
end;
$$;

comment on function public.aprobar_anulacion_pedida(uuid) is
  'Aprueba anular el abono que pidió un trabajador, con anular_abono y su motivo (R-16, R-04, T-32).';

create function public.rechazar_solicitud_cambio(p_solicitud_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador rechaza solicitudes' using errcode = '42501';
  end if;
  if p_motivo is null or length(trim(p_motivo)) not between 1 and 300 then
    raise exception 'Escribe el motivo del rechazo (máximo 300 letras)' using errcode = '23514';
  end if;

  -- Si ya estaba resuelta, el trigger lo rechaza (55000).
  update public.solicitudes_cambio s
  set estado = 'rechazada', motivo_rechazo = trim(p_motivo),
    resuelto_por = (select auth.uid()), resuelto_en = now()
  where s.id = p_solicitud_id;
  if not found then
    raise exception 'Esa solicitud no existe' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.rechazar_solicitud_cambio(uuid, text) is
  'Rechaza una solicitud de cambio pendiente con su motivo, que el trabajador ve (R-16, T-32).';

-- Cancelar algo propio que sigue pendiente ----------------------------------------------------------
-- Los triggers de resolución solo exigen que estuviera pendiente; quién resuelve lo deciden los permisos.
-- El trabajador sigue sin poder cambiar filas por la API: este es su único camino, y solo a "cancelada".
create function public.cancelar_solicitud_trabajador(p_origen text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_motivo constant text := 'Cancelada por el trabajador';
  v_trabajador uuid := (select public.trabajador_de_la_sesion());
  v_existe boolean;
begin
  if v_trabajador is null then
    raise exception 'Solo un trabajador activo cancela sus solicitudes' using errcode = '42501';
  end if;

  -- Si el dueño la está respondiendo, el UPDATE espera y vuelve a mirar el estado.
  if p_origen = 'credito' then
    update public.solicitudes_credito s
    set estado = 'rechazada', motivo_rechazo = c_motivo,
      resuelto_por = (select auth.uid()), resuelto_en = now()
    where s.id = p_id and s.trabajador_id = v_trabajador and s.estado = 'pendiente';
    if found then return; end if;
    v_existe := exists (
      select 1 from public.solicitudes_credito s where s.id = p_id and s.trabajador_id = v_trabajador);
  elsif p_origen = 'pago' then
    update public.cobros_trabajador s
    set estado = 'rechazado', motivo_rechazo = c_motivo,
      resuelto_por = (select auth.uid()), resuelto_en = now()
    where s.id = p_id and s.trabajador_id = v_trabajador and s.estado = 'pendiente';
    if found then return; end if;
    v_existe := exists (
      select 1 from public.cobros_trabajador s where s.id = p_id and s.trabajador_id = v_trabajador);
  elsif p_origen = 'cambio' then
    update public.solicitudes_cambio s
    set estado = 'rechazada', motivo_rechazo = c_motivo,
      resuelto_por = (select auth.uid()), resuelto_en = now()
    where s.id = p_id and s.trabajador_id = v_trabajador and s.estado = 'pendiente';
    if found then return; end if;
    v_existe := exists (
      select 1 from public.solicitudes_cambio s where s.id = p_id and s.trabajador_id = v_trabajador);
  else
    raise exception 'Tipo de solicitud desconocido' using errcode = '22023';
  end if;

  if v_existe then
    raise exception 'Esta solicitud ya no está pendiente. Recarga la página.' using errcode = 'PR001';
  end if;
  -- La de otro trabajador y la que no existe dan el mismo error.
  raise exception 'Esa solicitud no existe' using errcode = 'P0002';
end;
$$;

comment on function public.cancelar_solicitud_trabajador(text, uuid) is
  'El trabajador cancela una solicitud suya pendiente: credito, pago o cambio. Queda rechazada con su rastro (R-16, T-32).';

revoke execute on function public.aprobar_renovacion_pedida(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, date, bigint, bigint
) from public, anon;
revoke execute on function public.aprobar_datos_cliente(uuid) from public, anon;
revoke execute on function public.aprobar_anulacion_pedida(uuid) from public, anon;
revoke execute on function public.rechazar_solicitud_cambio(uuid, text) from public, anon;
revoke execute on function public.cancelar_solicitud_trabajador(text, uuid) from public, anon;
grant execute on function public.aprobar_renovacion_pedida(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, date, bigint, bigint
) to authenticated;
grant execute on function public.aprobar_datos_cliente(uuid) to authenticated;
grant execute on function public.aprobar_anulacion_pedida(uuid) to authenticated;
grant execute on function public.rechazar_solicitud_cambio(uuid, text) to authenticated;
grant execute on function public.cancelar_solicitud_trabajador(text, uuid) to authenticated;

-- Cuadre: un pago aprobado cuyo abono se anuló ya no es dinero cobrado --------------------------------
-- El pago aprobado no se toca (es el registro de lo que pasó); se nota que su abono ya no existe. La
-- columna va al final: la app ya desplegada sigue leyendo la vista igual.
create or replace view public.cuadre_cobros with (security_invoker = true) as
select f.trabajador_id, f.estado, count(*)::integer as cantidad, sum(f.valor)::bigint as valor, f.anulado
from (
  select c.trabajador_id, c.estado, c.valor,
    c.estado = 'aprobado' and not exists (select 1 from public.abonos a where a.id = c.abono_id) as anulado
  from public.cobros_trabajador c
) f
group by f.trabajador_id, f.estado, f.anulado;

comment on view public.cuadre_cobros is
  'Pagos registrados por cada trabajador, sumados por estado; "anulado": aprobados cuyo abono se anuló (T-14b, T-32).';

-- Cambiar el dueño de un cliente (T-25) espera a que se responda su corrección de datos -----------------
-- Igual a 20261216120000_cambiar_dueno_cliente.sql salvo la revisión de solicitudes_cambio.
create or replace function public.cambiar_dueno_cliente(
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

  -- La corrección de datos pendiente es del trabajador que la pidió: el nuevo no la ve y no podría pedir
  -- otra. Las de sus préstamos no estorban: esos préstamos siguen siendo del trabajador anterior.
  select t.nombre into v_pendiente
  from public.solicitudes_cambio s
  join public.trabajadores t on t.id = s.trabajador_id
  where s.cliente_id = p_cliente_id and s.tipo = 'datos_cliente' and s.estado = 'pendiente';
  if found then
    raise exception 'Este cliente tiene una corrección de datos pendiente de %: apruébala o recházala antes de cambiar el dueño.',
      v_pendiente using errcode = 'PR001';
  end if;

  -- El trigger clientes_registrar_cambio_dueno deja el registro.
  update public.clientes c set trabajador_id = p_trabajador_id where c.id = p_cliente_id;
end;
$$;

-- === Bloque aparte: eliminar un crédito (T-33) borra también sus solicitudes de cambio, con su copia ===
-- Igual a 20261224120000_eliminar_prestamo.sql salvo v_cambios.
create or replace function public.eliminar_prestamo(
  p_prestamo_id uuid,
  p_ciclo_visto integer,
  p_abonado_visto bigint,
  p_pendiente_visto bigint,
  p_evento_visto bigint,
  p_motivo text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_abonado bigint;
  v_pendiente bigint;
  v_evento bigint;
  v_cuotas jsonb;
  v_abonos jsonb;
  v_eventos jsonb;
  v_cobros jsonb;
  v_solicitud jsonb;
  v_cambios jsonb;
  v_copia uuid;
begin
  -- security definer se salta RLS: el rol se revisa aquí.
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador elimina créditos' using errcode = '42501';
  end if;
  if length(v_motivo) < 3 or length(v_motivo) > 200 then
    raise exception 'Escribe por qué lo eliminas (de 3 a 200 letras).' using errcode = 'PR001';
  end if;

  -- Mismo orden de bloqueo que las demás funciones: primero el préstamo. Con él bloqueado no entran
  -- abonos, renovaciones, eventos ni pagos del trabajador (preparar_cobro_trabajador también lo
  -- bloquea). Rechazar un pago solo bloquea ese pago: por eso se bloquean también los pagos.
  select * into v_prestamo from public.prestamos where id = p_prestamo_id for update;
  if not found then
    raise exception 'Ese crédito no existe o ya se eliminó.' using errcode = 'PR001';
  end if;
  perform 1 from public.cobros_trabajador where prestamo_id = v_prestamo.id for update;

  select coalesce(sum(valor), 0) into v_abonado
  from public.abonos where prestamo_id = v_prestamo.id;
  select coalesce(sum(valor), 0) into v_pendiente
  from public.cobros_trabajador where prestamo_id = v_prestamo.id and estado = 'pendiente';
  select coalesce(max(id), 0) into v_evento
  from public.eventos where prestamo_id = v_prestamo.id;
  if p_ciclo_visto is distinct from v_prestamo.ciclo
    or p_abonado_visto is distinct from v_abonado
    or p_pendiente_visto is distinct from v_pendiente
    or p_evento_visto is distinct from v_evento then
    raise exception 'El crédito cambió mientras lo revisabas. Recarga la ficha y mira las cifras antes de eliminarlo.'
      using errcode = 'PR001';
  end if;

  with borrados as (
    delete from public.solicitudes_credito where prestamo_id = v_prestamo.id returning *
  )
  select to_jsonb(b) into v_solicitud from borrados b;

  -- T-32: lo que el trabajador pidió cambiar de este préstamo (renovarlo o anular un abono). Corregir
  -- los datos del cliente no es del préstamo (prestamo_id vacío) y se queda.
  with borrados as (
    delete from public.solicitudes_cambio where prestamo_id = v_prestamo.id returning *
  )
  select jsonb_agg(to_jsonb(b) order by b.creado_en, b.id) into v_cambios from borrados b;

  with borrados as (
    delete from public.cobros_trabajador where prestamo_id = v_prestamo.id returning *
  )
  select coalesce(jsonb_agg(to_jsonb(b) order by b.creado_en, b.id), '[]') into v_cobros from borrados b;

  with borrados as (
    delete from public.abonos where prestamo_id = v_prestamo.id returning *
  )
  select coalesce(jsonb_agg(to_jsonb(b) order by b.ciclo, b.fecha, b.creado_en, b.id), '[]')
  into v_abonos from borrados b;

  with borrados as (
    delete from public.eventos where prestamo_id = v_prestamo.id returning *
  )
  select coalesce(jsonb_agg(to_jsonb(b) order by b.id), '[]') into v_eventos from borrados b;

  with borrados as (
    delete from public.cuotas where prestamo_id = v_prestamo.id returning *
  )
  select coalesce(jsonb_agg(to_jsonb(b) order by b.ciclo, b.numero), '[]') into v_cuotas from borrados b;

  delete from public.prestamos where id = v_prestamo.id;

  insert into public.prestamos_eliminados (prestamo_id, cliente_id, copia, motivo, eliminado_por)
  values (
    v_prestamo.id,
    v_prestamo.cliente_id,
    jsonb_build_object('prestamo', to_jsonb(v_prestamo), 'cuotas', v_cuotas, 'abonos', v_abonos,
      'eventos', v_eventos, 'cobros_trabajador', v_cobros, 'solicitud', v_solicitud)
      -- Solo si había: las copias sin solicitudes de cambio quedan como en T-33.
      || case when v_cambios is null then '{}'::jsonb
        else jsonb_build_object('solicitudes_cambio', v_cambios) end,
    v_motivo,
    (select auth.uid())
  )
  returning id into v_copia;

  return v_copia;
end;
$$;
