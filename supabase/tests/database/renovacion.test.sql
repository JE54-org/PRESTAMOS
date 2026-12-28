-- Pruebas de renovar un préstamo y deshacer la renovación (T-04; R-06, R-12, R-14, R-15).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Las fechas salen de hoy en Colombia, como en las funciones.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(44);

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000081', 'admin.renovar@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000082', 'sin.rol.renovar@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000081', 'Administrador de prueba', 'admin');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio) values
  ('00000000-0000-4000-8000-000000000081', '8100000081', 'Cliente Renovar', '3000000081', 'Calle 81', 'Centro');
insert into trabajadores (id, nombre, telefono, activo) values
  ('00000000-0000-4000-b000-000000000081', 'Trabajador Renovar', '3100000081', true),
  ('00000000-0000-4000-b000-000000000082', 'Trabajador Inactivo Renovar', '3100000082', false);

-- P1, P2, P3: 300.000 al 10 % en 4 cuotas semanales de 82.500 (total 330.000), hace 20 días.
-- P3 queda pagado. P4: de un trabajador (cliente 20 %, dueño 10 %): 300.000 → 360.000.
-- P5: de un trabajador inactivo. P6: con una renovación vieja sin los datos para deshacerla.
insert into prestamos (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso)
select ('00000000-0000-4000-9000-0000000008' || s)::uuid, '00000000-0000-4000-8000-000000000081', 1,
  300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, (select d from hoy) - 20
from unnest(array['01', '02', '03', '06']) as s;
insert into prestamos (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
values
  ('00000000-0000-4000-9000-000000000804', '00000000-0000-4000-8000-000000000081', 1, 300000, 1,
   'semanal', 2000, 60000, 360000, 4, 90000, 90000, (select d from hoy) - 20,
   '00000000-0000-4000-b000-000000000081', 1000),
  ('00000000-0000-4000-9000-000000000805', '00000000-0000-4000-8000-000000000081', 1, 300000, 1,
   'semanal', 2000, 60000, 360000, 4, 90000, 90000, (select d from hoy) - 20,
   '00000000-0000-4000-b000-000000000082', 1000);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-9000-0000000008' || s)::uuid, 1, n, (select d from hoy) - 20 + 7 * n, 82500
from unnest(array['01', '02', '03', '06']) as s, generate_series(1, 4) as n;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-9000-0000000008' || s)::uuid, 1, n, (select d from hoy) - 20 + 7 * n, 90000
from unnest(array['04', '05']) as s, generate_series(1, 4) as n;
-- Evento de creación como el de crear_prestamo: la vista ciclos_caja lo lee para el ciclo 1 cuando
-- el préstamo ya va en otro ciclo.
insert into eventos (prestamo_id, tipo, datos)
select id, 'creacion', jsonb_build_object('capital', capital, 'desembolso', desembolso,
  'interes_trabajador', interes - interes_dueno)
from prestamos where cliente_id = '00000000-0000-4000-8000-000000000081';
-- P1 tiene abonado 160.000: saldo 170.000 (el caso de referencia E-01). P3 está pagado.
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-000000000801', 1, 160000, (select d from hoy) - 5),
  ('00000000-0000-4000-9000-000000000803', 1, 330000, (select d from hoy) - 5);
update prestamos set estado = 'pagado' where id = '00000000-0000-4000-9000-000000000803';
-- P6: ciclo 2 cargado a mano, con un evento como el del seed (sin "anterior").
update prestamos set ciclo = 2, desembolso = (select d from hoy) - 2
where id = '00000000-0000-4000-9000-000000000806';
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select '00000000-0000-4000-9000-000000000806', 2, n, (select d from hoy) - 2 + 7 * n, 82500
from generate_series(1, 4) as n;
insert into eventos (prestamo_id, tipo, datos) values
  ('00000000-0000-4000-9000-000000000806', 'renovacion',
   jsonb_build_object('ciclo', 2, 'saldo_anterior', 170000, 'entregado', 130000,
     'capital_nuevo', 300000, 'desembolso', (select d from hoy) - 2));

-- Permisos ---------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon',
  'public.renovar_prestamo(uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint, date)',
  'execute'), 'R-12: sin sesión no se renueva');
