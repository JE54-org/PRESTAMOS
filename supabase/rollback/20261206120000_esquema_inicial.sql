-- Vuelta atrás de supabase/migrations/20261206120000_esquema_inicial.sql (T-05).
-- BORRA todas las tablas de la cartera y sus datos. Solo para la base local o de pruebas:
-- contra producción, nunca sin respaldo probado y OK del responsable.
-- Después de correrlo hay que borrar también la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261206120000';

begin;

drop table if exists public.eventos;
drop table if exists public.abonos;
drop table if exists public.cuotas;
drop table if exists public.prestamos;
drop table if exists public.credenciales_clientes;
drop table if exists public.clientes;
drop table if exists public.perfiles;

drop function if exists public.es_admin();
drop function if exists public.validar_ciclo_prestamo();
drop function if exists public.validar_avance_ciclo();
drop function if exists public.sincronizar_pin_cliente();

drop type if exists public.tipo_evento;
drop type if exists public.estado_prestamo;
drop type if exists public.frecuencia_pago;
drop type if exists public.rol_usuario;

-- Devuelve los privilegios por defecto de Supabase que la migración había cerrado.
alter default privileges in schema public grant all on tables to anon;
alter default privileges in schema public grant all on sequences to anon;
alter default privileges in schema public grant truncate, trigger, references on tables to authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
alter default privileges for role postgres grant execute on functions to public;

commit;
