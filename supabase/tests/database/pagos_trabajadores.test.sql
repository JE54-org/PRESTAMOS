-- Pruebas de los pagos a trabajadores (T-17; R-18).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000051', 'admin.pagos@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000052', 'sin.rol.pagos@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000051', 'Administrador de prueba', 'admin');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000051', 'Pedro Pagos', '3001112233'),
  ('00000000-0000-4000-b000-000000000052', 'Luis Retirado', '3004445566');
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000052';

-- Permisos ---------------------------------------------------------------------------------------
select ok(not has_table_privilege('anon', 'public.pagos_trabajadores', 'select'),
  'R-12: sin sesión no se leen los pagos a trabajadores');
select ok(not has_table_privilege('authenticated', 'public.pagos_trabajadores', 'update'),
  'R-18: nadie cambia un pago a un trabajador por la API');
select ok(not has_table_privilege('authenticated', 'public.pagos_trabajadores', 'delete'),
  'R-18: nadie borra un pago a un trabajador por la API');
select ok(not has_table_privilege('authenticated', 'public.pagos_trabajadores', 'truncate'),
  'R-18: nadie vacía los pagos a trabajadores por la API');
select ok(not has_column_privilege('authenticated', 'public.pagos_trabajadores', 'registrado_por', 'insert'),
  'R-18: el autor del pago lo pone la base');
select ok(not has_column_privilege('authenticated', 'public.pagos_trabajadores', 'creado_en', 'insert'),
  'R-18: la hora de registro del pago la pone la base');

set local role anon;
select throws_ok('select count(*) from public.pagos_trabajadores', '42501', null,
  'R-12: sin sesión leer pagos a trabajadores falla');
reset role;

-- Usuario con sesión sin rol de administrador ---------------------------------------------------
insert into pagos_trabajadores (trabajador_id, valor, fecha)
values ('00000000-0000-4000-b000-000000000051', 7000, '2026-12-01');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000052", "role": "authenticated"}';
select is((select count(*)::int from public.pagos_trabajadores), 0,
  'R-12: sin rol de administrador no se ven los pagos (RLS)');
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000051', 1000, '2026-12-01')$$,
  '42501', null, 'R-12: sin rol de administrador no se registra un pago'
);
reset role;

-- Administrador ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000051", "role": "authenticated"}';

insert into public.pagos_trabajadores (trabajador_id, valor, fecha, nota)
values ('00000000-0000-4000-b000-000000000051', 10000, '2026-12-05', 'Liquidación semana 1');

-- Solo los pagos de los trabajadores de esta prueba: la base local es compartida y puede tener otros.
select is((select count(*)::int from public.pagos_trabajadores
           where trabajador_id in ('00000000-0000-4000-b000-000000000051', '00000000-0000-4000-b000-000000000052')), 2,
  'R-18: el administrador registra y lee los pagos a trabajadores');
