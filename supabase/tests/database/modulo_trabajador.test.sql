-- Pruebas del módulo del trabajador (T-14a; R-16, R-12): lo que ve cada trabajador, sus solicitudes
-- de crédito y la aprobación o el rechazo del administrador.
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Préstamo de las pruebas: 100.000 a 1 mes, mensual, cliente al 20 % y dueño al 10 % → 120.000 en
-- 1 cuota; 10.000 de interés para cada uno.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(44);

-- Datos: un administrador, dos trabajadores activos con su usuario y uno inactivo ----------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000141', 'admin.t14@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000142', 'pedro.t14@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000143', 'luisa.t14@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000144', 'inactivo.t14@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000145', 'sin.trabajador.t14@ejemplo.test');

insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000141', 'Pedro T14', '3001110001'),
  ('00000000-0000-4000-b000-000000000142', 'Luisa T14', '3001110002'),
  ('00000000-0000-4000-b000-000000000143', 'Inactivo T14', '3001110003');

insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000141', 'Administrador T14', 'admin', null),
  ('00000000-0000-4000-a000-000000000142', 'Pedro T14', 'cobrador', '00000000-0000-4000-b000-000000000141'),
  ('00000000-0000-4000-a000-000000000143', 'Luisa T14', 'cobrador', '00000000-0000-4000-b000-000000000142'),
  ('00000000-0000-4000-a000-000000000144', 'Inactivo T14', 'cobrador', '00000000-0000-4000-b000-000000000143');

select throws_ok(
  $$insert into perfiles (id, nombre, rol) values ('00000000-0000-4000-a000-000000000145', 'Sin trabajador', 'cobrador')$$,
  '23514', null, 'R-12: un usuario cobrador siempre está enlazado a un trabajador'
);
select throws_ok(
  $$insert into perfiles (id, nombre, rol, trabajador_id) values ('00000000-0000-4000-a000-000000000145', 'Doble', 'cobrador', '00000000-0000-4000-b000-000000000141')$$,
  '23505', null, 'R-16: un trabajador tiene un solo usuario'
);

-- Clientes: uno de Pedro, uno de Luisa y uno del dueño, cada uno con un préstamo.
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-c000-000000000141', '7100000001', 'Cliente de Pedro', '3002220001', 'Calle 1', 'Centro', '00000000-0000-4000-b000-000000000141'),
  ('00000000-0000-4000-c000-000000000142', '7100000002', 'Cliente de Luisa', '3002220002', 'Calle 2', 'Centro', '00000000-0000-4000-b000-000000000142'),
  ('00000000-0000-4000-c000-000000000143', '7100000003', 'Cliente del dueño', '3002220003', 'Calle 3', 'Centro', null);

insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno) values
  ('00000000-0000-4000-d000-000000000141', '00000000-0000-4000-c000-000000000141', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', '00000000-0000-4000-b000-000000000141', 1000),
  ('00000000-0000-4000-d000-000000000142', '00000000-0000-4000-c000-000000000142', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', '00000000-0000-4000-b000-000000000142', 1000),
  ('00000000-0000-4000-d000-000000000143', '00000000-0000-4000-c000-000000000143', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', null, null);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select id, 1, 1, '2026-12-01', 120000 from prestamos
where id in ('00000000-0000-4000-d000-000000000141', '00000000-0000-4000-d000-000000000142', '00000000-0000-4000-d000-000000000143');
insert into abonos (prestamo_id, ciclo, valor, fecha)
select id, 1, 50000, '2026-11-15' from prestamos
where id in ('00000000-0000-4000-d000-000000000141', '00000000-0000-4000-d000-000000000142', '00000000-0000-4000-d000-000000000143');

update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000143';

-- Lo que ve Pedro ---------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000142", "role": "authenticated"}';

select is(trabajador_de_la_sesion(), '00000000-0000-4000-b000-000000000141'::uuid,
  'R-16: la sesión de Pedro es la de su trabajador');
select is((select array_agg(nombre order by nombre) from clientes where nombre like 'Cliente %'),
  array['Cliente de Pedro'], 'R-16: el trabajador solo ve sus clientes');
select is((select array_agg(id) from prestamos where id::text like '00000000-0000-4000-d000-%'),
  array['00000000-0000-4000-d000-000000000141'::uuid], 'R-16: el trabajador solo ve sus préstamos');
select is((select count(*)::int from cuotas where prestamo_id::text like '00000000-0000-4000-d000-%'), 1,
  'R-16: el trabajador solo ve las cuotas de sus préstamos');
select is((select count(*)::int from abonos where prestamo_id::text like '00000000-0000-4000-d000-%'), 1,
  'R-16: el trabajador solo ve los abonos de sus préstamos');
select is((select array_agg(nombre) from trabajadores), array['Pedro T14'],
  'R-16: el trabajador solo ve su propia ficha');
select is((select count(*)::int from eventos), 0, 'R-16: el trabajador no ve el historial interno');
select is((select count(*)::int from movimientos_caja), 0, 'R-16: el trabajador no ve la caja del dueño');
select is((select count(*)::int from perfiles), 1, 'R-12: el trabajador solo ve su propio perfil');

select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-c000-000000000141',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000141', 1000)$$,
  '42501', null, 'R-16: el trabajador no crea préstamos (los pide)'
);
select throws_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id) values ('7199999999', 'Intruso', '3000000000', 'X', 'Y', '00000000-0000-4000-b000-000000000141')$$,
  '42501', null, 'R-16: el trabajador no crea clientes directamente'
);
select throws_ok(
  $$insert into abonos (prestamo_id, ciclo, valor, fecha) values ('00000000-0000-4000-d000-000000000141', 1, 1000, '2026-11-20')$$,
  '42501', null, 'R-16: el trabajador no registra abonos en T-14a'
);
update prestamos set tasa_dueno = 0 where id = '00000000-0000-4000-d000-000000000141';
update clientes set nombre = 'Cambiado' where id = '00000000-0000-4000-c000-000000000141';

-- Solicitudes de Pedro ------------------------------------------------------------------------------
select lives_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa, nota)
    values ('00000000-0000-4000-b000-000000000141',
      '00000000-0000-4000-c000-000000000141', 100000, 1, 'mensual', 2000, 'Renueva con más')$$,
  'R-16: el trabajador pide un crédito para un cliente suyo'
);
select lives_ok(
  $$insert into solicitudes_credito (trabajador_id, cedula, nombre, telefono, direccion, barrio, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000141',
      '7100000099', 'Cliente Nuevo T14', '3002229999', 'Calle 99', 'La Cumbre', 100000, 1, 'mensual', 2000)$$,
  'R-16: el trabajador pide un crédito para un cliente nuevo'
);
select ok(not has_column_privilege('authenticated', 'public.solicitudes_credito', 'id', 'insert'),
  'R-16: el id de la solicitud lo pone la base');
