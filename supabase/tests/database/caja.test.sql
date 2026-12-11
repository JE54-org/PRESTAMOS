-- Pruebas de la caja (T-12; R-14): movimientos de caja y vista ciclos_caja.
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(39);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000041', 'admin.caja@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000042', 'sin.rol.caja@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000041', 'Administrador de prueba', 'admin');

-- Permisos ---------------------------------------------------------------------------------------
select ok(not has_table_privilege('anon', 'public.movimientos_caja', 'select'),
  'R-12: sin sesión no se leen los movimientos de caja');
select ok(not has_table_privilege('anon', 'public.ciclos_caja', 'select'),
  'R-12: sin sesión no se lee la vista de ciclos');
select ok(not has_table_privilege('authenticated', 'public.movimientos_caja', 'update'),
  'R-14: nadie cambia un movimiento de caja por la API');
select ok(not has_table_privilege('authenticated', 'public.movimientos_caja', 'delete'),
  'R-14: nadie borra un movimiento de caja por la API');

set local role anon;
select throws_ok('select count(*) from public.movimientos_caja', '42501', null,
  'R-12: sin sesión leer movimientos de caja falla');
reset role;

-- Usuario con sesión sin rol de administrador ---------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000042", "role": "authenticated"}';
select is((select count(*)::int from public.ciclos_caja), 0,
  'R-12: sin rol de administrador la vista de ciclos no muestra nada (RLS)');
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000, '2026-12-01')$$,
  '42501', null, 'R-12: sin rol de administrador no se registra un movimiento'
);
reset role;

-- Administrador ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000041", "role": "authenticated"}';

insert into public.movimientos_caja (tipo, valor, fecha, nota)
values ('ingreso', 5000000, '2026-12-01', 'Capital inicial');
insert into public.movimientos_caja (tipo, valor, fecha) values ('retiro', 200000, '2026-12-05');

select is((select count(*)::int from public.movimientos_caja), 2,
  'R-14: el administrador registra y lee ingresos y retiros');
select is(
  (select registrado_por from public.movimientos_caja where tipo = 'ingreso'),
  '00000000-0000-4000-a000-000000000041'::uuid,
  'R-14: el autor del movimiento es quien lo registra'
);
-- Revisión de T-12: solo se pueden mandar tipo, valor, fecha y nota.
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha, registrado_por)
    values ('ingreso', 1000, '2026-12-01', '00000000-0000-4000-a000-000000000042')$$,
  '42501', null, 'R-14: no se puede registrar un movimiento a nombre de otro'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha, creado_en)
    values ('ingreso', 1000, '2026-12-01', '2000-01-01')$$,
  '42501', null, 'R-14: no se puede inventar la hora de registro de un movimiento'
);
select is(
  (select coalesce(sum(valor) filter (where tipo = 'ingreso'), 0)
        - coalesce(sum(valor) filter (where tipo = 'retiro'), 0)
   from public.movimientos_caja)::bigint,
  4800000::bigint, 'R-14: ingresos − retiros en pesos enteros'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000, '2099-01-01')$$,
  '23514', 'La fecha del movimiento no puede ser después de hoy',
  'R-14: un movimiento con fecha futura se rechaza'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha) values ('ingreso', 0, '2026-12-01')$$,
  '23514', null, 'R-14: un movimiento de cero pesos se rechaza'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha) values ('retiro', -5, '2026-12-01')$$,
  '23514', null, 'R-14: un movimiento negativo se rechaza'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000000001, '2026-12-01')$$,
  '23514', null, 'R-14: un movimiento de más de mil millones se rechaza'
);
select lives_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000000000, '2026-12-01')$$,
  'R-14: un movimiento de exactamente mil millones se acepta'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha, nota) values ('ingreso', 1000, '2026-12-01', '   ')$$,
  '23514', null, 'R-14: una nota en blanco se rechaza (se guarda null)'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha, nota) values ('ingreso', 1000, '2026-12-01', repeat('a', 121))$$,
  '23514', null, 'R-14: una nota de más de 120 letras se rechaza'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha) values ('prestamo', 1000, '2026-12-01')$$,
  '22P02', null, 'R-14: solo hay ingresos y retiros'
);
select throws_ok(
  $$update public.movimientos_caja set valor = 1 where tipo = 'retiro'$$,
  '42501', null, 'R-14: ni el administrador cambia un movimiento'
);
select throws_ok(
  $$delete from public.movimientos_caja where tipo = 'retiro'$$,
  '42501', null, 'R-14: ni el administrador borra un movimiento'
);

