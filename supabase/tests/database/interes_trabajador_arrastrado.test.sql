-- Pruebas del interés del trabajador que pasa al ciclo nuevo al renovar (T-24; R-06, R-15).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Las fechas salen de hoy en Colombia, como en las funciones.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000091', 'admin.arrastre@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000091', 'Administrador de prueba', 'admin');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio) values
  ('00000000-0000-4000-8000-000000000091', '8100000091', 'Cliente Arrastre', '3000000091', 'Calle 91', 'Centro');
insert into trabajadores (id, nombre, telefono, activo) values
  ('00000000-0000-4000-b000-000000000091', 'Trabajador Arrastre', '3100000091', true);

-- A1 (el ejemplo del responsable) y A2 (redondeo): de un trabajador, 300.000 al 20 % con el dueño
-- al 10 %, a 1 mes semanal: total 360.000 en 4 cuotas de 90.000; del trabajador 30.000.
-- A3: del dueño, 300.000 al 10 %: total 330.000 en 4 cuotas de 82.500.
insert into prestamos (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
values
  ('00000000-0000-4000-9000-000000000a01', '00000000-0000-4000-8000-000000000091', 1, 300000, 1,
   'semanal', 2000, 60000, 360000, 4, 90000, 90000, (select d from hoy) - 20,
   '00000000-0000-4000-b000-000000000091', 1000),
  ('00000000-0000-4000-9000-000000000a02', '00000000-0000-4000-8000-000000000091', 1, 300000, 1,
   'semanal', 2000, 60000, 360000, 4, 90000, 90000, (select d from hoy) - 20,
   '00000000-0000-4000-b000-000000000091', 1000),
  ('00000000-0000-4000-9000-000000000a03', '00000000-0000-4000-8000-000000000091', 1, 300000, 1,
   'semanal', 1000, 30000, 330000, 4, 82500, 82500, (select d from hoy) - 20, null, null);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select p.id, 1, n, (select d from hoy) - 20 + 7 * n, p.valor_cuota
from prestamos p, generate_series(1, 4) as n
where p.cliente_id = '00000000-0000-4000-8000-000000000091';
insert into eventos (prestamo_id, tipo, datos)
select id, 'creacion', jsonb_build_object('capital', capital, 'desembolso', desembolso,
  'interes_trabajador', interes - interes_dueno)
from prestamos where cliente_id = '00000000-0000-4000-8000-000000000091';
-- A1 pagó 180.000 (15.000 del trabajador); A2 pagó 100.001, que no reparte exacto; A3 pagó 160.000.
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-000000000a01', 1, 180000, (select d from hoy) - 5),
  ('00000000-0000-4000-9000-000000000a02', 1, 100001, (select d from hoy) - 5),
  ('00000000-0000-4000-9000-000000000a03', 1, 160000, (select d from hoy) - 5);

-- Restricciones de la columna ---------------------------------------------------------------------
select is(
  (select interes_trabajador_arrastrado from prestamos where id = '00000000-0000-4000-9000-000000000a01'),
  0::bigint, 'R-15: un préstamo nuevo no trae interés arrastrado');
select throws_ok(
  $$update prestamos set interes_trabajador_arrastrado = 5000
    where id = '00000000-0000-4000-9000-000000000a03'$$,
  '23514', null, 'R-15: un préstamo del dueño no lleva interés de trabajador arrastrado');
select throws_ok(
  $$update prestamos set interes_trabajador_arrastrado = -1
    where id = '00000000-0000-4000-9000-000000000a01'$$,
  '23514', null, 'R-15: el interés arrastrado no es negativo');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000091", "role": "authenticated"}';

-- El ejemplo del responsable ----------------------------------------------------------------------
-- Debe 180.000 (15.000 son del trabajador) + 120.000 = 300.000 al 20 %/10 %: interés 60.000, del
-- dueño 30.000, del trabajador 30.000 + 15.000 = 45.000.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000a01', 120000, 1, 'semanal', 2000, 1000,
    180000, 360000),
  '{"ciclo": 2, "capital": 300000, "total": 360000}'::jsonb,
  'R-06: renovación del ejemplo (debe 180.000 + 120.000)');
select results_eq(
  $$select interes_dueno, interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000a01'$$,
  $$values (30000::bigint, 15000::bigint)$$,
  'R-15: los 15.000 pendientes del trabajador pasan al ciclo nuevo');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000a01' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 45000::bigint)$$,
  'R-15: la caja ve 45.000 del trabajador en el ciclo nuevo (30.000 + 15.000)');