-- Ids fijos para el resto de las pruebas (postgres se salta RLS; las dos siguen pendientes).
reset role;
update solicitudes_credito set id = '00000000-0000-4000-e000-000000000141' where nota = 'Renueva con más';
update solicitudes_credito set id = '00000000-0000-4000-e000-000000000142' where cedula = '7100000099';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000142", "role": "authenticated"}';
select is((select row(estado, solicitado_por)::text from solicitudes_credito where id = '00000000-0000-4000-e000-000000000142'),
  row('pendiente'::estado_solicitud, '00000000-0000-4000-a000-000000000142'::uuid)::text,
  'R-16: la solicitud nace pendiente y a nombre de quien la pidió');
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000141', '00000000-0000-4000-c000-000000000142', 100000, 1, 'mensual', 2000)$$,
  '42501', null, 'R-16: el trabajador no pide créditos para clientes de otro'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000141', '00000000-0000-4000-c000-000000000143', 100000, 1, 'mensual', 2000)$$,
  '42501', null, 'R-16: el trabajador no pide créditos para clientes del dueño'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cedula, nombre, telefono, direccion, barrio, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000142', '7100000098', 'Ajeno', '3002229998', 'Calle', 'Barrio', 100000, 1, 'mensual', 2000)$$,
  '42501', null, 'R-16: el trabajador no pide a nombre de otro trabajador'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cedula, nombre, telefono, direccion, barrio, capital, meses, frecuencia, tasa, estado)
    values ('00000000-0000-4000-b000-000000000141', '7100000097', 'Atajo', '3002229997', 'Calle', 'Barrio', 100000, 1, 'mensual', 2000, 'aprobada')$$,
  '42501', null, 'R-16: el trabajador no puede ponerle el estado a su solicitud'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, cedula, nombre, telefono, direccion, barrio, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000141', '00000000-0000-4000-c000-000000000141', '7100000096', 'Mezcla', '3002229996', 'Calle', 'Barrio', 100000, 1, 'mensual', 2000)$$,
  '23514', null, 'R-16: la solicitud es para un cliente que existe o para uno nuevo, no las dos cosas'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000141', '00000000-0000-4000-c000-000000000141', 20000000, 1, 'mensual', 2000)$$,
  '23514', null, 'R-16: la solicitud respeta el monto máximo de un préstamo'
);
select throws_ok(
  $$select aprobar_solicitud('00000000-0000-4000-e000-000000000142',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]', 1000)$$,
  'P0002', null, 'R-16: el trabajador no aprueba sus propias solicitudes'
);
select throws_ok(
  $$select rechazar_solicitud('00000000-0000-4000-e000-000000000142', 'No')$$,
  'P0002', null, 'R-16: el trabajador no rechaza solicitudes'
);
update solicitudes_credito set estado = 'aprobada' where id = '00000000-0000-4000-e000-000000000141';

-- Luisa no ve lo de Pedro ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000143", "role": "authenticated"}';
select is((select count(*)::int from solicitudes_credito), 0,
  'R-16: un trabajador no ve las solicitudes de otro');
select is((select array_agg(nombre) from clientes where nombre like 'Cliente %'), array['Cliente de Luisa'],
  'R-16: Luisa solo ve sus clientes');

-- Trabajador inactivo: pierde el acceso ------------------------------------------------------------
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000144", "role": "authenticated"}';
select is(trabajador_de_la_sesion(), null, 'R-16: un trabajador inactivo no tiene sesión de trabajador');
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cedula, nombre, telefono, direccion, barrio, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000143', '7100000095', 'Inactivo', '3002229995', 'Calle', 'Barrio', 100000, 1, 'mensual', 2000)$$,
  '42501', null, 'R-16: un trabajador inactivo no pide créditos'
);
reset role;

select is((select row(p.tasa_dueno, c.nombre)::text from prestamos p join clientes c on c.id = p.cliente_id
  where p.id = '00000000-0000-4000-d000-000000000141'), row(1000, 'Cliente de Pedro')::text,
  'R-16: el trabajador no cambia sus préstamos ni sus clientes');
select is((select estado::text from solicitudes_credito where id = '00000000-0000-4000-e000-000000000141'), 'pendiente',
  'R-16: el trabajador no cambia el estado de su solicitud');

-- El administrador aprueba y rechaza ----------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000141", "role": "authenticated"}';
select is(trabajador_de_la_sesion(), null, 'R-12: el administrador no es un trabajador');

-- Hoy en Colombia, para que la transferencia no sea futura ni antes de la solicitud.
create temporary table hoy on commit drop as
  select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated;

