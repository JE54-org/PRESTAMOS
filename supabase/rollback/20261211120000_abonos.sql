-- Vuelta atrás de supabase/migrations/20261211120000_abonos.sql (T-07c).
-- Quita las funciones de registrar y anular abonos y le devuelve a la app los permisos directos
-- sobre public.abonos que tenía antes. No borra abonos ni eventos ya guardados. Después hay que
-- borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261211120000';

begin;

drop function if exists public.registrar_abono(uuid, bigint, date);
drop function if exists public.anular_abono(uuid, text);
grant insert, update, delete on public.abonos to authenticated;

commit;