select results_eq(
  $$select (datos->>'interes_trabajador')::bigint, (datos->>'interes_trabajador_arrastrado')::bigint,
      (datos->'anterior'->>'interes_trabajador_arrastrado')::bigint
    from eventos where prestamo_id = '00000000-0000-4000-9000-000000000a01' and tipo = 'renovacion'$$,
  $$values (45000::bigint, 15000::bigint, 0::bigint)$$,
  'R-15: el evento guarda el interés del trabajador con el arrastre y el arrastre del ciclo viejo');

-- Segunda renovación: el arrastre del ciclo vigente cuenta en su interés del trabajador (45.000).
-- Abona 100.000: del dueño floor(100.000 × 315.000 / 360.000) = 87.500, del trabajador 12.500;
-- quedan 32.500 suyos. Debe 260.000 + 40.000 = 300.000 → del trabajador 30.000 + 32.500.
select lives_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000a01', 100000, (select d from hoy))$$,
  'R-04: se abona al ciclo renovado');
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000a01', 40000, 1, 'semanal', 2000, 1000,
    260000, 360000),
  '{"ciclo": 3, "capital": 300000, "total": 360000}'::jsonb,
  'R-06: se renueva otra vez');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000a01' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 45000::bigint), (3, 62500::bigint)$$,
  'R-15: el pendiente de un ciclo que ya traía arrastre también pasa (30.000 + 32.500)');
select is(
  (select (datos->'anterior'->>'interes_trabajador_arrastrado')::bigint from eventos
   where prestamo_id = '00000000-0000-4000-9000-000000000a01' and tipo = 'renovacion'
     and (datos->>'ciclo')::integer = 3),
  15000::bigint, 'R-06: el evento guarda el arrastre del ciclo anterior para deshacerla');

-- Deshacer devuelve el arrastre del ciclo anterior ------------------------------------------------
select lives_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000a01', 'fue un error')$$,
  'R-06: se deshace la segunda renovación');
select results_eq(
  $$select ciclo, interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000a01'$$,
  $$values (2, 15000::bigint)$$,
  'R-06: el préstamo vuelve al ciclo 2 con sus 15.000 arrastrados');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000a01' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 45000::bigint)$$,
  'R-15: la caja vuelve a ver 45.000 del trabajador en el ciclo 2');

-- Redondeo: 100.001 abonados de 360.000. Del dueño floor(100.001 × 330.000 / 360.000) = 91.667; del
-- trabajador 8.334; quedan 21.666 suyos. Debe 259.999 + 99.999 = 359.998 al 20 %/10 %: interés
-- 72.000, del dueño 36.000, del trabajador 36.000 + 21.666 = 57.666.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000a02', 99999, 1, 'semanal', 2000, 1000,
    259999, 431998),
  '{"ciclo": 2, "capital": 359998, "total": 431998}'::jsonb,
  'R-06: renovación con un abono que no reparte exacto');
select results_eq(
  $$select interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000a02'$$,
  $$values (21666::bigint)$$,
  'R-15: el arrastre redondea como el reparto (la parte del dueño hacia abajo)');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000a02' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 57666::bigint)$$,
  'R-15: la caja ve 57.666 del trabajador en el ciclo nuevo');

-- Préstamo del dueño: no hay nada que arrastrar ---------------------------------------------------
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000a03', 130000, 1, 'semanal', 1000, null,
    170000, 330000),
  '{"ciclo": 2, "capital": 300000, "total": 330000}'::jsonb,
  'R-06: renovación de un préstamo del dueño');
select results_eq(
  $$select interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000a03'$$,
  $$values (0::bigint)$$,
  'R-15: un préstamo del dueño queda sin interés arrastrado');
select results_eq(
  $$select (datos->>'interes_trabajador')::bigint, (datos->>'interes_trabajador_arrastrado')::bigint
    from eventos where prestamo_id = '00000000-0000-4000-9000-000000000a03' and tipo = 'renovacion'$$,
  $$values (0::bigint, 0::bigint)$$,
  'R-15: el evento de un préstamo del dueño no tiene interés de trabajador');

-- Una renovación de antes de T-24 (sin el arrastre en "anterior") se deshace con 0.
reset role;
update eventos set datos = jsonb_set(datos, '{anterior}', (datos->'anterior') - 'interes_trabajador_arrastrado')
where prestamo_id = '00000000-0000-4000-9000-000000000a02' and tipo = 'renovacion';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000091", "role": "authenticated"}';
select lives_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000a02', 'fue un error')$$,
  'R-06: se deshace una renovación guardada sin el arrastre');
select results_eq(
  $$select ciclo, interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000000a02'$$,
  $$values (1, 0::bigint)$$,
  'R-06: sin el dato, el ciclo anterior vuelve sin arrastre');
reset role;

select * from finish();
rollback;
