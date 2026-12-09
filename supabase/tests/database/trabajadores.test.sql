-- Pruebas de trabajadores y del reparto de la ganancia (T-13; R-15).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Caso base: 100.000 a 1 mes, mensual, el cliente al 20 % y el dueño al 10 % → total 120.000 en
-- 1 cuota; interés 20.000: 10.000 del dueño y 10.000 del trabajador.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000041', 'admin.trabajadores@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000042', 'sin.rol.trabajadores@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000041', 'Administrador de prueba', 'admin');

-- Permisos -----------------------------------------------------------------------------------------
select ok(not has_table_privilege('anon', 'public.trabajadores', 'select'),
  'R-15: sin sesión no se leen los trabajadores');
select ok(not has_table_privilege('authenticated', 'public.trabajadores', 'delete'),
  'R-15: los trabajadores no se borran (sus préstamos los necesitan)');
select ok(not has_column_privilege('authenticated', 'public.trabajadores', 'id', 'insert'),
  'R-15: el id del trabajador lo pone la base');

-- Sin rol de administrador: no ve ni crea trabajadores -------------------------------------------
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000001', 'Pedro Cobrador', '3001112233'),
  ('00000000-0000-4000-b000-000000000002', 'Luis Inactivo', '3004445566');
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000002';

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000042", "role": "authenticated"}';
select is((select count(*)::int from trabajadores), 0,
  'R-12: un usuario sin rol de administrador no ve los trabajadores');
select throws_ok(
  $$insert into trabajadores (nombre, telefono) values ('Intruso', '3000000000')$$,
  '42501', null, 'R-12: un usuario sin rol de administrador no crea trabajadores'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000001', 1000)$$,
  '42501', null, 'R-12: un usuario sin rol de administrador no crea préstamos de un trabajador'
);
-- Probador T-13: tampoco los edita ni los desactiva (RLS filtra la fila: el update no cambia nada).
update trabajadores set activo = false, nombre = 'Cambiado'
  where id = '00000000-0000-4000-b000-000000000001';
reset role;
select is(
  (select row(nombre, activo)::text from trabajadores where id = '00000000-0000-4000-b000-000000000001'),
  row('Pedro Cobrador', true)::text,
  'R-12: un usuario sin rol de administrador no edita ni desactiva trabajadores'
);

-- Administrador ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000041", "role": "authenticated"}';

select lives_ok(
  $$insert into trabajadores (nombre, telefono) values ('Marta Ruiz', '3007778899')$$,
  'R-15: el administrador crea un trabajador con nombre y teléfono'
);
select is((select activo from trabajadores where nombre = 'Marta Ruiz'), true,
  'R-15: un trabajador nuevo queda activo');
select throws_ok(
  $$insert into trabajadores (nombre, telefono) values ('  marta ruiz ', '3000000001')$$,
  '23505', null, 'R-15: no se repite el nombre de un trabajador (sin importar mayúsculas ni espacios)'
);
select throws_ok(
  $$insert into trabajadores (nombre, telefono) values ('   ', '3000000001')$$,
  '23514', null, 'R-15: el nombre del trabajador no puede ir vacío'
);
select throws_ok(
  $$delete from trabajadores where nombre = 'Marta Ruiz'$$,
  '42501', null, 'R-15: ni el administrador borra trabajadores por la API'
);

-- Préstamo de un trabajador: cuotas al 20 %, el dueño al 10 % -------------------------------------
create temporary table alta on commit drop as
select * from crear_cliente_con_prestamo('88887777', 'Cliente de Pedro', '3008887777', 'Calle 8', 'Centro',
  100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
  '00000000-0000-4000-b000-000000000001', 1000);

select is(
  (select row(p.total, p.interes, p.tasa_dueno, p.interes_dueno, p.trabajador_id)::text
   from prestamos p join alta a on a.prestamo_id = p.id),
  row(120000::bigint, 20000::bigint, 1000, 10000::bigint,
      '00000000-0000-4000-b000-000000000001'::uuid)::text,
  'R-15: 100.000 a 1 mes: el cliente paga 120.000; 10.000 de interés son del dueño'
);
select is(
  (select row(v.trabajador_id, v.interes_trabajador, v.total)::text
   from ciclos_caja v join alta a on a.prestamo_id = v.prestamo_id),
  row('00000000-0000-4000-b000-000000000001'::uuid, 10000::bigint, 120000::bigint)::text,
  'R-15: la vista de la caja da el trabajador y sus 10.000 de interés'
);
select is(
  (select row(e.datos ->> 'trabajador_id', e.datos ->> 'tasa_dueno', e.datos ->> 'interes_trabajador')::text
   from eventos e join alta a on a.prestamo_id = e.prestamo_id where e.tipo = 'creacion'),
  row('00000000-0000-4000-b000-000000000001', '1000', '10000')::text,
  'R-15: el evento de creación guarda el reparto'
);
select is(
  (select count(*)::int from cuotas q join alta a on a.prestamo_id = q.prestamo_id
   where q.valor = 120000 and q.vence = '2027-01-01'),
  1, 'R-15: las cuotas se calculan con la tasa del cliente'
);

