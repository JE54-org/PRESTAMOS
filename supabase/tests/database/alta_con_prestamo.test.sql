-- Pruebas del alta de cliente con préstamo y de crear un préstamo (T-07b; R-01, R-02, R-03).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Caso: 300.000 a 1 mes, semanal, 10 % → interés 30.000, total 330.000, 4 cuotas de 82.500,
-- desembolso 2026-12-01 → vencen el 8, 15, 22 y 29 de diciembre (valores del motor).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(39);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000031', 'admin.alta@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000032', 'sin.rol.alta@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000031', 'Administrador de prueba', 'admin');

-- Permisos -----------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon',
  'public.crear_cliente_con_prestamo(text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, uuid, integer)',
  'execute'), 'R-12: sin sesión no se puede llamar crear_cliente_con_prestamo');
select ok(not has_function_privilege('anon',
  'public.crear_prestamo(uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, uuid, integer)',
  'execute'), 'R-12: sin sesión no se puede llamar crear_prestamo');
select ok(has_function_privilege('authenticated',
  'public.crear_cliente_con_prestamo(text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, uuid, integer)',
  'execute'), 'R-01: un usuario con sesión puede llamarla (RLS decide si es administrador)');

-- Usuario con sesión pero sin rol de administrador: RLS lo frena y no queda nada -----------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000032", "role": "authenticated"}';
select throws_ok(
  $$select * from crear_cliente_con_prestamo('55556666', 'Intruso', '3005556666', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '42501', null, 'R-12: un usuario sin rol de administrador no puede crear un cliente con préstamo'
);
reset role;
select is((select count(*)::int from clientes where cedula = '55556666'), 0,
  'R-12: el intento sin rol no dejó el cliente');

-- Administrador: alta correcta -----------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000031", "role": "authenticated"}';

create temporary table alta on commit drop as
select * from crear_cliente_con_prestamo('77778888', 'Rosa Prueba', '3007778888', 'Calle 7 # 7-07', 'Centro',
  300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
  '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
    {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]');

select is((select count(*)::int from alta), 1, 'R-01: el alta devuelve un cliente y su préstamo');
select is(
  (select c.nombre from clientes c join alta a on a.cliente_id = c.id), 'Rosa Prueba',
  'R-01: el cliente queda guardado'
);
select is(
  (select row(p.cliente_id, p.ciclo, p.capital, p.total, p.numero_cuotas, p.estado::text)::text
   from prestamos p join alta a on a.prestamo_id = p.id),
  (select row(a.cliente_id, 1, 300000::bigint, 330000::bigint, 4, 'activo')::text from alta a),
  'R-02: el préstamo queda en ciclo 1, activo y con los valores del motor'
);
select is(
  (select p.creado_por from prestamos p join alta a on a.prestamo_id = p.id),
  '00000000-0000-4000-a000-000000000031'::uuid,
  'R-02: el préstamo guarda quién lo creó'
);
select results_eq(
  $$select q.numero, q.vence, q.valor from cuotas q join alta a on a.prestamo_id = q.prestamo_id
    where q.ciclo = 1 order by q.numero$$,
  $$values (1, '2026-12-08'::date, 82500::bigint), (2, '2026-12-15', 82500),
           (3, '2026-12-22', 82500), (4, '2026-12-29', 82500)$$,
  'R-03: las cuotas quedan con sus fechas y valores'
);
select is(
  (select e.tipo::text || ' ' || (e.datos ->> 'capital') || ' ' || (e.datos ->> 'desembolso')
   from eventos e join alta a on a.prestamo_id = e.prestamo_id),
  'creacion 300000 2026-12-01',
  'R-02: queda un evento de creación con los datos del préstamo'
);
reset role;
select is(
  (select count(*)::int from credenciales_clientes cc join alta a on a.cliente_id = cc.cliente_id),
  1, 'R-08: el cliente nuevo tiene su PIN para consultar la cuenta'
);

-- Administrador: los errores no dejan nada a medias -----------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000031", "role": "authenticated"}';

select throws_ok(
  $$select * from crear_cliente_con_prestamo('77778888', 'Otra', '3001112222', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '23505', null, 'R-01: una cédula repetida se rechaza'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440001', 'Mal Interés', '3004440001', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 31000, 331000, 4, 82800, 82600, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82800},{"numero":2,"vence":"2026-12-15","valor":82800},
      {"numero":3,"vence":"2026-12-22","valor":82800},{"numero":4,"vence":"2026-12-29","valor":82600}]')$$,
  '23514', null, 'R-02: un interés distinto al del motor se rechaza'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440002', 'Faltan Cuotas', '3004440002', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":165000}]')$$,
  '23514', 'Las cuotas no son las 4 del préstamo', 'R-03: si faltan cuotas se rechaza'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440003', 'Salto', '3004440003', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":5,"vence":"2026-12-29","valor":82500}]')$$,
  '23514', 'Las cuotas no son las 4 del préstamo', 'R-03: cuotas con un número saltado se rechazan'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440004', 'Mal Valor', '3004440004', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82000},{"numero":2,"vence":"2026-12-15","valor":83000},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '23514', 'Los valores de las cuotas no cuadran con el préstamo',
  'R-02: cuotas que suman el total pero no tienen el valor de cuota se rechazan'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440005', 'Mal Total', '3004440005', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82400}]')$$,
  '23514', 'Los valores de las cuotas no cuadran con el préstamo',
  'R-02: cuotas que no suman el total se rechazan'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440006', 'Mala Fecha', '3004440006', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-01","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '23514', 'Las fechas de las cuotas no siguen la frecuencia desde el desembolso',
  'R-03: una cuota que vence el día del desembolso se rechaza'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440007', 'Desorden', '3004440007', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-15","valor":82500},{"numero":2,"vence":"2026-12-08","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '23514', 'Las fechas de las cuotas no siguen la frecuencia desde el desembolso',
  'R-03: cuotas con fechas fuera de orden se rechazan'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440008', 'Sin Lista', '3004440008', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01', '{}')$$,
  '22023', 'Las cuotas deben ser una lista', 'R-03: las cuotas tienen que llegar como lista'
);
select is((select count(*)::int from clientes where cedula like '4444000_'), 0,
  'R-01: ningún alta fallida dejó un cliente sin préstamo');
