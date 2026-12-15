-- Probador T-24 (R-06, R-15, R-16): más casos del interés del trabajador que pasa al ciclo nuevo al
-- renovar. Abonos después de renovar, el ciclo viejo cerrado, lo que lee el trabajador, dos
-- renovaciones deshechas una a una, el dueño con todo el interés, el redondeo de un abono de 1 peso
-- y las restricciones de la columna.
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Las fechas salen de hoy en Colombia, como en las funciones.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000b91', 'admin.arrastre.casos@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000b92', 'trabajador.arrastre.casos@ejemplo.test');
insert into trabajadores (id, nombre, telefono, activo) values
  ('00000000-0000-4000-b000-000000000b91', 'Trabajador Casos', '3100000291', true);
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000b91', 'Administrador Casos', 'admin', null),
  ('00000000-0000-4000-a000-000000000b92', 'Trabajador Casos', 'cobrador',
   '00000000-0000-4000-b000-000000000b91');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-8000-000000000b91', '8100000291', 'Cliente Casos', '3000000291', 'Calle 1',
   'Centro', '00000000-0000-4000-b000-000000000b91');

-- La caja abre antes de todo: los abonos de estas pruebas entran a la caja.
insert into movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000000, (select d from hoy) - 30);

-- Todos de 300.000 al 20 % a 1 mes semanal: total 360.000 en 4 cuotas de 90.000.
-- B1, B2 y B4: del trabajador con el dueño al 10 % (30.000 del trabajador). B3: el dueño al 20 %
-- (todo el interés es del dueño, 0 del trabajador).
insert into prestamos (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
select ('00000000-0000-4000-9000-000000000b0' || n)::uuid, '00000000-0000-4000-8000-000000000b91',
  1, 300000, 1, 'semanal', 2000, 60000, 360000, 4, 90000, 90000, (select d from hoy) - 20,
  '00000000-0000-4000-b000-000000000b91', case when n = 3 then 2000 else 1000 end
from generate_series(1, 4) as n;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select p.id, 1, n, (select d from hoy) - 20 + 7 * n, 90000
from prestamos p, generate_series(1, 4) as n
where p.cliente_id = '00000000-0000-4000-8000-000000000b91';
insert into eventos (prestamo_id, tipo, datos)
select id, 'creacion', jsonb_build_object('capital', capital, 'desembolso', desembolso,
  'interes_trabajador', interes - interes_dueno)
from prestamos where cliente_id = '00000000-0000-4000-8000-000000000b91';
-- B1 y B3 pagaron 180.000; B4 pagó 1 peso; B2 no ha pagado nada.
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-000000000b01', 1, 180000, (select d from hoy) - 5),
  ('00000000-0000-4000-9000-000000000b03', 1, 180000, (select d from hoy) - 5),
  ('00000000-0000-4000-9000-000000000b04', 1, 1, (select d from hoy) - 5);

-- Restricciones de la columna ---------------------------------------------------------------------
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso, interes_trabajador_arrastrado)
    values ('00000000-0000-4000-8000-000000000b91', 100000, 1, 'mensual', 1000, 10000, 110000, 1,
      110000, 110000, (select d from hoy), 1)$$,
  '23514', null, 'R-15: no se crea un préstamo del dueño con interés de trabajador arrastrado');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000b91", "role": "authenticated"}';

-- B1: abonar después de renovar con arrastre ------------------------------------------------------
-- El ejemplo del responsable: debe 180.000 (15.000 del trabajador) + 120.000 → 300.000 → 360.000,
-- del trabajador 30.000 + 15.000 = 45.000.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000b01', 120000, 1, 'semanal', 2000, 1000,
    180000, 360000),
  '{"ciclo": 2, "capital": 300000, "total": 360000}'::jsonb,
  'R-06: se renueva B1 (debe 180.000 + 120.000)');
select throws_ok(
  format('select anular_abono(%L, %L)',
    (select id from abonos where prestamo_id = '00000000-0000-4000-9000-000000000b01' and ciclo = 1),
    'fue un error'),
  'PR001', 'Solo se anulan abonos del ciclo vigente del préstamo.',
  'R-04: tras renovar, el abono del ciclo viejo ya no se anula (el arrastre quedó calculado con él)');
select lives_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000b01', 180000, (select d from hoy))$$,
  'R-04: se abona la mitad del ciclo renovado');
