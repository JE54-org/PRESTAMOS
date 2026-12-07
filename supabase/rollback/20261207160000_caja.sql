-- Vuelta atrás de supabase/migrations/20261207160000_caja.sql (T-12).
-- ¡Borra los movimientos de caja registrados! Antes, en un entorno con datos reales, sacar un
-- respaldo de public.movimientos_caja. Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261207160000';

begin;

drop view if exists public.ciclos_caja;
drop table if exists public.movimientos_caja;
drop function if exists public.preparar_movimiento_caja();
drop type if exists public.tipo_movimiento_caja;

commit;