select ok(not has_function_privilege('anon', 'public.anular_renovacion(uuid, text)', 'execute'),
  'R-12: sin sesión no se deshace una renovación');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000082", "role": "authenticated"}';
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000801', 130000, 1, 'semanal', 1000,
    null, 170000, 330000)$$,
  '42501', null, 'R-12: sin rol de administrador no se renueva');
select throws_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000806', 'fue un error')$$,
  '42501', null, 'R-12: sin rol de administrador no se deshace una renovación');
reset role;

-- Administrador: el caso de referencia ------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000081", "role": "authenticated"}';

select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000801', 130000, 1, 'semanal', 1000, null,
    170000, 330000),
  '{"ciclo": 2, "capital": 300000, "total": 330000}'::jsonb,
  'R-06 (E-01): saldo 170.000 + 130.000 entregados = capital 300.000 y total 330.000');
select results_eq(
  $$select ciclo, capital, total, numero_cuotas, valor_cuota, ultima_cuota, desembolso, estado::text
    from prestamos where id = '00000000-0000-4000-9000-000000000801'$$,
  $$values (2, 300000::bigint, 330000::bigint, 4, 82500::bigint, 82500::bigint, (select d from hoy), 'activo')$$,
  'R-06: el préstamo pasa al ciclo 2 con el cálculo del motor y fecha de hoy');
select results_eq(
  $$select numero, vence, valor from cuotas
    where prestamo_id = '00000000-0000-4000-9000-000000000801' and ciclo = 2 order by numero$$,
  $$select n, (select d from hoy) + 7 * n, 82500::bigint from generate_series(1, 4) as n$$,
  'R-03: las cuotas del ciclo nuevo vencen cada 7 días desde hoy');
select is(
  (select count(*)::integer from cuotas
   where prestamo_id = '00000000-0000-4000-9000-000000000801' and ciclo = 1),
  4, 'R-06: las cuotas del ciclo anterior quedan como historial');
select results_eq(
  $$select (datos->>'ciclo')::integer, (datos->>'saldo_anterior')::bigint,
      (datos->>'entregado')::bigint, (datos->>'capital_nuevo')::bigint,
      (datos->>'desembolso')::date, (datos->'anterior'->>'ciclo')::integer,
      (datos->'anterior'->>'desembolso')::date, registrado_por::text
    from eventos where prestamo_id = '00000000-0000-4000-9000-000000000801' and tipo = 'renovacion'$$,
  $$values (2, 170000::bigint, 130000::bigint, 300000::bigint, (select d from hoy), 1,
      (select d from hoy) - 20, '00000000-0000-4000-a000-000000000081')$$,
  'R-06: el evento guarda saldo, entregado, capital nuevo, fecha y el ciclo anterior');
select results_eq(
  $$select ciclo, total, abonado, entregado, desembolso from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000801' order by ciclo$$,
  $$values (1, 330000::bigint, 160000::bigint, 300000::bigint, (select d from hoy) - 20),
           (2, 330000::bigint, 0::bigint, 130000::bigint, (select d from hoy))$$,
  'R-14: la caja ve lo entregado en la renovación, con su fecha');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000801', 1000, (select d from hoy) - 1)$$,
  'PR001', null, 'R-06: después de renovar no entra un abono con fecha anterior a la renovación');