-- Del dueño floor(180.000 × 315.000 / 360.000) = 157.500; del trabajador 22.500.
select results_eq(
  $$select ciclo, total, abonado, abonado_en_caja, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000b01' order by ciclo$$,
  $$values (1, 360000::bigint, 180000::bigint, 180000::bigint, 30000::bigint),
           (2, 360000::bigint, 180000::bigint, 180000::bigint, 45000::bigint)$$,
  'R-15: después del abono, la caja sigue viendo 45.000 del trabajador en el ciclo nuevo');
select throws_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000b01', 'fue un error')$$,
  'PR001', null, 'R-06: con abonos en el ciclo nuevo no se deshace la renovación');

-- Lo que lee el trabajador ------------------------------------------------------------------------
create temp table cuentas_casos as select null::jsonb as j;
grant all on cuentas_casos to authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000b92", "role": "authenticated"}';
update cuentas_casos set j = cuentas_del_trabajador();
select results_eq(
  $$select (c ->> 'ciclo')::integer, (c ->> 'abonado')::bigint, (c ->> 'interes_trabajador')::bigint
    from cuentas_casos, jsonb_array_elements(j -> 'ciclos') c
    where c ->> 'prestamo_id' = '00000000-0000-4000-9000-000000000b01' order by 1$$,
  $$values (1, 180000::bigint, 30000::bigint), (2, 180000::bigint, 45000::bigint)$$,
  'R-16: "Mi ganancia" del trabajador lee 45.000 suyos en el ciclo renovado');
-- "Mis clientes" (src/lib/servidor/area-trabajador.ts) lee estas columnas directo de prestamos.
select results_eq(
  $$select interes, interes_dueno, interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000b01'$$,
  $$values (60000::bigint, 30000::bigint, 15000::bigint)$$,
  'R-16: el trabajador lee el interés arrastrado de su préstamo');
update prestamos set interes_trabajador_arrastrado = 0
where id = '00000000-0000-4000-9000-000000000b01';
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000b91", "role": "authenticated"}';
select is(
  (select interes_trabajador_arrastrado from prestamos where id = '00000000-0000-4000-9000-000000000b01'),
  15000::bigint, 'R-12: el trabajador no puede cambiar el interés arrastrado');

-- Se paga el resto: el préstamo se cierra y el ciclo conserva sus 45.000.
select is(
  (registrar_abono('00000000-0000-4000-9000-000000000b01', 180000, (select d from hoy)) ->> 'pagado')::boolean,
  true, 'R-04: se paga el resto del ciclo renovado');
select results_eq(
  $$select estado::text, ciclo, abonado, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000b01' order by ciclo$$,
  $$values ('pagado', 1, 180000::bigint, 30000::bigint), ('pagado', 2, 360000::bigint, 45000::bigint)$$,
  'R-15: pagado, el ciclo nuevo sigue con 45.000 del trabajador');

-- B2: dos renovaciones sin abonos, deshechas una a una ---------------------------------------------
-- Ciclo 1 sin abonos: sus 30.000 pasan completos. 360.000 + 40.000 = 400.000 → 480.000; del dueño
-- 40.000, del trabajador 40.000 + 30.000 = 70.000.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000b02', 40000, 1, 'semanal', 2000, 1000,
    360000, 480000),
  '{"ciclo": 2, "capital": 400000, "total": 480000}'::jsonb,
  'R-06: B2 se renueva sin haber abonado');
select is(
  (select interes_trabajador_arrastrado from prestamos where id = '00000000-0000-4000-9000-000000000b02'),
  30000::bigint, 'R-15: sin abonos, todo su interés pasa al ciclo nuevo');
-- Ciclo 2 sin abonos: sus 70.000 pasan. 480.000 + 20.000 = 500.000 → 600.000; del dueño 50.000, del
-- trabajador 50.000 + 70.000 = 120.000.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000b02', 20000, 1, 'semanal', 2000, 1000,
    480000, 600000),
  '{"ciclo": 3, "capital": 500000, "total": 600000}'::jsonb,
  'R-06: B2 se renueva otra vez');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000b02' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 70000::bigint), (3, 120000::bigint)$$,
  'R-15: cada renovación arrastra todo lo pendiente del ciclo anterior (30.000, 70.000)');
