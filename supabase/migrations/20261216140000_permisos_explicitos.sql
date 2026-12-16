-- Permisos explícitos sobre las tablas (T-08a, despliegue del 2026-12-16).
--
-- Por qué: las tablas de la primera migración (clientes, perfiles, prestamos, cuotas, eventos, abonos)
-- contaban con los permisos automáticos que Supabase da en `public` a `authenticated` y `service_role`.
-- En la base local existen, pero en el proyecto de producción no se aplicaron: el administrador no se
-- pudo crear (42501 al guardar su perfil con la clave secreta) y la app no habría podido leer nada.
-- Esta migración deja por escrito los mismos permisos que tiene la base local (donde todo está probado),
-- para no depender de esa opción del panel. RLS sigue decidiendo qué filas ve y cambia cada quien.
--
-- No da nada a `anon`. Las tablas creadas después ya daban sus permisos a `authenticated` en su propia
-- migración (solo lectura o columnas puntuales) y no se tocan aquí, salvo para `service_role`.
-- Es idempotente: en la base local no cambia nada.

-- Tablas de la primera migración: los mismos permisos que en local.
grant select, insert, update, delete on public.clientes to authenticated;
grant select, insert, update, delete on public.perfiles to authenticated;
grant select, insert, update, delete on public.prestamos to authenticated;
grant select, insert, update, delete on public.cuotas to authenticated;
grant select, insert, update, delete on public.eventos to authenticated;
grant select on public.abonos to authenticated;

-- La clave secreta (service_role, se salta RLS) la usan solo el servidor y los scripts del administrador.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant usage on sequence public.eventos_id_seq to authenticated;
grant usage on sequence public.cambios_dueno_cliente_id_seq to authenticated;

-- Tablas futuras: service_role las recibe sola; authenticated, solo con un grant en su migración.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
