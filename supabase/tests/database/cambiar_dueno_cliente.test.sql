-- Cambiar el dueño de un cliente (T-25; R-15, R-01, R-16, R-12). Decisión del responsable del
-- 2026-12-16: el administrador pasa el cliente a sí mismo o a otro trabajador activo; los préstamos
-- viejos siguen siendo del trabajador anterior y los nuevos salen a nombre del dueño nuevo.
-- Todo va en una transacción que se deshace; los datos son propios (ids ...25x).
-- Préstamo de las pruebas: 100.000 a 1 mes, mensual, cliente al 20 % → 120.000 en 1 cuota; con un
-- abono de 50.000 debe 70.000.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(55);

-- Datos: administrador; Ana y Beto activos con su usuario; Caro, que se desactiva ---------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000251', 'admin.t25@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000252', 'ana.t25@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000253', 'beto.t25@ejemplo.test');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000251', 'Ana T25', '3002510001'),
  ('00000000-0000-4000-b000-000000000252', 'Beto T25', '3002510002'),
  ('00000000-0000-4000-b000-000000000253', 'Caro T25', '3002510003');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000251', 'Administrador T25', 'admin', null),
  ('00000000-0000-4000-a000-000000000252', 'Ana T25', 'cobrador', '00000000-0000-4000-b000-000000000251'),
  ('00000000-0000-4000-a000-000000000253', 'Beto T25', 'cobrador', '00000000-0000-4000-b000-000000000252');

-- c251 de Caro (con préstamo), c252 de Ana (con una solicitud pendiente), c253 del dueño y c254 de
-- Ana (con préstamo).
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-8000-000000000251', '2502510001', 'Cliente de Caro', '3002520001', 'Calle 1', 'Centro', '00000000-0000-4000-b000-000000000253'),
  ('00000000-0000-4000-8000-000000000252', '2502510002', 'Cliente de Ana pendiente', '3002520002', 'Calle 2', 'Centro', '00000000-0000-4000-b000-000000000251'),
  ('00000000-0000-4000-8000-000000000253', '2502510003', 'Cliente del dueño T25', '3002520003', 'Calle 3', 'Centro', null),
  ('00000000-0000-4000-8000-000000000254', '2502510004', 'Cliente de Ana', '3002520004', 'Calle 4', 'Centro', '00000000-0000-4000-b000-000000000251');
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno) values
  ('00000000-0000-4000-d000-000000000251', '00000000-0000-4000-8000-000000000251', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', '00000000-0000-4000-b000-000000000253', 1000),
  ('00000000-0000-4000-d000-000000000254', '00000000-0000-4000-8000-000000000254', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', '00000000-0000-4000-b000-000000000251', 1000);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select id, 1, 1, '2026-12-01', 120000 from prestamos
where id in ('00000000-0000-4000-d000-000000000251', '00000000-0000-4000-d000-000000000254');
insert into abonos (prestamo_id, ciclo, valor, fecha)
select id, 1, 50000, '2026-11-15' from prestamos
where id in ('00000000-0000-4000-d000-000000000251', '00000000-0000-4000-d000-000000000254');
insert into solicitudes_credito (id, trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
values ('00000000-0000-4000-e000-000000000252', '00000000-0000-4000-b000-000000000251',
  '00000000-0000-4000-8000-000000000252', 100000, 1, 'mensual', 2000);
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000253';

select has_function('public', 'cambiar_dueno_cliente', array['uuid', 'uuid', 'uuid'],
  'T-25: existe la función para cambiar el dueño de un cliente');
select has_table('public', 'cambios_dueno_cliente', 'T-25: existe el registro de cambios de dueño');

-- Quién puede -------------------------------------------------------------------------------------
set local role anon;
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000253', '00000000-0000-4000-b000-000000000251', null)$$,
  '42501', null, 'R-12: sin sesión no se cambia el dueño'
);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000252", "role": "authenticated"}';
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000253', '00000000-0000-4000-b000-000000000251', null)$$,
  '42501', null, 'R-12: un trabajador no cambia el dueño de un cliente'
);
select throws_ok(
  $$select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000252', '00000000-0000-4000-b000-000000000251',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]', 1000)$$,
  '42501', null, 'R-12: un trabajador no crea préstamos con crear_prestamo_de_cliente'
);
reset role;

