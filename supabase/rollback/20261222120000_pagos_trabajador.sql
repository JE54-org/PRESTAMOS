-- Vuelta atrás de supabase/migrations/20261222120000_pagos_trabajador.sql (T-14b).
-- ¡Borra los pagos que registraron los trabajadores (pendientes, aprobados y rechazados)! Los abonos
-- que salieron de pagos aprobados se quedan (son abonos normales; su evento conserva `cobro_id`).
-- Antes, en un entorno con datos reales, sacar un respaldo de public.cobros_trabajador. Después hay
-- que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261222120000';

begin;

drop function if exists public.aprobar_cobro_trabajador(uuid);
drop function if exists public.rechazar_cobro_trabajador(uuid, text);
drop view if exists public.cuadre_cobros;
drop table if exists public.cobros_trabajador;
drop function if exists public.preparar_cobro_trabajador();
drop function if exists public.validar_resolucion_cobro();
drop function if exists public.pesos_texto(bigint);
drop type if exists public.estado_cobro;

commit;
