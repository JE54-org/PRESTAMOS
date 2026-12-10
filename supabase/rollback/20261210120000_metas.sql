-- Vuelta atrás de supabase/migrations/20261210120000_metas.sql (T-16).
-- ¡Borra las metas registradas! Antes, en un entorno con datos reales, sacar un respaldo de
-- public.metas. Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261210120000';

begin;

drop table if exists public.metas;
drop function if exists public.preparar_meta();

commit;
