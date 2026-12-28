-- T-33 · Eliminar un crédito del todo (R-02, R-14; decisión del 2026-12-24).
--
-- El administrador borra un préstamo que se registró por error, en cualquier estado (activo, pagado,
-- anulado o renovado): el préstamo con sus cuotas, abonos, eventos, los pagos que registró su
-- trabajador (cobros_trabajador) y la solicitud de crédito de la que salió. La caja, los cierres y el
-- panel se calculan de esas tablas, así que quedan como si el crédito no hubiera existido.
--
-- La solicitud aprobada también se borra: su restricción solicitudes_aprobada_con_prestamo exige el
-- préstamo, y dejarla sería mostrarle al trabajador un crédito aprobado que no existe.
--
-- No se tocan el cliente ni lo que ya se le pagó al trabajador (pagos_trabajadores): lo pagado de más
-- queda como adelanto.
--
-- Antes de terminar, todo lo borrado queda copiado en prestamos_eliminados, que no cuenta en ninguna
-- cifra. La copia sale de los mismos DELETE (returning): es exactamente lo que se borró.
--
-- Los triggers de esas tablas son de INSERT y UPDATE: no hace falta abrir ninguna excepción.
-- Los mensajes con código PR001 son para mostrarle al usuario tal cual.
-- Vuelta atrás: supabase/rollback/20261224120000_eliminar_prestamo.sql

create table public.prestamos_eliminados (
  id uuid primary key default gen_random_uuid(),
  -- Sin llave foránea: el préstamo ya no existe.
  prestamo_id uuid not null unique,
  cliente_id uuid not null references public.clientes (id) on delete restrict,
  -- { prestamo, cuotas, abonos, eventos, cobros_trabajador, solicitud (null si no salió de una) }
  copia jsonb not null,
  motivo text not null check (length(trim(motivo)) between 3 and 200),
  eliminado_por uuid references public.perfiles (id) on delete set null,
  eliminado_en timestamptz not null default now()
);

create index prestamos_eliminados_cliente on public.prestamos_eliminados (cliente_id);

comment on table public.prestamos_eliminados is
  'Copia de cada crédito eliminado, con motivo, quién y cuándo (T-33). No cuenta en ninguna cifra.';

alter table public.prestamos_eliminados enable row level security;

create policy "administrador ve los créditos eliminados" on public.prestamos_eliminados
  for select to authenticated
  using ((select public.es_admin()));

-- Solo lectura por la API, también para la clave secreta: la única que escribe es la función.
revoke all on public.prestamos_eliminados from public, anon, authenticated, service_role;
grant select on public.prestamos_eliminados to authenticated, service_role;

-- Los p_..._visto son lo que había cuando se armó la pantalla; si algo cambió, no se borra nada:
-- - p_ciclo_visto y p_abonado_visto: el ciclo vigente y lo abonado en todos los ciclos.
-- - p_pendiente_visto: la suma de los pagos del trabajador por aprobar.
-- - p_evento_visto: el último evento del préstamo (0 si no tiene). Cubre lo que no mueve lo anterior,
--   como corregir una renovación sin abonos.
create function public.eliminar_prestamo(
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
      'eventos', v_eventos, 'cobros_trabajador', v_cobros, 'solicitud', v_solicitud),
    v_motivo,
    (select auth.uid())
  )
  returning id into v_copia;

  return v_copia;
end;
$$;

comment on function public.eliminar_prestamo(uuid, integer, bigint, bigint, bigint, text) is
  'Borra un crédito del todo y guarda su copia en prestamos_eliminados, en una transacción (T-33).';

revoke all on function public.eliminar_prestamo(uuid, integer, bigint, bigint, bigint, text) from public, anon;
grant execute on function public.eliminar_prestamo(uuid, integer, bigint, bigint, bigint, text) to authenticated;