-- Vista ciclos_caja con los datos de prueba del seed ---------------------------------------------
select is((select count(*)::int from public.ciclos_caja), 6,
  'R-14: una fila por préstamo y ciclo (5 préstamos, uno renovado)');
select results_eq(
  $$select right(prestamo_id::text, 2), ciclo, total, abonado, entregado
    from public.ciclos_caja order by 1, 2$$,
  $$values ('a1', 1, 1300000::bigint, 433600::bigint, 1000000::bigint),
           ('b1', 1, 600000, 150000, 500000),
           ('c1', 1, 330000, 0, 300000),
           ('c2', 1, 3200000, 1066800, 2000000),
           ('d1', 1, 330000, 160000, 300000),
           ('d1', 2, 330000, 247500, 130000)$$,
  'R-14: total, abonado y entregado de cada ciclo (renovación: lo entregado del evento)'
);
select is(
  (select sum(entregado)::bigint from public.ciclos_caja), 4230000::bigint,
  'R-14: el dinero entregado en préstamos suma 4.230.000 en los datos de prueba'
);
reset role;

-- Un préstamo creado con crear_prestamo aparece en la vista con su capital como entregado.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000041", "role": "authenticated"}';
create temporary table nuevo_prestamo on commit drop as
select crear_prestamo('00000000-0000-4000-8000-000000000004',
  300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, '2026-12-01',
  '[{"numero":1,"vence":"2026-12-08","valor":82500},{"numero":2,"vence":"2026-12-15","valor":82500},
    {"numero":3,"vence":"2026-12-22","valor":82500},{"numero":4,"vence":"2026-12-29","valor":82500}]') as id;
select is(
  (select v.entregado from public.ciclos_caja v join nuevo_prestamo n on n.id = v.prestamo_id),
  300000::bigint, 'R-14: un préstamo nuevo cuenta su capital como dinero entregado'
);
reset role;

-- Probador T-12: más permisos, bordes del trigger y casos de la vista ---------------------------
select ok(not has_table_privilege('authenticated', 'public.movimientos_caja', 'truncate'),
  'R-14: nadie vacía la tabla de movimientos por la API');
set local role anon;
select throws_ok('select count(*) from public.ciclos_caja', '42501', null,
  'R-12: sin sesión leer la vista de ciclos falla');
reset role;

-- Hay movimientos guardados: sin rol de administrador no se ve ninguno.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000042", "role": "authenticated"}';
select is((select count(*)::int from public.movimientos_caja), 0,
  'R-12: sin rol de administrador no se ve ningún movimiento (RLS)');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000041", "role": "authenticated"}';
select lives_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha, nota)
    values ('retiro', 1, (now() at time zone 'America/Bogota')::date, 'hoy')$$,
  'R-14: un movimiento con la fecha de hoy (hora de Colombia) se acepta'
);
select throws_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha)
    values ('ingreso', 1000, (now() at time zone 'America/Bogota')::date + 1)$$,
  '23514', 'La fecha del movimiento no puede ser después de hoy',
  'R-14: un movimiento con la fecha de mañana se rechaza'
);
select lives_ok(
  $$insert into public.movimientos_caja (tipo, valor, fecha, nota) values ('ingreso', 1, '2026-12-01', repeat('a', 120))$$,
  'R-14: una nota de 120 letras y un movimiento de 1 peso se aceptan'
);
select is(
  (select registrado_por from public.movimientos_caja where nota = 'hoy'),
  '00000000-0000-4000-a000-000000000041'::uuid,
  'R-14: el autor se pone aunque no se mande'
);
reset role;

-- Préstamos armados directamente (como postgres) para los casos de la vista.
-- E1: ciclo 1 sin evento de creación → lo entregado es su capital.
-- E2: evento de creación con un capital distinto → manda el evento.
-- E3: renovado sin eventos → ciclo 1 y ciclo 2 sin dinero entregado (null).
-- E4: renovado con un evento de renovación de otro ciclo → el ciclo 2 queda null.
insert into public.prestamos
  (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota, desembolso)
select ('00000000-0000-4000-9000-0000000000' || s)::uuid, '00000000-0000-4000-8000-000000000001', 1,
  300000, 1, 'mensual', 1000, 30000, 330000, 1, 330000, 330000, '2026-10-01'
from unnest(array['e1', 'e2', 'e3', 'e4']) as s;
insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-9000-0000000000' || s)::uuid, 1, 1, '2026-11-01', 330000
from unnest(array['e1', 'e2', 'e3', 'e4']) as s;
insert into public.abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-0000000000e3', 1, 100000, '2026-10-15');
insert into public.eventos (prestamo_id, tipo, datos) values
  ('00000000-0000-4000-9000-0000000000e2', 'creacion', '{"capital": 250000}'),
  ('00000000-0000-4000-9000-0000000000e4', 'creacion', '{"capital": 300000}'),
  ('00000000-0000-4000-9000-0000000000e4', 'renovacion', '{"ciclo": 3, "entregado": 999}');