-- Préstamo del dueño: todo el interés es suyo -----------------------------------------------------
create temporary table propio on commit drop as
select crear_prestamo('00000000-0000-4000-8000-000000000001',
  100000, 1, 'mensual', 1000, 10000, 110000, 1, 110000, 110000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":110000}]') as id;

select is(
  (select row(p.trabajador_id, p.tasa_dueno, p.interes_dueno)::text
   from prestamos p join propio n on n.id = p.id),
  row(null::uuid, null::integer, 10000::bigint)::text,
  'R-15: un préstamo sin trabajador es del dueño: todo el interés es suyo'
);
select is(
  (select v.interes_trabajador from ciclos_caja v join propio n on n.id = v.prestamo_id),
  0::bigint, 'R-15: en un préstamo del dueño el trabajador no tiene interés'
);
select is(
  (select count(*)::int from ciclos_caja where trabajador_id is null and interes_trabajador = 0
     and prestamo_id::text like '00000000-0000-4000-9000-%'),
  (select count(*)::int from ciclos_caja where prestamo_id::text like '00000000-0000-4000-9000-%'),
  'R-15: los préstamos que ya existían quedan del dueño, sin cambio'
);

-- Redondeo: el interés del dueño se redondea al peso como el del motor ----------------------------
-- 333.333 a 1 mes al 20 % → interés 66.667 (66.666,6); el dueño al 10,5 % → 35.000 (34.999,965).
create temporary table redondeo on commit drop as
select crear_prestamo('00000000-0000-4000-8000-000000000001',
  333333, 1, 'mensual', 2000, 66667, 400000, 1, 400000, 400000, '2026-12-01',
  '[{"numero":1,"vence":"2027-01-01","valor":400000}]',
  '00000000-0000-4000-b000-000000000001', 1050) as id;
select is(
  (select row(p.interes_dueno, v.interes_trabajador)::text
   from prestamos p join redondeo r on r.id = p.id join ciclos_caja v on v.prestamo_id = p.id),
  row(35000::bigint, 31667::bigint)::text,
  'R-15: el interés del dueño se redondea al peso y el resto es del trabajador'
);

-- Reglas que la base no deja romper -------------------------------------------------------------
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000001', 2500)$$,
  '23514', null, 'R-15: la tasa del dueño no puede pasar la del cliente'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000001', -1)$$,
  '23514', null, 'R-15: la tasa del dueño no es negativa'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000001', null)$$,
  '23514', null, 'R-15: un préstamo de un trabajador lleva la tasa del dueño'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]', null, 1000)$$,
  '23514', null, 'R-15: sin trabajador no hay tasa del dueño aparte'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000002', 1000)$$,
  '23503', null, 'R-15: a un trabajador inactivo no se le asignan préstamos nuevos'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-0000000000ff', 1000)$$,
  '23503', null, 'R-15: el trabajador tiene que existir'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('88886666', 'Otro', '3008886666', 'Calle 8', 'Centro',
    100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-12-01',
    '[{"numero":1,"vence":"2027-01-01","valor":120000}]',
    '00000000-0000-4000-b000-000000000002', 1000)$$,
  '23503', null, 'R-15: el alta con un trabajador inactivo falla completa'
);
reset role;
select is((select count(*)::int from clientes where cedula = '88886666'), 0,
  'R-15: el alta fallida no dejó el cliente');
select throws_ok(
  $$update prestamos set interes_dueno = 1 where id = (select prestamo_id from alta)$$,
  '428C9', null, 'R-15: el interés del dueño lo calcula la base; no se escribe a mano'
);
select throws_ok(
  $$delete from trabajadores where id = '00000000-0000-4000-b000-000000000001'$$,
  '23503', null, 'R-15: un trabajador con préstamos no se puede borrar ni desde la base'
);

-- Préstamo de un trabajador con renovación anterior: el interés de un ciclo pasado sale del evento.
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
values ('00000000-0000-4000-9000-0000000000f1', '00000000-0000-4000-8000-000000000001',
  100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-10-01',
  '00000000-0000-4000-b000-000000000001', 1000);
insert into eventos (prestamo_id, tipo, datos) values
  ('00000000-0000-4000-9000-0000000000f1', 'creacion',
   '{"capital": 100000, "desembolso": "2026-10-01", "interes_trabajador": 10000}');
insert into cuotas (prestamo_id, ciclo, numero, vence, valor) values
  ('00000000-0000-4000-9000-0000000000f1', 1, 1, '2026-11-01', 120000);
update prestamos set ciclo = 2, capital = 200000, interes = 40000, total = 240000,
  valor_cuota = 240000, ultima_cuota = 240000, tasa_dueno = 500, desembolso = '2026-11-01'
  where id = '00000000-0000-4000-9000-0000000000f1';
insert into eventos (prestamo_id, tipo, datos) values
  ('00000000-0000-4000-9000-0000000000f1', 'renovacion',
   '{"ciclo": 2, "entregado": 100000, "interes_trabajador": 30000}');
insert into cuotas (prestamo_id, ciclo, numero, vence, valor) values
  ('00000000-0000-4000-9000-0000000000f1', 2, 1, '2026-12-01', 240000);
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-0000000000f1' order by ciclo$$,
  $$values (1, 10000::bigint), (2, 30000::bigint)$$,
  'R-15: ciclo anterior con el interés del trabajador de su evento; el vigente, del préstamo'
);
select is(
  (select interes_dueno from prestamos where id = '00000000-0000-4000-9000-0000000000f1'),
  10000::bigint, 'R-15: al cambiar capital y tasa del dueño la base recalcula su interés'
);

select * from finish();
rollback;