-- Lo que rechaza (administrador) ------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000251", "role": "authenticated"}';
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-0000000002ff', null, null)$$,
  'PR001', 'El cliente no existe.', 'R-01: un cliente que no existe'
);
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000251', null, '00000000-0000-4000-b000-000000000251')$$,
  'PR001', 'El dueño de este cliente cambió mientras lo revisabas. Recarga la ficha.',
  'R-15: si el dueño no es el que vio la pantalla, no pisa el cambio de otro'
);
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000253', null, null)$$,
  'PR001', 'El cliente ya es de ese dueño: elige otro.', 'R-15: el dueño nuevo es distinto del actual'
);
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000253', '00000000-0000-4000-b000-000000000253', null)$$,
  'PR001', 'Ese trabajador no existe o ya no está activo: elige otro.',
  'R-15: el cliente no pasa a un trabajador inactivo'
);
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000253', '00000000-0000-4000-b000-0000000002ff', null)$$,
  'PR001', 'Ese trabajador no existe o ya no está activo: elige otro.',
  'R-15: el cliente no pasa a un trabajador que no existe'
);
select throws_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000252', null, '00000000-0000-4000-b000-000000000251')$$,
  'PR001',
  'Este cliente tiene una solicitud de crédito pendiente de Ana T25: apruébala o recházala antes de cambiar el dueño.',
  'R-16: con una solicitud pendiente no se cambia el dueño'
);
reset role;
select is(
  (select count(*)::int from cambios_dueno_cliente
   where cliente_id in ('00000000-0000-4000-8000-000000000251', '00000000-0000-4000-8000-000000000252',
     '00000000-0000-4000-8000-000000000253', '00000000-0000-4000-8000-000000000254')),
  0, 'T-25: los intentos rechazados no dejan registro'
);
select is(
  (select trabajador_id::text from clientes where id = '00000000-0000-4000-8000-000000000252'),
  '00000000-0000-4000-b000-000000000251', 'R-16: el cliente con solicitud pendiente sigue siendo de Ana'
);

-- El cliente de Caro (inactiva) pasa a Beto --------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000251", "role": "authenticated"}';
select lives_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000251', '00000000-0000-4000-b000-000000000252', '00000000-0000-4000-b000-000000000253')$$,
  'R-15: el administrador pasa el cliente de un trabajador inactivo a otro activo'
);
select is(
  (select trabajador_id::text from clientes where id = '00000000-0000-4000-8000-000000000251'),
  '00000000-0000-4000-b000-000000000252', 'R-15: el cliente queda de Beto'
);
select is(
  (select row(p.trabajador_id, p.capital, p.total, p.tasa_dueno, p.estado, p.ciclo)::text
   from prestamos p where p.id = '00000000-0000-4000-d000-000000000251'),
  row('00000000-0000-4000-b000-000000000253'::uuid, 100000::bigint, 120000::bigint, 1000, 'activo'::estado_prestamo, 1)::text,
  'R-15: el préstamo viejo sigue siendo de Caro, sin cambios'
);
select is(
  (select row((select count(*) from cuotas where prestamo_id = '00000000-0000-4000-d000-000000000251'),
              (select sum(valor) from abonos where prestamo_id = '00000000-0000-4000-d000-000000000251'))::text),
  row(1::bigint, 50000::numeric)::text, 'R-04: sus cuotas y abonos no cambian'
);
select is(
  (select row(c.trabajador_antes, c.trabajador_despues, c.cambiado_por)::text
   from cambios_dueno_cliente c where c.cliente_id = '00000000-0000-4000-8000-000000000251'),
  row('00000000-0000-4000-b000-000000000253'::uuid, '00000000-0000-4000-b000-000000000252'::uuid,
      '00000000-0000-4000-a000-000000000251'::uuid)::text,
  'T-25: queda registrado de quién a quién y quién lo hizo'
);
select ok(
  (select creado_en is not null from cambios_dueno_cliente where cliente_id = '00000000-0000-4000-8000-000000000251'),
  'T-25: y cuándo'
);
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-d000-000000000251', 100000, 1, 'mensual', 2000, 1000, 70000, 204000)$$,
  'PR001', 'El trabajador de este préstamo no está activo: no se le renuevan préstamos.',
  'R-06: el préstamo viejo de Caro (inactiva) sigue sin renovarse (T-04 no cambia)'
);

