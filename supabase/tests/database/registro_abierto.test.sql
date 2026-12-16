-- Pruebas de la base (T-08a): si en producción alguien logra registrarse (registro público de
-- Supabase Auth abierto por error), queda como usuario `authenticated` sin perfil. Ese usuario no
-- debe ver ni cambiar nada (R-12, R-13). La defensa principal es desactivar el registro en el
-- panel (Docs/despliegue.md); esta prueba comprueba la segunda barrera: RLS y las funciones.
-- Corre con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

-- Recorre todas las tablas y vistas de `public` y cuenta lo que ve quien la llama. Si no tiene
-- permiso sobre una (42501), cuenta 0. Se crea en esta transacción y se deshace al final.
create function public.prueba_visibles()
returns table (relacion text, filas bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select c.relname from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
      and c.relname not like 'prueba\_%'
  loop
    relacion := r.relname;
    begin
      execute format('select count(*) from public.%I', r.relname) into filas;
    exception when insufficient_privilege then
      filas := 0;
    end;
    return next;
  end loop;
end;
$$;
grant execute on function public.prueba_visibles() to authenticated;

-- Intenta cambiar el barrio de todos los clientes y dice cuántas filas tocó (0 si no tiene permiso).
create function public.prueba_cambiar_clientes()
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n bigint;
begin
  update public.clientes set barrio = 'INTRUSO T-08a';
  get diagnostics n = row_count;
  return n;
exception when insufficient_privilege then
  return 0;
end;
$$;
grant execute on function public.prueba_cambiar_clientes() to authenticated;

-- Tablas de `public` sin RLS: ninguna (sin RLS, un permiso de tabla bastaría para leerla).
select is_empty(
  $$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity$$,
  'R-12: todas las tablas de public tienen RLS activo'
);

-- La base tiene datos (los del seed), así que "no ve nada" significa algo.
select ok((select sum(filas) from public.prueba_visibles()) > 0,
  'R-12: como dueño de la base sí hay filas que ver');

-- Usuario recién registrado: existe en auth.users pero no tiene perfil.
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-0000000008a1', 'registrado.solo@ejemplo.test');
select set_config('prueba.prestamo', (select id::text from public.prestamos limit 1), true);
select set_config('prueba.cliente', (select id::text from public.clientes limit 1), true);
select set_config('prueba.abono', (select id::text from public.abonos limit 1), true);

set local role authenticated;
set local request.jwt.claims =
  '{"sub": "00000000-0000-4000-a000-0000000008a1", "role": "authenticated"}';

select is_empty(
  $$select relacion || ': ' || filas from public.prueba_visibles() where filas > 0$$,
  'R-12: un usuario registrado sin perfil no ve ninguna fila de ninguna tabla ni vista'
);

-- No puede darse a sí mismo el perfil de administrador.
select throws_ok(
  $$insert into public.perfiles (id, nombre, rol)
    values ('00000000-0000-4000-a000-0000000008a1', 'Intruso', 'admin')$$,
  '42501', null, 'R-12: un usuario sin perfil no puede crearse un perfil de administrador'
);

-- Cambiar o borrar: sin filas visibles no toca nada (o no tiene permiso).
select is(public.prueba_cambiar_clientes(), 0::bigint,
  'R-12: un usuario sin perfil no cambia clientes');

-- Funciones que se saltan RLS (security definer): exigen administrador o no devuelven nada.
select is(public.es_admin(), false, 'R-12: un usuario sin perfil no es administrador');
select is(public.cuentas_del_trabajador(), null,
  'R-16: un usuario sin perfil no tiene cuentas de trabajador');
select throws_ok(
  format($$select public.registrar_abono(%L, 1000, current_date)$$,
    current_setting('prueba.prestamo')),
  '42501', null, 'R-12: un usuario sin perfil no registra abonos');
select throws_ok(
  format($$select public.anular_abono(%L, 'intruso')$$, current_setting('prueba.abono')),
  '42501', null, 'R-12: un usuario sin perfil no anula abonos');
select throws_ok(
  format($$select public.anular_renovacion(%L, 'intruso')$$, current_setting('prueba.prestamo')),
  '42501', null, 'R-12: un usuario sin perfil no deshace renovaciones');
select throws_ok(
  format($$select public.cambiar_dueno_cliente(%L, null, null)$$, current_setting('prueba.cliente')),
  '42501', null, 'R-12: un usuario sin perfil no cambia el dueño de un cliente');
reset role;

select is((select count(*)::int from public.clientes where barrio = 'INTRUSO T-08a'), 0,
  'R-12: después del intento, ningún cliente quedó cambiado');

select * from finish();
rollback;
