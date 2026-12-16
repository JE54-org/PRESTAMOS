-- T-08a: permisos explícitos sobre las tablas (migración 20261216140000_permisos_explicitos).
-- Simula una base sin los permisos automáticos de Supabase (como el proyecto de producción): los
-- quita dentro de la transacción, vuelve a correr los grants de la migración y comprueba que quedan.
begin;
select plan(12);

revoke all on public.clientes, public.perfiles, public.prestamos, public.cuotas, public.eventos,
  public.abonos from authenticated, service_role;

grant select, insert, update, delete on public.clientes to authenticated;
grant select, insert, update, delete on public.perfiles to authenticated;
grant select, insert, update, delete on public.prestamos to authenticated;
grant select, insert, update, delete on public.cuotas to authenticated;
grant select, insert, update, delete on public.eventos to authenticated;
grant select on public.abonos to authenticated;
grant all on all tables in schema public to service_role;

select table_privs_are('public', 'perfiles', 'authenticated',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'authenticated usa perfiles (RLS filtra)');
select table_privs_are('public', 'clientes', 'authenticated',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'authenticated usa clientes (RLS filtra)');
select table_privs_are('public', 'prestamos', 'authenticated',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'authenticated usa prestamos (RLS filtra)');
select table_privs_are('public', 'cuotas', 'authenticated',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'authenticated usa cuotas (RLS filtra)');
select table_privs_are('public', 'eventos', 'authenticated',
  array['SELECT', 'INSERT', 'UPDATE', 'DELETE'], 'authenticated usa eventos (RLS filtra)');
select table_privs_are('public', 'abonos', 'authenticated', array['SELECT'],
  'authenticated solo lee abonos (se escriben con registrar_abono)');
select ok(has_table_privilege('service_role', 'public.perfiles', 'INSERT'),
  'la clave secreta puede crear el perfil del administrador');
select ok(has_table_privilege('service_role', 'public.clientes', 'SELECT'),
  'la clave secreta lee clientes (ingreso del cliente)');
select table_privs_are('public', 'perfiles', 'anon', array[]::text[], 'anon no tiene nada en perfiles');
select table_privs_are('public', 'clientes', 'anon', array[]::text[], 'anon no tiene nada en clientes');
select table_privs_are('public', 'credenciales_clientes', 'authenticated', array[]::text[],
  'authenticated sigue sin acceso a las credenciales de los clientes');
select ok(has_sequence_privilege('authenticated', 'public.eventos_id_seq', 'USAGE'),
  'authenticated puede usar la secuencia de eventos');

select * from finish();
rollback;