select lives_ok(
  format($f$select aprobar_solicitud('00000000-0000-4000-e000-000000000142',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, %L,
    '[{"numero":1,"vence":"%s","valor":120000}]', 1000)$f$,
    (select d from hoy), (select (d + interval '1 month')::date from hoy)),
  'R-16: el administrador aprueba la solicitud con la fecha de la transferencia'
);
select is(
  (select row(s.estado, c.nombre, c.trabajador_id, p.trabajador_id, p.tasa_dueno, p.desembolso, s.resuelto_por)::text
   from solicitudes_credito s
   join prestamos p on p.id = s.prestamo_id
   join clientes c on c.id = p.cliente_id
   where s.id = '00000000-0000-4000-e000-000000000142'),
  row('aprobada'::estado_solicitud, 'Cliente Nuevo T14', '00000000-0000-4000-b000-000000000141'::uuid,
    '00000000-0000-4000-b000-000000000141'::uuid, 1000, (select d from hoy),
    '00000000-0000-4000-a000-000000000141'::uuid)::text,
  'R-16: al aprobar se crea el cliente del trabajador y su préstamo desde la fecha de la transferencia'
);
select is(
  (select e.datos ->> 'solicitud_id' from eventos e join solicitudes_credito s on s.prestamo_id = e.prestamo_id
   where s.id = '00000000-0000-4000-e000-000000000142' and e.tipo = 'creacion'),
  '00000000-0000-4000-e000-000000000142', 'R-16: el historial del préstamo dice de qué solicitud salió'
);
select throws_ok(
  format($f$select aprobar_solicitud('00000000-0000-4000-e000-000000000142',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, %L,
    '[{"numero":1,"vence":"%s","valor":120000}]', 1000)$f$,
    (select d from hoy), (select (d + interval '1 month')::date from hoy)),
  '55000', null, 'R-16: una solicitud aprobada no se aprueba dos veces'
);
select throws_ok(
  $$select rechazar_solicitud('00000000-0000-4000-e000-000000000142', 'Tarde')$$,
  '55000', null, 'R-16: una solicitud aprobada no se rechaza'
);

-- La transferencia no puede ser antes del día de la solicitud.
reset role;
update solicitudes_credito set creado_en = now() where id = '00000000-0000-4000-e000-000000000141';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000141", "role": "authenticated"}';
select throws_ok(
  format($f$select aprobar_solicitud('00000000-0000-4000-e000-000000000141',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, %L,
    '[{"numero":1,"vence":"%s","valor":120000}]', 1000)$f$,
    (select d - 1 from hoy), (select (d - 1 + interval '1 month')::date from hoy)),
  '23514', null, 'R-16: la transferencia no puede ser antes del día de la solicitud'
);

select throws_ok(
  $$select rechazar_solicitud('00000000-0000-4000-e000-000000000141', '   ')$$,
  '23514', null, 'R-16: rechazar exige un motivo'
);
select lives_ok(
  $$select rechazar_solicitud('00000000-0000-4000-e000-000000000141', '  Ya debe mucho  ')$$,
  'R-16: el administrador rechaza la solicitud con su motivo'
);
select is((select row(estado, motivo_rechazo)::text from solicitudes_credito where id = '00000000-0000-4000-e000-000000000141'),
  row('rechazada'::estado_solicitud, 'Ya debe mucho')::text, 'R-16: la solicitud queda rechazada con su motivo');

-- Cliente nuevo con una cédula que ya existe: no se aprueba y la solicitud sigue pendiente.
reset role;
insert into solicitudes_credito (id, trabajador_id, cedula, nombre, telefono, direccion, barrio, capital, meses, frecuencia, tasa)
values ('00000000-0000-4000-e000-000000000143', '00000000-0000-4000-b000-000000000142',
  '7100000003', 'Repetido', '3002229994', 'Calle', 'Barrio', 100000, 1, 'mensual', 2000);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000141", "role": "authenticated"}';
select throws_ok(
  format($f$select aprobar_solicitud('00000000-0000-4000-e000-000000000143',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, %L,
    '[{"numero":1,"vence":"%s","valor":120000}]', 1000)$f$,
    (select d from hoy), (select (d + interval '1 month')::date from hoy)),
  '23505', null, 'R-16: no se aprueba un cliente nuevo con una cédula que ya existe'
);
select is((select estado::text from solicitudes_credito where id = '00000000-0000-4000-e000-000000000143'), 'pendiente',
  'R-16: si la aprobación falla, la solicitud sigue pendiente');
reset role;

select * from finish();
rollback;