-- Lo que no se puede renovar ---------------------------------------------------------------------
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000803', 100000, 1, 'semanal', 1000,
    null, 0, 110000)$$,
  'PR001', null, 'R-06: un préstamo pagado no se renueva (es un préstamo nuevo)');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000802', 0, 1, 'semanal', 1000,
    null, 330000, 363000)$$,
  'PR001', 'Para renovar hay que entregarle dinero nuevo.',
  'R-06: sin dinero nuevo no se renueva');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000802', 100000, 1, 'semanal', 1000,
    null, 300000, 473000)$$,
  'PR001', null, 'R-06: si el saldo cambió desde la pantalla, no guarda nada');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000802', 100000, 1, 'semanal', 1000,
    null, 330000, 400000)$$,
  'PR001', null, 'R-06: si el total no es el de la pantalla, no guarda nada');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000802', 9700000, 1, 'semanal', 1000,
    null, 330000, 11033000)$$,
  'PR001', null, 'R-02: el capital nuevo no pasa del máximo de 10.000.000');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000802', 100000, 1, 'semanal', 1000,
    1000, 330000, 473000)$$,
  'PR001', null, 'R-15: un préstamo del dueño no lleva interés de trabajador');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000802', 100000, 13, 'semanal', 1000,
    null, 330000, 473000)$$,
  'PR001', null, 'R-02: el plazo es de 1 a 12 meses');
select is(
  (select ciclo from prestamos where id = '00000000-0000-4000-9000-000000000802'), 1,
  'R-06: un intento rechazado no deja el préstamo a medias');

-- Otras frecuencias ------------------------------------------------------------------------------
-- P2: saldo 330.000 + 70.000 = 400.000 a 2 meses mensual al 10 % → 480.000 en 2 cuotas de 240.000.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000802', 70000, 2, 'mensual', 1000, null,
    330000, 480000),
  '{"ciclo": 2, "capital": 400000, "total": 480000}'::jsonb,
  'R-06: renovación mensual a 2 meses');
select results_eq(
  $$select numero, vence, valor from cuotas
    where prestamo_id = '00000000-0000-4000-9000-000000000802' and ciclo = 2 order by numero$$,
  $$select n, ((select d from hoy) + make_interval(months => n))::date, 240000::bigint
    from generate_series(1, 2) as n$$,
  'R-03: la cuota mensual vence el mismo día de cada mes');

-- Dos renovaciones seguidas: deshacer solo quita la del ciclo vigente (3 → 2), no salta al ciclo 1.
-- P2: saldo 480.000 + 20.000 = 500.000 a 1 mes semanal al 10 % → 550.000.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000802', 20000, 1, 'semanal', 1000, null,
    480000, 550000),
  '{"ciclo": 3, "capital": 500000, "total": 550000}'::jsonb,
  'R-06: un préstamo renovado se vuelve a renovar (ciclo 3)');
select is(
  anular_renovacion('00000000-0000-4000-9000-000000000802', 'Era la de otro cliente'),
  '{"ciclo": 2}'::jsonb, 'R-06: deshacer solo quita la renovación del ciclo vigente');
select results_eq(
  $$select p.ciclo, p.capital, p.total, p.frecuencia::text,
      (select count(*)::integer from cuotas c where c.prestamo_id = p.id and c.ciclo = 2),
      (select count(*)::integer from cuotas c where c.prestamo_id = p.id and c.ciclo = 3)
    from prestamos p where p.id = '00000000-0000-4000-9000-000000000802'$$,
  $$values (2, 400000::bigint, 480000::bigint, 'mensual', 2, 0)$$,
  'R-06: vuelve al ciclo 2 con sus datos y sus cuotas, no al ciclo 1');

-- Préstamo de un trabajador ----------------------------------------------------------------------
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000804', 40000, 1, 'quincenal', 2000,
    2500, 360000, 480000)$$,
  'PR001', null, 'R-15: tu interés no puede ser mayor que el del cliente');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000804', 40000, 1, 'quincenal', 2000,
    null, 360000, 480000)$$,
  'PR001', null, 'R-15: el préstamo de un trabajador lleva el interés del dueño');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000000805', 40000, 1, 'quincenal', 2000,
    1000, 360000, 480000)$$,
  'PR001', null, 'R-15: no se renueva el préstamo de un trabajador inactivo');
-- P4: 360.000 + 40.000 = 400.000 a 1 mes quincenal al 20 % → 480.000; el dueño gana 40.000 y el
-- trabajador 40.000 + los 30.000 de su interés que el cliente no había pagado (T-24).
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000804', 40000, 1, 'quincenal', 2000, 1000,
    360000, 480000),
  '{"ciclo": 2, "capital": 400000, "total": 480000}'::jsonb,
  'R-06: renovación del préstamo de un trabajador');