select is((select count(*)::int from clientes where nombre = 'Otra'), 0,
  'R-01: la cédula repetida no dejó un cliente nuevo');

-- crear_prestamo para un cliente que ya existe (Ana, del seed) ----------------------------------
select isnt(
  crear_prestamo('00000000-0000-4000-8000-000000000001',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]'),
  null, 'R-02: se puede crear otro préstamo para un cliente existente'
);
select is(
  (select count(*)::int from prestamos where cliente_id = '00000000-0000-4000-8000-000000000001'),
  2, 'R-02: el cliente existente queda con sus dos préstamos'
);
reset role;

-- Probador T-07b: bordes de las cuotas, última cuota ajustada, autor del evento y permisos ------
-- Caso con última cuota ajustada: 250.000 a 1 mes semanal al 10 % → total 275.000, 3 cuotas de
-- 68.800 y la última de 68.600 (valores del motor).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000031", "role": "authenticated"}';

select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440009', 'Lista Vacía', '3004440009', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01', '[]')$$,
  '23514', 'Las cuotas no son las 4 del préstamo', 'R-03: una lista de cuotas vacía se rechaza'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440010', 'Repetida', '3004440010', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":2,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '23514', 'Las cuotas no son las 4 del préstamo', 'R-03: un número de cuota repetido se rechaza'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440011', 'Sin Número', '3004440011', 'Calle 1', 'Centro',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"vence":"2026-12-29","valor":82500}]')$$,
  '23514', null, 'R-03: una cuota sin número se rechaza'
);
select throws_ok(
  $$select * from crear_cliente_con_prestamo('44440012', 'Ajuste Primero', '3004440012', 'Calle 1', 'Centro',
    250000, 1, 'semanal', 1000, 25000, 275000, 4, 68800, 68600, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":68600},{"numero":2,"vence":"2026-12-15","valor":68800},
      {"numero":3,"vence":"2026-12-22","valor":68800},{"numero":4,"vence":"2026-12-29","valor":68800}]')$$,
  '23514', 'Los valores de las cuotas no cuadran con el préstamo',
  'R-02: el ajuste del redondeo va en la última cuota, no en otra (aunque la suma cuadre)'
);
select is((select count(*)::int from clientes where cedula between '44440009' and '44440012'), 0,
  'R-01: los rechazos de cuotas no dejaron clientes');

