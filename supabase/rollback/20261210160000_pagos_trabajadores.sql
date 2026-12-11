-- Vuelta atrás de supabase/migrations/20261210160000_pagos_trabajadores.sql (T-17).
-- ¡Borra los pagos a trabajadores registrados! Antes, en un entorno con datos reales, sacar un
-- respaldo de public.pagos_trabajadores. Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261210160000';

begin;

drop table if exists public.pagos_trabajadores;
drop function if exists public.preparar_pago_trabajador();

commit;