select results_eq(
  $$select trabajador_id::text, tasa_dueno, interes_dueno from prestamos
    where id = '00000000-0000-4000-9000-000000000804'$$,
  $$values ('00000000-0000-4000-b000-000000000081', 1000, 40000::bigint)$$,
  'R-15: sigue siendo del trabajador y la base recalcula la parte del dueño');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000804' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 70000::bigint)$$,
  'R-15: cada ciclo conserva el interés de su trabajador (T-24: el ciclo 2 trae los 30.000 sin pagar)');
select results_eq(
  $$select vence from cuotas
    where prestamo_id = '00000000-0000-4000-9000-000000000804' and ciclo = 2 order by numero$$,
  $$values ((select d from hoy) + 15), ((select d from hoy) + 30)$$,
  'R-03: la cuota quincenal vence cada 15 días');

-- Deshacer una renovación ------------------------------------------------------------------------
select throws_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000801', 'x')$$,
  'PR001', null, 'R-06: deshacer pide un motivo');
select throws_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000806', 'fue un error')$$,
  'PR001', 'Esta renovación se cargó sin los datos para deshacerla.',
  'R-06: una renovación sin la copia del ciclo anterior no se deshace');
select throws_ok(
  $$update prestamos set ciclo = 1 where id = '00000000-0000-4000-9000-000000000801'$$,
  '23514', null, 'R-06: el ciclo no baja por fuera de anular_renovacion');
select is(
  anular_renovacion('00000000-0000-4000-9000-000000000801', 'Me equivoqué de cliente'),
  '{"ciclo": 1}'::jsonb, 'R-06: el administrador deshace la renovación');
select results_eq(
  $$select ciclo, capital, total, desembolso from prestamos
    where id = '00000000-0000-4000-9000-000000000801'$$,
  $$values (1, 300000::bigint, 330000::bigint, (select d from hoy) - 20)$$,
  'R-06: el préstamo vuelve al ciclo anterior con sus datos');
select is(
  (select count(*)::integer from cuotas
   where prestamo_id = '00000000-0000-4000-9000-000000000801' and ciclo = 2),
  0, 'R-06: las cuotas de la renovación deshecha se borran');
select results_eq(
  $$select (datos->>'objeto'), (datos->>'ciclo')::integer, (datos->'renovacion'->>'entregado')::bigint,
      datos->>'motivo'
    from eventos where prestamo_id = '00000000-0000-4000-9000-000000000801' and tipo = 'anulacion'$$,
  $$values ('renovacion', 2, 130000::bigint, 'Me equivoqué de cliente')$$,
  'R-06: la renovación deshecha queda en el historial con su motivo');
select results_eq(
  $$select ciclo, total - abonado from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000801'$$,
  $$values (1, 170000::bigint)$$,
  'R-14: la caja ya no ve lo entregado y el saldo vuelve a 170.000');
select throws_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000801', 'otra vez')$$,
  'PR001', null, 'R-06: un préstamo sin renovaciones no tiene qué deshacer');

-- Se vuelve a renovar: la caja toma la renovación nueva, no la deshecha.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000000801', 30000, 1, 'semanal', 1000, null,
    170000, 220000),
  '{"ciclo": 2, "capital": 200000, "total": 220000}'::jsonb,
  'R-06: después de deshacerla se puede renovar otra vez');
select results_eq(
  $$select entregado from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000000801' and ciclo = 2$$,
  $$values (30000::bigint)$$,
  'R-14: la caja ve lo entregado en la renovación nueva');

-- Con abonos en el ciclo nuevo ya no se deshace.
select lives_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000801', 50000, (select d from hoy))$$,
  'R-04: se abona a la renovación');
select throws_ok(
  $$select anular_renovacion('00000000-0000-4000-9000-000000000801', 'fue un error')$$,
  'PR001', 'La renovación ya tiene abonos: anúlalos primero si fueron un error.',
  'R-06: una renovación con abonos no se deshace');
reset role;

select * from finish();
rollback;
