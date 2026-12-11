-- Pagos a trabajadores vistos por el propio trabajador (probador T-17; R-18, R-12).
-- Va aparte de pagos_trabajadores.test.sql porque necesita el usuario del trabajador de T-14
-- (perfiles.trabajador_id): un trabajador con sesión no ve ni registra pagos, ni siquiera los suyos.
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000171', 'pedro.pagos.t17@ejemplo.test');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000171', 'Pedro Pagos T17', '3001117171');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000171', 'Pedro Pagos T17', 'cobrador',
   '00000000-0000-4000-b000-000000000171');

-- Un pago del dueño a Pedro (registrado por fuera de la API).
insert into pagos_trabajadores (trabajador_id, valor, fecha, nota)
values ('00000000-0000-4000-b000-000000000171', 4000, '2026-12-01', 'PRUEBA T-17 pago a Pedro');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000171", "role": "authenticated"}';

select is(
  (select public.trabajador_de_la_sesion()),
  '00000000-0000-4000-b000-000000000171'::uuid,
  'R-12 (probador T-17): la sesión es la del trabajador Pedro'
);
select is((select count(*)::int from public.pagos_trabajadores), 0,
  'R-18 (probador T-17): el trabajador no ve los pagos, ni siquiera los suyos (RLS)');
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000171', 1000, '2026-12-01')$$,
  '42501', null, 'R-18 (probador T-17): el trabajador no se registra pagos a sí mismo'
);
reset role;

select is(
  (select count(*)::int from public.pagos_trabajadores
   where trabajador_id = '00000000-0000-4000-b000-000000000171'),
  1, 'R-18 (probador T-17): el pago del dueño sigue ahí y no se agregó otro'
);

select * from finish();
rollback;
