-- Vuelta atrás de supabase/migrations/20261210220000_modulo_trabajador.sql (T-14a).
-- ¡Borra las solicitudes de crédito y los usuarios de los trabajadores pierden su enlace! Antes, en
-- un entorno con datos reales, sacar un respaldo de public.solicitudes_credito y de
-- perfiles (id, trabajador_id). Los perfiles con rol cobrador se borran (su usuario de Auth queda,
-- sin perfil, y no puede entrar). Los préstamos y clientes creados al aprobar se quedan.
-- Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261210220000';

begin;

drop function if exists public.rechazar_solicitud(uuid, text);
drop function if exists public.aprobar_solicitud(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
);
drop table if exists public.solicitudes_credito;
drop function if exists public.validar_resolucion_solicitud();
drop type if exists public.estado_solicitud;

drop policy if exists "trabajador ve sus clientes" on public.clientes;
drop policy if exists "trabajador ve los abonos de sus préstamos" on public.abonos;
drop policy if exists "trabajador ve las cuotas de sus préstamos" on public.cuotas;
drop policy if exists "trabajador ve sus préstamos" on public.prestamos;
drop policy if exists "trabajador ve su ficha" on public.trabajadores;
drop function if exists public.trabajador_de_la_sesion();

delete from public.perfiles where rol = 'cobrador';
alter table public.perfiles
  drop constraint if exists perfiles_cobrador_con_trabajador,
  drop column if exists trabajador_id;

commit;