-- Préstamo nuevo después del cambio: a nombre de Beto, con el dueño visto ----------------------
select throws_ok(
  $$select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000251', '00000000-0000-4000-b000-000000000253',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]', 1000)$$,
  'PR001',
  'El dueño de este cliente cambió mientras revisabas el préstamo. Vuelve a la ficha y revísalo otra vez.',
  'R-15: el préstamo revisado con el dueño anterior no se guarda'
);
select throws_ok(
  $$select crear_prestamo_de_cliente('00000000-0000-4000-8000-0000000002ff', null,
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]', null)$$,
  'PR001', 'El cliente no existe.', 'R-01: préstamo para un cliente que no existe'
);
create temporary table nuevo_beto on commit drop as
select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000251', '00000000-0000-4000-b000-000000000252',
  100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":120000}]', 1000) as id;
select is(
  (select row(p.trabajador_id, p.tasa_dueno, p.interes_dueno)::text from prestamos p join nuevo_beto n on n.id = p.id),
  row('00000000-0000-4000-b000-000000000252'::uuid, 1000, 10000::bigint)::text,
  'R-15: el préstamo nuevo sale a nombre del dueño nuevo (Beto)'
);
create temporary table nuevo_dueno on commit drop as
select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000253', null,
  100000, 1, 'mensual', 1000, 10000, 110000, 1, 110000, 110000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":110000}]', null) as id;
select is(
  (select p.trabajador_id from prestamos p join nuevo_dueno n on n.id = p.id), null,
  'R-15: el préstamo nuevo de un cliente del dueño es del dueño'
);

-- El cliente de Ana pasa al dueño; el préstamo viejo sigue siendo de Ana -------------------------
select lives_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000254', null, '00000000-0000-4000-b000-000000000251')$$,
  'R-15: el administrador pasa a sí mismo el cliente de un trabajador activo'
);
select is(
  (select trabajador_id::text from prestamos where id = '00000000-0000-4000-d000-000000000254'),
  '00000000-0000-4000-b000-000000000251', 'R-15: el préstamo viejo sigue siendo de Ana'
);
select is(
  (select count(*)::int from cambios_dueno_cliente), 2,
  'T-25: el administrador ve el registro de cambios'
);
reset role;

-- Lo que ve cada trabajador -----------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000253", "role": "authenticated"}';
select results_eq(
  $$select id::text from clientes order by cedula$$,
  $$values ('00000000-0000-4000-8000-000000000251')$$,
  'R-16: Beto ve al cliente que ahora es suyo'
);
select results_eq(
  $$select id::text from prestamos where cliente_id = '00000000-0000-4000-8000-000000000251'$$,
  $$select id::text from nuevo_beto$$,
  'R-16: Beto ve solo el préstamo nuevo, no el viejo de Caro'
);
select is(
  (select count(*)::int from cambios_dueno_cliente), 0,
  'R-12: un trabajador no ve el registro de cambios'
);
select throws_ok(
  $$insert into cambios_dueno_cliente (cliente_id, trabajador_antes, trabajador_despues)
    values ('00000000-0000-4000-8000-000000000251', null, '00000000-0000-4000-b000-000000000252')$$,
  '42501', null, 'R-12: nadie escribe el registro a mano'
);
select lives_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000252', '00000000-0000-4000-8000-000000000251', 100000, 1, 'mensual', 2000)$$,
  'R-16: Beto pide créditos para su cliente nuevo'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000252", "role": "authenticated"}';
select results_eq(
  $$select id::text, trabajador_id::text from clientes order by cedula$$,
  $$values ('00000000-0000-4000-8000-000000000252', '00000000-0000-4000-b000-000000000251'),
           ('00000000-0000-4000-8000-000000000254', null)$$,
  'R-16: Ana sigue viendo al cliente de su préstamo viejo (ya del dueño) y al suyo'
);
select results_eq(
  $$select p.id::text, c.nombre from prestamos p join clientes c on c.id = p.cliente_id order by p.id$$,
  $$values ('00000000-0000-4000-d000-000000000254', 'Cliente de Ana')$$,
  'R-16: su préstamo viejo sigue en su cartera, con el nombre del cliente'
);
select is(
  (select row((select count(*) from cuotas), (select sum(valor) from abonos))::text),
  row(1::bigint, 50000::numeric)::text,
  'R-18: ve las cuotas y los abonos de su préstamo viejo (cobra su parte, T-23)'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000251', '00000000-0000-4000-8000-000000000254', 100000, 1, 'mensual', 2000)$$,
  '42501', null, 'R-16: Ana ya no pide créditos para el cliente que pasó al dueño'
);
-- RLS no le deja editar: el update no toca ninguna fila.
update clientes set nombre = 'Cambiado' where id = '00000000-0000-4000-8000-000000000254';
reset role;
select is(
  (select nombre from clientes where id = '00000000-0000-4000-8000-000000000254'), 'Cliente de Ana',
  'R-12: el cliente no cambió'
);

