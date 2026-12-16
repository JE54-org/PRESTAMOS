-- Préstamo nuevo para un cliente que ya existe (T-07d; R-02, R-03, R-15). La pantalla de la ficha
-- llama a `crear_prestamo` (T-07b) con el cliente y, si es de un trabajador, con ese trabajador
-- (leído de la base) y la tasa del dueño. Sin cambios de esquema: aquí se comprueba que la base ya
-- lo soporta. Todo va en una transacción que se deshace; los datos son propios (ids ...d0x).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-0000000000d1', 'admin.ficha@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-0000000000d1', 'Administrador de la ficha', 'admin');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-0000000000d1', 'Trabajador Ficha', '3001110001'),
  ('00000000-0000-4000-b000-0000000000d2', 'Trabajador Ficha Inactivo', '3001110002');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-8000-0000000000d1', '77700001', 'Cliente Ficha Dueño', '3007770001',
   'Calle 1', 'Centro', null),
  ('00000000-0000-4000-8000-0000000000d2', '77700002', 'Cliente Ficha Trabajador', '3007770002',
   'Calle 2', 'Centro', '00000000-0000-4000-b000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000000d3', '77700003', 'Cliente Ficha Inactivo', '3007770003',
   'Calle 3', 'Centro', '00000000-0000-4000-b000-0000000000d2');
-- El trabajador se desactiva después de tener su cliente (su cliente sigue siendo suyo).
update trabajadores set activo = false where id = '00000000-0000-4000-b000-0000000000d2';

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000000d1", "role": "authenticated"}';

-- Cliente del dueño: primer préstamo y un segundo mientras el primero sigue activo --------------
-- 100.000 al 10 % a 1 mes, mensual → 110.000 en 1 cuota, desde el 1 de diciembre de 2026.
create temporary table primero on commit drop as
select crear_prestamo('00000000-0000-4000-8000-0000000000d1',
  100000, 1, 'mensual', 1000, 10000, 110000, 1, 110000, 110000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":110000}]') as id;
-- 300.000 al 10 % a 1 mes, semanal → 330.000 en 4 cuotas de 82.500, desde el 10 de diciembre.
create temporary table segundo on commit drop as
select crear_prestamo('00000000-0000-4000-8000-0000000000d1',
  300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-10',
  '[{"numero":1,"vence":"2026-12-17","valor":82500},{"numero":2,"vence":"2026-12-24","valor":82500},
    {"numero":3,"vence":"2026-12-31","valor":82500},{"numero":4,"vence":"2027-01-07","valor":82500}]') as id;

select is(
  (select count(*)::int from prestamos
   where cliente_id = '00000000-0000-4000-8000-0000000000d1' and estado = 'activo'),
  2, 'R-02: un cliente que ya tiene un préstamo activo recibe otro (quedan los dos activos)'
);
select is(
  (select row(p.ciclo, p.trabajador_id, p.tasa_dueno, p.interes_dueno)::text
   from prestamos p join segundo s on s.id = p.id),
  row(1, null::uuid, null::integer, 30000::bigint)::text,
  'R-15: el préstamo nuevo de un cliente del dueño es del dueño, en su ciclo 1'
);
select is(
  (select count(*)::int from cuotas q join segundo s on s.id = q.prestamo_id where q.ciclo = 1),
  4, 'R-03: el préstamo nuevo guarda sus 4 cuotas semanales'
);
select is(
  (select count(*)::int from cuotas q join primero p on p.id = q.prestamo_id),
  1, 'R-03: el préstamo que ya tenía no cambia'
);
select is(
  (select count(*)::int from eventos e join segundo s on s.id = e.prestamo_id
   where e.tipo = 'creacion'),
  1, 'R-02: el préstamo nuevo deja su evento de creación'
);

-- Cliente de un trabajador activo: el préstamo es de ese trabajador ----------------------------
-- 100.000 al 20 % (cliente) y 10 % (dueño) a 1 mes, mensual → 120.000; 10.000 para cada uno.
create temporary table de_trabajador on commit drop as
select crear_prestamo('00000000-0000-4000-8000-0000000000d2',
  100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
  '00000000-0000-4000-b000-0000000000d1', 1000) as id;
select is(
  (select row(p.trabajador_id, p.interes_dueno, v.interes_trabajador)::text
   from prestamos p join de_trabajador d on d.id = p.id join ciclos_caja v on v.prestamo_id = p.id),
  row('00000000-0000-4000-b000-0000000000d1'::uuid, 10000::bigint, 10000::bigint)::text,
  'R-15: el préstamo nuevo del cliente de un trabajador es suyo, con el reparto 10.000 / 10.000'
);

-- Cliente de un trabajador inactivo: la base no lo deja (la pantalla lo bloquea antes) ---------
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-0000000000d3',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-0000000000d2', 1000)$$,
  '23503', null, 'R-15: al cliente de un trabajador inactivo no se le crea un préstamo de ese trabajador'
);

-- Un cliente que no existe: 23503 (la app dice "ya no está disponible") -------------------------
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-0000000000ff',
    100000, 1, 'mensual', 1000, 10000, 110000, 1, 110000, 110000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":110000}]')$$,
  '23503', null, 'R-01: no se crea un préstamo para un cliente que no existe'
);

-- Desembolso futuro: no ---------------------------------------------------------------------------
select throws_ok(
  format($$select crear_prestamo('00000000-0000-4000-8000-0000000000d1',
    100000, 1, 'mensual', 1000, 10000, 110000, 1, 110000, 110000, %L::date,
    jsonb_build_array(jsonb_build_object('numero', 1, 'vence', %L::date + interval '1 month',
      'valor', 110000)))$$,
    (now() at time zone 'America/Bogota')::date + 1,
    (now() at time zone 'America/Bogota')::date + 1),
  '23514', null, 'R-03: el préstamo nuevo de un cliente no puede tener desembolso futuro'
);

select * from finish();
rollback;
