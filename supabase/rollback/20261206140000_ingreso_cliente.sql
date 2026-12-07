-- Vuelta atrás de supabase/migrations/20261206140000_ingreso_cliente.sql (T-06).
-- Solo quita funciones; no borra datos. Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261206140000';

begin;

drop function if exists public.cuenta_cliente(uuid);
drop function if exists public.ingresar_cliente(text, text);

commit;