-- Renovar el préstamo viejo de Ana (activa): sigue siendo de Ana (T-04 no cambia) ----------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000251", "role": "authenticated"}';
select lives_ok(
  $$select renovar_prestamo('00000000-0000-4000-d000-000000000254', 100000, 1, 'mensual', 2000, 1000, 70000, 204000)$$,
  'R-06: el préstamo viejo de Ana se puede renovar'
);
select is(
  (select row(trabajador_id, ciclo)::text from prestamos where id = '00000000-0000-4000-d000-000000000254'),
  row('00000000-0000-4000-b000-000000000251'::uuid, 2)::text,
  'R-15: al renovarlo sigue siendo de Ana'
);

-- El trigger de solicitudes vuelve a leer el dueño (también para quien no pasa por la política del
-- trabajador): no queda una solicitud a nombre de quien ya no es el dueño.
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000251', '00000000-0000-4000-8000-000000000251', 100000, 1, 'mensual', 2000)$$,
  '42501', null, 'R-16: no se guarda una solicitud para un cliente que no es de ese trabajador'
);

-- Un cambio hecho por otro camino también queda registrado; resolver la solicitud desbloquea -----
select lives_ok(
  $$select rechazar_solicitud('00000000-0000-4000-e000-000000000252', 'Prueba T25')$$,
  'R-16: el administrador rechaza la solicitud pendiente'
);
select lives_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000252', '00000000-0000-4000-b000-000000000252', '00000000-0000-4000-b000-000000000251')$$,
  'R-15: sin solicitudes pendientes, el cliente cambia de dueño'
);
update clientes set trabajador_id = null where id = '00000000-0000-4000-8000-000000000252';
select is(
  (select count(*)::int from cambios_dueno_cliente where cliente_id = '00000000-0000-4000-8000-000000000252'),
  2, 'T-25: un cambio de dueño hecho con un update directo también queda registrado'
);
reset role;

-- Al aprobar se revisa otra vez el dueño: la solicitud pendiente de Beto para c251 (de arriba) no se
-- aprueba si el cliente pasó al dueño por un update directo, y no queda préstamo a medias.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000251", "role": "authenticated"}';
update clientes set trabajador_id = null where id = '00000000-0000-4000-8000-000000000251';
select throws_ok(
  format($f$select aprobar_solicitud(%L, 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000,
    %L, %L::jsonb, 1000)$f$,
    s.id, h.hoy, jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (h.hoy + interval '1 month')::date, 'valor', 120000))),
  'PR001', 'Este cliente ya no es de ese trabajador (le cambiaron el dueño): rechaza la solicitud.',
  'R-16: no se aprueba una solicitud de un trabajador que ya no es el dueño del cliente'
)
from solicitudes_credito s, (select (now() at time zone 'America/Bogota')::date as hoy) h
where s.cliente_id = '00000000-0000-4000-8000-000000000251' and s.estado = 'pendiente';
select is(
  (select count(*)::int from prestamos where cliente_id = '00000000-0000-4000-8000-000000000251'),
  2, 'R-16: la aprobación rechazada no dejó préstamo (siguen el viejo de Caro y el de Beto)'
);
reset role;

-- Pruebas agregadas por el probador (T-25) ---------------------------------------------------------
-- c255 de Ana pasa a Beto sin préstamos; c256 se queda con Caro (se reactiva solo para crearlo).
update trabajadores set activo = true where id = '00000000-0000-4000-b000-000000000253';
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-8000-000000000255', '2502510005', 'Cliente que pasa a Beto', '3002520005', 'Calle 5', 'Centro', '00000000-0000-4000-b000-000000000251'),
  ('00000000-0000-4000-8000-000000000256', '2502510006', 'Cliente de Caro sin cambio', '3002520006', 'Calle 6', 'Centro', '00000000-0000-4000-b000-000000000253');
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000253';