select is(
  (select registrado_por from public.pagos_trabajadores where nota = 'Liquidación semana 1'),
  '00000000-0000-4000-a000-000000000051'::uuid,
  'R-18: el autor del pago es quien lo registra'
);
select is(
  (select sum(valor) from public.pagos_trabajadores
   where trabajador_id = '00000000-0000-4000-b000-000000000051')::bigint,
  17000::bigint, 'R-18: los pagos de un trabajador suman en pesos enteros'
);
select lives_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000052', 5000, '2026-12-05')$$,
  'R-18: a un trabajador inactivo se le puede pagar lo que se le debe'
);
select lives_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000051', 1, (now() at time zone 'America/Bogota')::date)$$,
  'R-18: un pago con la fecha de hoy (Colombia) se acepta'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000051', 1000,
            (now() at time zone 'America/Bogota')::date + 1)$$,
  '23514', 'La fecha del pago no puede ser después de hoy',
  'R-18: un pago con fecha futura se rechaza'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000051', 0, '2026-12-01')$$,
  '23514', null, 'R-18: un pago de cero pesos se rechaza'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000051', 1000000001, '2026-12-01')$$,
  '23514', null, 'R-18: un pago de más de mil millones se rechaza'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha, nota)
    values ('00000000-0000-4000-b000-000000000051', 1000, '2026-12-01', '   ')$$,
  '23514', null, 'R-18: una nota en blanco se rechaza'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values (null, 1000, '2026-12-01')$$,
  '23502', null, 'R-18: un pago sin trabajador se rechaza'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000000ff', 1000, '2026-12-01')$$,
  '23503', null, 'R-18: un pago a un trabajador que no existe se rechaza'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha, registrado_por)
    values ('00000000-0000-4000-b000-000000000051', 1000, '2026-12-01',
            '00000000-0000-4000-a000-000000000052')$$,
  '42501', null, 'R-18: no se puede registrar un pago a nombre de otro'
);
select lives_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha, nota)
    values ('00000000-0000-4000-b000-000000000051', 1000000000, '2026-12-01', repeat('x', 120))$$,
  'R-18 (probador T-17): un pago de mil millones justos con nota de 120 letras se acepta'
);
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha, nota)
    values ('00000000-0000-4000-b000-000000000051', 1000, '2026-12-01', repeat('x', 121))$$,
  '23514', null, 'R-18 (probador T-17): una nota de 121 letras se rechaza'
);
select throws_ok(
  $$update public.pagos_trabajadores set valor = 1
    where trabajador_id = '00000000-0000-4000-b000-000000000051'$$,
  '42501', null, 'R-18 (probador T-17): el administrador tampoco cambia un pago'
);
select throws_ok(
  $$delete from public.pagos_trabajadores
    where trabajador_id = '00000000-0000-4000-b000-000000000051'$$,
  '42501', null, 'R-18 (probador T-17): el administrador tampoco borra un pago'
);
reset role;

-- Un trabajador con pagos no se borra (on delete restrict).
select throws_ok(
  $$delete from public.trabajadores where id = '00000000-0000-4000-b000-000000000051'$$,
  '23503', null, 'R-18: un trabajador con pagos no se puede borrar'
);

-- Probador T-17 (2.ª pasada): bordes que faltaban -------------------------------------------------
set local role anon;
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000051', 1000, '2026-12-01')$$,
  '42501', null, 'R-12 (probador T-17): sin sesión no se registra un pago'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000051", "role": "authenticated"}';
select throws_ok(
  $$insert into public.pagos_trabajadores (trabajador_id, valor, fecha)
    values ('00000000-0000-4000-b000-000000000051', -5000, '2026-12-01')$$,
  '23514', null, 'R-18 (probador T-17): un pago negativo se rechaza (no se usa para devolver plata)'
);
reset role;

-- Aunque quien inserta pueda mandar el autor y la hora (el dueño de la tabla), el disparador los pisa.
insert into auth.users (id, email) values ('00000000-0000-4000-a000-000000000053', 'otro.admin.pagos@ejemplo.test');
insert into perfiles (id, nombre, rol) values ('00000000-0000-4000-a000-000000000053', 'Otro administrador', 'admin');
insert into public.pagos_trabajadores (trabajador_id, valor, fecha, nota, registrado_por, creado_en)
values ('00000000-0000-4000-b000-000000000051', 2000, '2026-12-02', 'PRUEBA T-17 autor puesto',
        '00000000-0000-4000-a000-000000000053', '2000-01-01 00:00:00+00');
select is(
  (select registrado_por from public.pagos_trabajadores where nota = 'PRUEBA T-17 autor puesto'),
  '00000000-0000-4000-a000-000000000051'::uuid,
  'R-18 (probador T-17): el autor del pago es el de la sesión, no el que se manda'
);
select is(
  (select creado_en from public.pagos_trabajadores where nota = 'PRUEBA T-17 autor puesto'),
  now(),
  'R-18 (probador T-17): la hora de registro del pago la pone la base, no la que se manda'
);

select ok(
  not has_function_privilege('authenticated', 'public.preparar_pago_trabajador()', 'execute'),
  'R-18 (probador T-17): la función del disparador no se llama desde la API'
);

select * from finish();
rollback;
