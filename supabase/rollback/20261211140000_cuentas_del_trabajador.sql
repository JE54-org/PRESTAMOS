-- Vuelta atrás de supabase/migrations/20261211140000_cuentas_del_trabajador.sql (T-22).
-- Quita la función de lectura de las cuentas del trabajador. No toca datos. Después hay que borrar
-- la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261211140000';

begin;

drop function if exists public.cuentas_del_trabajador();

commit;