select is(
  (select interes_trabajador_arrastrado from prestamos where id = '00000000-0000-4000-9000-000000000b02'),
  70000::bigint, 'R-15: el ciclo 3 trae 70.000 arrastrados');
select lives_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000b02', 'fue un error')$$,
  'R-06: se deshace la segunda renovación de B2');
select results_eq(
  $$select ciclo, capital, interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000b02'$$,
  $$values (2, 400000::bigint, 30000::bigint)$$,
  'R-06: B2 vuelve al ciclo 2 con sus 30.000 arrastrados');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000b02' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 70000::bigint)$$,
  'R-15: la caja ya no ve el ciclo 3 y el 2 sigue con 70.000');
select lives_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000b02', 'también fue un error')$$,
  'R-06: se deshace también la primera renovación de B2');
select results_eq(
  $$select ciclo, capital, interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000b02'$$,
  $$values (1, 300000::bigint, 0::bigint)$$,
  'R-06: B2 vuelve al ciclo 1 sin arrastre');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000b02' order by ciclo$$,
  $$values (1, 30000::bigint)$$,
  'R-15: la caja ve solo el ciclo 1 con sus 30.000');
-- Se vuelve a renovar igual que la primera vez: da lo mismo.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000b02', 40000, 1, 'semanal', 2000, 1000,
    360000, 480000),
  '{"ciclo": 2, "capital": 400000, "total": 480000}'::jsonb,
  'R-06: B2 se renueva de nuevo después de deshacer');
select is(
  (select interes_trabajador_arrastrado from prestamos where id = '00000000-0000-4000-9000-000000000b02'),
  30000::bigint, 'R-15: renovar de nuevo arrastra lo mismo (30.000)');

-- B3: el dueño se queda con todo el interés ------------------------------------------------------
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000b03', 120000, 1, 'semanal', 2000, 2000,
    180000, 360000),
  '{"ciclo": 2, "capital": 300000, "total": 360000}'::jsonb,
  'R-06: se renueva un préstamo de trabajador en el que el dueño cobra todo el interés');
select results_eq(
  $$select p.interes_trabajador_arrastrado, c.interes_trabajador
    from prestamos p join ciclos_caja c on c.prestamo_id = p.id and c.ciclo = p.ciclo
    where p.id = '00000000-0000-4000-9000-000000000b03'$$,
  $$values (0::bigint, 0::bigint)$$,
  'R-15: sin interés del trabajador no hay nada que arrastrar');

-- B4: un abono de 1 peso --------------------------------------------------------------------------
-- Del dueño floor(1 × 330.000 / 360.000) = 0; el peso es del trabajador y le quedan 29.999.
-- Debe 359.999 + 1 = 360.000 → 432.000; del dueño 36.000, del trabajador 36.000 + 29.999 = 65.999.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000b04', 1, 1, 'semanal', 2000, 1000,
    359999, 432000),
  '{"ciclo": 2, "capital": 360000, "total": 432000}'::jsonb,
  'R-06: se renueva B4 entregando 1 peso');
select results_eq(
  $$select p.interes_trabajador_arrastrado, c.interes_trabajador
    from prestamos p join ciclos_caja c on c.prestamo_id = p.id and c.ciclo = p.ciclo
    where p.id = '00000000-0000-4000-9000-000000000b04'$$,
  $$values (29999::bigint, 65999::bigint)$$,
  'R-15: con 1 peso abonado arrastra 29.999 (la parte del dueño redondea hacia abajo)');

-- Un préstamo con arrastre no puede quedar del dueño ----------------------------------------------
reset role;
select throws_ok(
  $$update prestamos set trabajador_id = null, tasa_dueno = null
    where id = '00000000-0000-4000-9000-000000000b04'$$,
  '23514',
  'new row for relation "prestamos" violates check constraint "prestamos_arrastrado_con_trabajador"',
  'R-15: un préstamo con interés arrastrado no se pasa al dueño');
select is(
  (select interes_trabajador_arrastrado from prestamos where id = '00000000-0000-4000-9000-000000000b04'),
  29999::bigint, 'R-15: el préstamo sigue del trabajador con su arrastre');
select is(
  (select count(*)::integer from eventos
   where prestamo_id = '00000000-0000-4000-9000-000000000b02' and tipo = 'anulacion'
     and datos ->> 'objeto' = 'renovacion'),
  2, 'R-06: las dos renovaciones deshechas de B2 quedan en el historial');

select * from finish();
rollback;
