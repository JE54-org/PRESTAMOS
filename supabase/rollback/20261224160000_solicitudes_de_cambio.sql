-- Vuelta atrás de supabase/migrations/20261224160000_solicitudes_de_cambio.sql (T-32).
-- Quita las solicitudes de cambio y devuelve la vista cuadre_cobros (T-14b) eliminar_prestamo (T-33) y
-- cambiar_dueno_cliente (T-25) a como estaban. Si hay solicitudes de cambio guardadas, falla sin cambiar nada: primero sacar un
-- respaldo de public.solicitudes_cambio y vaciarla a mano. Lo que ya se aprobó (renovaciones, datos,
-- abonos anulados) y lo que el trabajador canceló (créditos y pagos rechazados) queda como está.
-- Antes hay que devolver la app: la nueva lee esta tabla. Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261224160000';

begin;

lock table public.solicitudes_cambio in access exclusive mode;

do $$
declare
  v_solicitudes bigint;
begin
  select count(*) into v_solicitudes from public.solicitudes_cambio;
  if v_solicitudes > 0 then
    raise exception 'Hay % solicitudes de cambio en public.solicitudes_cambio: respáldalas y vacía la tabla antes de deshacer esta migración.', v_solicitudes;
  end if;
end;
$$;

-- Una vista no pierde columnas con "create or replace": se crea de nuevo con sus permisos.
drop view public.cuadre_cobros;
create view public.cuadre_cobros with (security_invoker = true) as
select trabajador_id, estado, count(*)::integer as cantidad, sum(valor)::bigint as valor
from public.cobros_trabajador
group by trabajador_id, estado;
revoke all on public.cuadre_cobros from anon, authenticated;
grant select on public.cuadre_cobros to authenticated;
comment on view public.cuadre_cobros is
  'Pagos registrados por cada trabajador, sumados por estado (cuadre de T-14b).';

drop function public.cancelar_solicitud_trabajador(text, uuid);
drop function public.rechazar_solicitud_cambio(uuid, text);
drop function public.aprobar_anulacion_pedida(uuid);
drop function public.aprobar_datos_cliente(uuid);
drop function public.aprobar_renovacion_pedida(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, date, bigint, bigint
);
drop function public.tomar_solicitud_cambio(uuid, public.tipo_solicitud_cambio);
drop table public.solicitudes_cambio;
drop function public.preparar_solicitud_cambio();
drop function public.validar_resolucion_cambio();
drop function public.datos_del_cliente(public.clientes);
drop type public.tipo_solicitud_cambio;

-- cambiar_dueno_cliente como en 20261216120000_cambiar_dueno_cliente.sql (T-25).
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

  -- El trigger clientes_registrar_cambio_dueno deja el registro.
  update public.clientes c set trabajador_id = p_trabajador_id where c.id = p_cliente_id;
end;
$$;

-- === Bloque aparte: eliminar_prestamo como en 20261224120000_eliminar_prestamo.sql (T-33) ===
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

commit;