create temporary table alta_ajuste on commit drop as
select * from crear_cliente_con_prestamo('44440013', 'Ajuste Bien', '3004440013', 'Calle 1', 'Centro',
  250000, 1, 'semanal', 1000, 25000, 275000, 4, 68800, 68600, '2026-12-01',
  '[{"numero":1,"vence":"2026-12-08","valor":68800},{"numero":2,"vence":"2026-12-15","valor":68800},
    {"numero":3,"vence":"2026-12-22","valor":68800},{"numero":4,"vence":"2026-12-29","valor":68600}]');
select results_eq(
  $$select q.numero, q.valor from cuotas q join alta_ajuste a on a.prestamo_id = q.prestamo_id
    order by q.numero$$,
  $$values (1, 68800::bigint), (2, 68800), (3, 68800), (4, 68600)$$,
  'R-02: con la última cuota ajustada (68.600) el préstamo y sus cuotas se guardan'
);
select is(
  (select e.registrado_por from eventos e join alta a on a.prestamo_id = e.prestamo_id),
  '00000000-0000-4000-a000-000000000031'::uuid,
  'R-02: el evento de creación guarda quién lo registró'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-0000000000ff',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '23503', null, 'R-02: no se crea un préstamo para un cliente que no existe'
);

-- Sin rol de administrador tampoco se crea un préstamo para un cliente existente
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000032", "role": "authenticated"}';
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
      {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]')$$,
  '42501', null, 'R-12: un usuario sin rol de administrador no crea un préstamo'
);
reset role;
select is(
  (select count(*)::int from prestamos where cliente_id = '00000000-0000-4000-8000-000000000001'),
  2, 'R-12: el intento sin rol no le dejó otro préstamo a Ana'
);

-- Revisión del probador (T-07b): la base también exige desembolso no futuro y fechas de la frecuencia.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000031", "role": "authenticated"}';
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2030-01-01',
    '[{"numero":1,"vence":"2030-01-08","valor":82500},{"numero":2,"vence":"2030-01-15","valor":82500},
      {"numero":3,"vence":"2030-01-22","valor":82500},{"numero":4,"vence":"2030-01-29","valor":82500}]')$$,
  '23514', 'El desembolso no puede ser después de hoy', 'R-03: la base rechaza un desembolso futuro'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000001',
    300000, 4, 'mensual', 1000, 120000, 420000, 4, 105000, 105000, '2026-12-01',
    '[{"numero":1,"vence":"2026-12-08","valor":105000},{"numero":2,"vence":"2026-12-15","valor":105000},
      {"numero":3,"vence":"2026-12-22","valor":105000},{"numero":4,"vence":"2026-12-29","valor":105000}]')$$,
  '23514', 'Las fechas de las cuotas no siguen la frecuencia desde el desembolso',
  'R-03: un préstamo mensual con fechas semanales se rechaza'
);
select lives_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000002',
    300000, 2, 'mensual', 1000, 60000, 360000, 2, 180000, 180000, '2026-01-31',
    '[{"numero":1,"vence":"2026-02-28","valor":180000},{"numero":2,"vence":"2026-03-31","valor":180000}]')$$,
  'R-03: mensual desde el 31: la cuota de febrero vence el 28 y la de marzo el 31 (como el motor)'
);
select lives_ok(
  $$select crear_prestamo('00000000-0000-4000-8000-000000000002',
    300000, 1, 'quincenal', 1000, 30000, 330000, 2, 165000, 165000, '2026-11-30',
    '[{"numero":1,"vence":"2026-12-14","valor":165000},{"numero":2,"vence":"2026-12-28","valor":165000}]')$$,
  'R-03: quincenal cada 14 días desde el desembolso'
);
reset role;

select * from finish();
rollback;