update public.prestamos set ciclo = 2, desembolso = '2026-11-01'
where id in ('00000000-0000-4000-9000-0000000000e3', '00000000-0000-4000-9000-0000000000e4');
insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor) values
  ('00000000-0000-4000-9000-0000000000e3', 2, 1, '2026-12-01', 330000),
  ('00000000-0000-4000-9000-0000000000e4', 2, 1, '2026-12-01', 330000);
update public.prestamos set estado = 'anulado' where id = '00000000-0000-4000-9000-0000000000e2';

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000041", "role": "authenticated"}';
select results_eq(
  $$select right(prestamo_id::text, 2), estado::text, ciclo, total, abonado, entregado
    from public.ciclos_caja where prestamo_id::text like '00000000-0000-4000-9000-%' and right(prestamo_id::text, 2) like 'e%' order by 1, 3$$,
  $$values ('e1', 'activo', 1, 330000::bigint, 0::bigint, 300000::bigint),
           ('e2', 'anulado', 1, 330000, 0, 250000),
           ('e3', 'activo', 1, 330000, 100000, null),
           ('e3', 'activo', 2, 330000, 0, null),
           ('e4', 'activo', 1, 330000, 0, 300000),
           ('e4', 'activo', 2, 330000, 0, null)$$,
  'R-14: sin evento de creación cuenta el capital; el evento manda; un anulado sale con su estado; sin evento de renovación de ese ciclo no se inventa lo entregado'
);
reset role;

-- La caja empieza con el primer movimiento (decisión 2026-12-07) ---------------------------------
-- Aquí el primer movimiento es del 2026-12-01: los préstamos del seed son de antes.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000041", "role": "authenticated"}';
select results_eq(
  $$select right(prestamo_id::text, 2), ciclo, desembolso, en_caja, abonado_en_caja
    from public.ciclos_caja
    where prestamo_id::text like '00000000-0000-4000-9000-%' and right(prestamo_id::text, 2) in ('a1', 'c2', 'd1') order by 1, 2$$,
  $$values ('a1', 1, '2026-11-01'::date, false, 0::bigint),
           ('c2', 1, '2026-09-15', false, 0),
           ('d1', 1, '2026-10-05', false, 0),
           ('d1', 2, '2026-11-02', false, 0)$$,
  'R-14: lo prestado y abonado antes del primer ingreso no pasa por la caja (fecha del ciclo: desembolso vigente o su evento)'
);
select is(
  (select v.en_caja from public.ciclos_caja v join nuevo_prestamo n on n.id = v.prestamo_id),
  true, 'R-14: un préstamo desembolsado desde el día del primer ingreso sale de la caja'
);
reset role;

insert into public.abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-0000000000a1', 1, 108400, '2026-12-02');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000041", "role": "authenticated"}';
select results_eq(
  $$select abonado, abonado_en_caja from public.ciclos_caja
    where prestamo_id::text like '00000000-0000-4000-9000-%' and right(prestamo_id::text, 2) = 'a1'$$,
  $$values (542000::bigint, 108400::bigint)$$,
  'R-14: un abono desde el día del primer ingreso entra a la caja; los de antes no'
);
-- Un ingreso con fecha anterior adelanta el inicio de la caja.
insert into public.movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000, '2026-10-01');
select results_eq(
  $$select right(prestamo_id::text, 2), ciclo, en_caja, abonado_en_caja
    from public.ciclos_caja
    where prestamo_id::text like '00000000-0000-4000-9000-%' and right(prestamo_id::text, 2) in ('b1', 'c2', 'd1') order by 1, 2$$,
  $$values ('b1', 1, true, 150000::bigint),
           ('c2', 1, false, 1066800),
           ('d1', 1, true, 160000),
           ('d1', 2, true, 247500)$$,
  'R-14: con un ingreso más viejo la caja empieza antes y cuenta lo de esa fecha en adelante'
);
-- Un retiro más viejo no abre la caja: solo los ingresos la abren.
insert into public.movimientos_caja (tipo, valor, fecha) values ('retiro', 1000, '2026-09-01');
select is(
  (select en_caja from public.ciclos_caja where prestamo_id::text like '00000000-0000-4000-9000-%' and right(prestamo_id::text, 2) = 'c2'),
  false, 'R-14: un retiro con fecha más vieja no cambia el inicio de la caja'
);
reset role;

select * from finish();
rollback;