-- El registro solo cuenta cambios de dueño de verdad.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000251", "role": "authenticated"}';
update clientes set nombre = 'Cliente del dueño T25 editado' where id = '00000000-0000-4000-8000-000000000253';
update clientes set trabajador_id = '00000000-0000-4000-b000-000000000251' where id = '00000000-0000-4000-8000-000000000255';
reset role;
select is(
  (select count(*)::int from cambios_dueno_cliente
   where cliente_id in ('00000000-0000-4000-8000-000000000253', '00000000-0000-4000-8000-000000000255')),
  0, 'T-25: editar otros datos o poner el mismo dueño no deja registro'
);
select throws_ok(
  $$insert into cambios_dueno_cliente (cliente_id, trabajador_antes, trabajador_despues)
    values ('00000000-0000-4000-8000-000000000253', null, null)$$,
  '23514', null, 'T-25: el registro no admite un cambio al mismo dueño'
);

-- Un cambio sin sesión (por ejemplo, desde la consola de la base) queda registrado sin autor.
set local request.jwt.claims = '';
update clientes set trabajador_id = null where id = '00000000-0000-4000-8000-000000000253';
select is(
  (select row(trabajador_antes, trabajador_despues, cambiado_por)::text
   from cambios_dueno_cliente where cliente_id = '00000000-0000-4000-8000-000000000253'),
  null::text, 'T-25: c253 ya era del dueño: poner otra vez vacío no deja registro'
);
update clientes set trabajador_id = '00000000-0000-4000-b000-000000000252' where id = '00000000-0000-4000-8000-000000000253';
select is(
  (select row(trabajador_antes, trabajador_despues, cambiado_por)::text
   from cambios_dueno_cliente where cliente_id = '00000000-0000-4000-8000-000000000253'),
  row(null::uuid, '00000000-0000-4000-b000-000000000252'::uuid, null::uuid)::text,
  'T-25: un cambio sin sesión queda registrado (del dueño a Beto), sin quién lo hizo'
);

-- Préstamo nuevo para el cliente de una trabajadora inactiva: crear_prestamo lo sigue bloqueando.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000251", "role": "authenticated"}';
select throws_ok(
  $$select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000256', '00000000-0000-4000-b000-000000000253',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]', 1000)$$,
  '23503', null, 'R-15: el cliente de un trabajador inactivo no recibe préstamos hasta cambiarle el dueño'
);

-- c255 pasa de Ana a Beto: Ana ya no le pide créditos; la solicitud de Beto se aprueba a su nombre.
select lives_ok(
  $$select cambiar_dueno_cliente('00000000-0000-4000-8000-000000000255', '00000000-0000-4000-b000-000000000252', '00000000-0000-4000-b000-000000000251')$$,
  'R-15: el cliente de Ana pasa a Beto'
);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000252", "role": "authenticated"}';
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000251', '00000000-0000-4000-8000-000000000255', 100000, 1, 'mensual', 2000)$$,
  '42501', null, 'R-16: Ana, la dueña anterior, ya no pide créditos para c255'
);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000253", "role": "authenticated"}';
select lives_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000252', '00000000-0000-4000-8000-000000000255', 100000, 1, 'mensual', 2000)$$,
  'R-16: Beto, el dueño nuevo, pide un crédito para c255'
);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000251", "role": "authenticated"}';
select lives_ok(
  format($f$select aprobar_solicitud(%L, 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000,
    %L, %L::jsonb, 1000)$f$,
    s.id, h.hoy, jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (h.hoy + interval '1 month')::date, 'valor', 120000))),
  'R-16: el administrador aprueba la solicitud del dueño actual'
)
from solicitudes_credito s, (select (now() at time zone 'America/Bogota')::date as hoy) h
where s.cliente_id = '00000000-0000-4000-8000-000000000255' and s.estado = 'pendiente';
select results_eq(
  $$select trabajador_id::text from prestamos where cliente_id = '00000000-0000-4000-8000-000000000255'$$,
  $$values ('00000000-0000-4000-b000-000000000252')$$,
  'R-15: el préstamo aprobado tras el cambio queda a nombre del dueño actual (Beto)'
);
reset role;

select * from finish();
rollback;
