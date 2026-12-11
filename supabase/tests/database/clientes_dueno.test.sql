-- Pruebas de clientes por dueño (T-18; R-01, R-15).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Los préstamos son mensuales a propósito: la regla de fechas de la quincenal cambia en T-14.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000181', 'admin.duenos@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000182', 'sin.rol.duenos@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000181', 'Administrador de prueba', 'admin');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000181', 'Marta Cobradora T18', '3001810001'),
  ('00000000-0000-4000-b000-000000000182', 'Raúl Inactivo T18', '3001810002');
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000182';

-- Esquema -----------------------------------------------------------------------------------------
select has_column('public', 'clientes', 'trabajador_id', 'T-18: el cliente guarda su trabajador');
select col_is_null('public', 'clientes', 'trabajador_id',
  'T-18: sin trabajador el cliente es del dueño');
select fk_ok('public', 'clientes', 'trabajador_id', 'public', 'trabajadores', 'id',
  'T-18: el trabajador del cliente existe');

-- Administrador ------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000181", "role": "authenticated"}';

select lives_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id) values
    ('18180001', 'Cliente de Marta', '3001818001', 'Calle 18', 'Centro',
     '00000000-0000-4000-b000-000000000181')$$,
  'T-18: el administrador registra un cliente de un trabajador activo'
);
select lives_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio) values
    ('18180002', 'Cliente propio', '3001818002', 'Calle 18', 'Centro')$$,
  'T-18: sin trabajador el cliente queda del dueño'
);
select is(
  (select array_agg(trabajador_id::text order by cedula) from clientes
   where cedula in ('18180001', '18180002')),
  array['00000000-0000-4000-b000-000000000181', null],
  'T-18: cada cliente quedó con su dueño'
);
select throws_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id) values
    ('18180003', 'Cliente de Raúl', '3001818003', 'Calle 18', 'Centro',
     '00000000-0000-4000-b000-000000000182')$$,
  '23503', null, 'T-18: un cliente nuevo no se asigna a un trabajador inactivo'
);
select throws_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id) values
    ('18180004', 'Cliente de nadie', '3001818004', 'Calle 18', 'Centro',
     '00000000-0000-4000-b000-0000000001ff')$$,
  '23503', null, 'T-18: ni a un trabajador que no existe'
);

-- Alta con préstamo: el cliente queda del dueño del préstamo.
select * from crear_cliente_con_prestamo('18180005', 'Cliente con préstamo de Marta', '3001818005',
  'Calle 18', 'Centro',
  100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
  '00000000-0000-4000-b000-000000000181', 1000);
select * from crear_cliente_con_prestamo('18180006', 'Cliente con préstamo propio', '3001818006',
  'Calle 18', 'Centro',
  100000, 1, 'mensual', 1000, 10000, 110000, 1, 110000, 110000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":110000}]');
select is(
  (select array_agg(row(c.trabajador_id, p.trabajador_id)::text order by c.cedula)
   from clientes c join prestamos p on p.cliente_id = c.id
   where c.cedula in ('18180005', '18180006')),
  array[
    row('00000000-0000-4000-b000-000000000181'::uuid, '00000000-0000-4000-b000-000000000181'::uuid)::text,
    row(null::uuid, null::uuid)::text
  ],
  'T-18: el alta con préstamo deja al cliente del mismo dueño que su préstamo'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('18180007', 'Otro', '3001818007', 'Calle 18', 'Centro',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000182', 1000)$$,
  '23503', null, 'T-18: el alta con préstamo de un trabajador inactivo falla completa'
);

-- Si el trabajador se desactiva después, sus clientes siguen siendo suyos y se pueden editar.
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000181';
select lives_ok(
  $$update clientes set barrio = 'Chipre' where cedula = '18180001'$$,
  'T-18: un cliente de un trabajador desactivado se sigue editando'
);
reset role;
select is((select count(*)::int from clientes where cedula in ('18180003', '18180004', '18180007')), 0,
  'T-18: las altas rechazadas no dejaron clientes');
select is(
  (select trabajador_id::text from clientes where cedula = '18180001'),
  '00000000-0000-4000-b000-000000000181',
  'T-18: el cliente sigue siendo del trabajador desactivado'
);

-- Probador T-18 ------------------------------------------------------------------------------------
select has_index('public', 'clientes', 'clientes_trabajador', array['trabajador_id'],
  'T-18: índice para separar los clientes por trabajador');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000181", "role": "authenticated"}';
select throws_ok(
  $$update clientes set trabajador_id = '00000000-0000-4000-b000-0000000001ff'
    where cedula = '18180002'$$,
  '23503', null, 'T-18: al editar, un cliente no pasa a un trabajador que no existe'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('18180008', 'Otro más', '3001818008', 'Calle 18',
    'Centro', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-0000000001ff', 1000)$$,
  '23503', null, 'T-18: el alta con préstamo de un trabajador que no existe falla completa'
);
reset role;
select is((select count(*)::int from clientes where cedula = '18180008'), 0,
  'T-18: el alta con préstamo rechazada no dejó al cliente');
-- Un trabajador con clientes (aunque no tengan préstamos) no se borra: los clientes no quedan
-- huérfanos ni pasan al dueño en silencio.
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000183', 'Sara Sin Préstamos T18', '3001810003');
insert into clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('18180009', 'Cliente de Sara', '3001818009', 'Calle 18', 'Centro',
   '00000000-0000-4000-b000-000000000183');
select throws_ok(
  $$delete from trabajadores where id = '00000000-0000-4000-b000-000000000183'$$,
  '23503', null, 'T-18: un trabajador con clientes sin préstamos no se borra'
);

-- Sin rol de administrador no se ve ningún cliente (la regla de lo que ve cada trabajador es T-14).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000182", "role": "authenticated"}';
select is((select count(*)::int from clientes where cedula like '1818%'), 0,
  'R-12: un usuario sin rol de administrador no ve clientes de nadie');
reset role;

select * from finish();
rollback;
