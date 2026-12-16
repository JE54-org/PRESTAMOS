-- Vuelta atrás de supabase/migrations/20261216120000_cambiar_dueno_cliente.sql (T-25).
-- Quita la función de cambiar el dueño, el préstamo nuevo con el dueño visto, los triggers de las
-- solicitudes, la política que deja ver los clientes de los préstamos y el registro de cambios.
-- Los clientes se quedan con el dueño que tengan (no se devuelven los cambios hechos). El registro de
-- cambios se borra: antes, en un entorno con datos reales, sacar un respaldo de
-- public.cambios_dueno_cliente. La aplicación de T-25 deja de funcionar sin esta migración (usa
-- cambiar_dueno_cliente y crear_prestamo_de_cliente). Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261216120000';

begin;

drop policy if exists "trabajador ve los clientes de sus préstamos" on public.clientes;

drop trigger if exists solicitudes_cliente_del_trabajador_al_aprobar on public.solicitudes_credito;
drop trigger if exists solicitudes_cliente_del_trabajador on public.solicitudes_credito;
drop function if exists public.solicitud_de_cliente_del_trabajador();

drop function if exists public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
);
drop function if exists public.cambiar_dueno_cliente(uuid, uuid, uuid);

drop trigger if exists clientes_registrar_cambio_dueno on public.clientes;
drop function if exists public.registrar_cambio_dueno_cliente();
drop table if exists public.cambios_dueno_cliente;

commit;
