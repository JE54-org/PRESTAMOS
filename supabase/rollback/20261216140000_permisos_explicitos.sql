-- Vuelta atrás de 20261216140000_permisos_explicitos.sql: a propósito no revoca nada.
--
-- Esa migración solo da por escrito los permisos que la base local ya tenía por defecto. Revocarlos
-- dejaría a la app sin acceso (en local y en producción), así que deshacerla no devuelve un estado sano.
-- Para quitarla del historial sin tocar los permisos, borrar su fila:
--   delete from supabase_migrations.schema_migrations where version = '20261216140000';
select 1;
