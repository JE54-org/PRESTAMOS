-- Pruebas de los pagos que registra el trabajador y que el dueño aprueba (T-14b; R-16, R-04, R-12).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Las fechas salen de hoy en Colombia, como en las funciones.
-- Préstamos de las pruebas: 100.000 a 1 mes, quincenal, cliente al 20 % y dueño al 10 % → 120.000 en
-- 2 cuotas de 60.000; desembolso hace 20 días.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(76);

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

-- Datos: un administrador y dos trabajadores con su usuario ---------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-0000000e0001', 'admin.t14b@ejemplo.test'),
  ('00000000-0000-4000-a000-0000000e0002', 'pedro.t14b@ejemplo.test'),
  ('00000000-0000-4000-a000-0000000e0003', 'luisa.t14b@ejemplo.test');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-0000000e0001', 'Pedro T14b', '3001140001'),
  ('00000000-0000-4000-b000-0000000e0002', 'Luisa T14b', '3001140002');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-0000000e0001', 'Administrador T14b', 'admin', null),
  ('00000000-0000-4000-a000-0000000e0002', 'Pedro T14b', 'cobrador', '00000000-0000-4000-b000-0000000e0001'),
  ('00000000-0000-4000-a000-0000000e0003', 'Luisa T14b', 'cobrador', '00000000-0000-4000-b000-0000000e0002');

insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-c000-0000000e0001', '7140000001', 'Cliente de Pedro T14b', '3002240001', 'Calle 1', 'Centro', '00000000-0000-4000-b000-0000000e0001'),
  ('00000000-0000-4000-c000-0000000e0002', '7140000002', 'Cliente de Luisa T14b', '3002240002', 'Calle 2', 'Centro', '00000000-0000-4000-b000-0000000e0002');

-- P1, P3 y P4 de Pedro; P2 de Luisa. P3 ya está pagado.
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas,
  valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
select ('00000000-0000-4000-d000-0000000e000' || n)::uuid,
  case when n = 2 then '00000000-0000-4000-c000-0000000e0002'::uuid else '00000000-0000-4000-c000-0000000e0001'::uuid end,
  100000, 1, 'quincenal', 2000, 20000, 120000, 2, 60000, 60000, (select d from hoy) - 20,
  case when n = 2 then '00000000-0000-4000-b000-0000000e0002'::uuid else '00000000-0000-4000-b000-0000000e0001'::uuid end,
  1000
from generate_series(1, 4) as n;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-d000-0000000e000' || n)::uuid, 1, q, (select d from hoy) - 20 + 15 * q, 60000
from generate_series(1, 4) as n, generate_series(1, 2) as q;
update prestamos set estado = 'pagado' where id = '00000000-0000-4000-d000-0000000e0003';

-- La caja abrió hace 30 días: lo que se cobre desde entonces entra a la caja.
insert into movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000000, (select d from hoy) - 30);

-- Permisos ---------------------------------------------------------------------------------------
select ok(not has_table_privilege('anon', 'public.cobros_trabajador', 'select'),
  'R-12: sin sesión no se ven los pagos de los trabajadores');
select ok(not has_table_privilege('authenticated', 'public.cobros_trabajador', 'delete'),
  'R-16: nadie borra un pago registrado por la API');
select ok(not has_column_privilege('authenticated', 'public.cobros_trabajador', 'estado', 'insert'),
  'R-16: el estado de un pago nuevo lo pone la base');
select ok(not has_column_privilege('authenticated', 'public.cobros_trabajador', 'valor', 'update'),
  'R-16: el valor de un pago no se cambia después de registrarlo');
select ok(not has_any_column_privilege('authenticated', 'public.cobros_trabajador', 'update'),
  'R-16: nadie cambia un pago por la API (se aprueba o rechaza solo con las funciones)');
select ok(not has_function_privilege('anon', 'public.aprobar_cobro_trabajador(uuid)', 'execute'),
  'R-12: sin sesión no se aprueban pagos');

-- Luisa registra un pago de su préstamo -----------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0003", "role": "authenticated"}';
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0002', '00000000-0000-4000-d000-0000000e0002', 30000, (select d from hoy))$$,
  'R-16: el trabajador registra el pago de un cliente suyo');
reset role;

-- Pedro --------------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0002", "role": "authenticated"}';

select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha, nota)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0001', 50000, (select d from hoy) - 1, 'Pagó en efectivo')$$,
  'R-16: Pedro registra un pago de 50.000 con nota');
select results_eq(
  $$select estado::text, ciclo, registrado_por from cobros_trabajador
    where prestamo_id = '00000000-0000-4000-d000-0000000e0001'$$,
  $$values ('pendiente', 1, '00000000-0000-4000-a000-0000000e0002'::uuid)$$,
  'R-16: el pago queda pendiente, en el ciclo vigente y a nombre de quien lo registró');
select is((select count(*)::int from abonos where prestamo_id = '00000000-0000-4000-d000-0000000e0001'), 0,
  'R-16: el pago pendiente no es un abono (no baja el saldo ni entra a la caja)');

select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0001', 70001, (select d from hoy))$$,
  'PR001', 'El pago pasa de lo que falta por cobrar: saldo $120.000 menos $50.000 por aprobar = $70.000.',
  'R-16: no se registra más que el saldo menos los pagos pendientes');
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0001', 70000, (select d from hoy))$$,
  'R-16: justo lo que falta (saldo menos pendientes) sí se registra');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0001', 1, (select d from hoy))$$,
  'PR001', 'El pago pasa de lo que falta por cobrar: saldo $120.000 menos $120.000 por aprobar = $0.',
  'R-16: con todo el saldo pendiente ya no se registra nada más');

select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0002', 1000, (select d from hoy))$$,
  '42501', null, 'R-16: Pedro no registra pagos en el préstamo de Luisa');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0002', '00000000-0000-4000-d000-0000000e0002', 1000, (select d from hoy))$$,
  '42501', null, 'R-16: Pedro no registra pagos a nombre de Luisa');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0002', '00000000-0000-4000-d000-0000000e0002', 999999, (select d from hoy))$$,
  '42501', 'Solo registras pagos a tu nombre',
  'R-16: a nombre de otro, el error no deja ver el saldo del préstamo ajeno');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0002', 999999, (select d from hoy))$$,
  '42501', 'Ese préstamo no es de ese trabajador',
  'R-16: en un préstamo ajeno, el error no deja ver su saldo');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha, estado)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0004', 1000, (select d from hoy), 'aprobado')$$,
  '42501', null, 'R-16: el trabajador no registra un pago ya aprobado');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0004', 1000, (select d from hoy) + 1)$$,
  'PR001', 'La fecha del pago no puede ser después de hoy.', 'R-16: la fecha del pago no es futura');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0004', 1000, (select d from hoy) - 21)$$,
  'PR001', null, 'R-16: la fecha del pago no es antes del desembolso');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0004', 0, (select d from hoy))$$,
  'PR001', 'El pago debe ser mayor que cero.', 'R-16: el pago es mayor que cero');
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0003', 1000, (select d from hoy))$$,
  'PR001', 'Este préstamo ya no está activo: no se le registran pagos.',
  'R-16: no se registran pagos en un préstamo que ya no está activo');

select is((select count(*)::int from cobros_trabajador where prestamo_id::text like '00000000-0000-4000-d000-0000000e%'), 2,
  'R-16: Pedro solo ve sus pagos (no el de Luisa)');
select is((select array_agg(distinct trabajador_id) from cuadre_cobros),
  array['00000000-0000-4000-b000-0000000e0001'::uuid], 'R-16: Pedro solo ve su propio cuadre');

select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where valor = 50000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'))$$,
  '42501', 'Solo el administrador aprueba pagos', 'R-16: el trabajador no aprueba pagos');
select throws_ok(
  $$select rechazar_cobro_trabajador((select id from cobros_trabajador where valor = 50000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'), 'No')$$,
  '42501', 'Solo el administrador rechaza pagos', 'R-16: el trabajador no rechaza pagos');
select throws_ok(
  $$update cobros_trabajador set estado = 'rechazado', motivo_rechazo = 'x', resuelto_en = now()
    where prestamo_id = '00000000-0000-4000-d000-0000000e0001'$$,
  '42501', null, 'R-16: el trabajador no cambia la fila de sus pagos');
select is((select count(*)::int from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0001' and estado = 'pendiente'), 2,
  'R-16: el trabajador tampoco resuelve sus pagos cambiando la fila');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-d000-0000000e0001', 1000, (select d from hoy))$$,
  '42501', null, 'R-16: el trabajador no registra abonos directo');
reset role;

-- El cliente no ve el pago pendiente en su portal (cuenta_cliente solo lee abonos).
select is((cuenta_cliente('00000000-0000-4000-c000-0000000e0001') -> 'prestamos' -> 0 ->> 'abonado')::int, 0,
  'R-16: mientras está pendiente, el cliente no ve el pago');

-- Luisa no ve los de Pedro.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0003", "role": "authenticated"}';
select is((select count(*)::int from cobros_trabajador where prestamo_id::text like '00000000-0000-4000-d000-0000000e%'), 1,
  'R-16: Luisa solo ve su pago');
reset role;

-- Administrador --------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0001", "role": "authenticated"}';

select is((select count(*)::int from cobros_trabajador where prestamo_id::text like '00000000-0000-4000-d000-0000000e%'), 3,
  'R-16: el administrador ve los pagos de todos');

-- Rechazo.
select throws_ok(
  $$select rechazar_cobro_trabajador((select id from cobros_trabajador where valor = 70000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'), '  ')$$,
  '23514', null, 'R-16: no se rechaza sin motivo');
select lives_ok(
  $$select rechazar_cobro_trabajador((select id from cobros_trabajador where valor = 70000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'), '  Fueron 60.000, no 70.000  ')$$,
  'R-16: el administrador rechaza un pago con motivo');
select results_eq(
  $$select estado::text, motivo_rechazo, resuelto_por, abono_id from cobros_trabajador
    where valor = 70000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'$$,
  $$values ('rechazado', 'Fueron 60.000, no 70.000', '00000000-0000-4000-a000-0000000e0001'::uuid, null::uuid)$$,
  'R-16: el rechazo guarda el motivo y quién lo resolvió, sin abono');
select throws_ok(
  $$select rechazar_cobro_trabajador((select id from cobros_trabajador where valor = 70000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'), 'Otra vez')$$,
  '55000', null, 'R-16: un pago rechazado no se rechaza otra vez');
select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where valor = 70000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'))$$,
  '55000', null, 'R-16: un pago rechazado no se aprueba');
select throws_ok(
  $$update cobros_trabajador set estado = 'pendiente', motivo_rechazo = null, resuelto_en = null
    where valor = 70000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'$$,
  '42501', null, 'R-16: el administrador tampoco cambia la fila directo (un pago resuelto no vuelve a pendiente por la API)');

-- Aprobación.
select lives_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where valor = 50000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'))$$,
  'R-16: el administrador aprueba el pago');
select results_eq(
  $$select a.valor, a.fecha, a.ciclo, a.registrado_por from abonos a
    join cobros_trabajador c on c.abono_id = a.id
    where c.valor = 50000 and c.prestamo_id = '00000000-0000-4000-d000-0000000e0001' and c.estado = 'aprobado'$$,
  $$values (50000::bigint, (select d from hoy) - 1, 1, '00000000-0000-4000-a000-0000000e0001'::uuid)$$,
  'R-04: al aprobar, el pago queda como abono del ciclo vigente con su fecha');
select results_eq(
  $$select (e.datos ->> 'saldo_anterior')::bigint, (e.datos ->> 'cobro_id')::uuid, (e.datos ->> 'trabajador_id')::uuid
    from eventos e where e.prestamo_id = '00000000-0000-4000-d000-0000000e0001' and e.tipo = 'abono'$$,
  $$select 120000::bigint, id, trabajador_id from cobros_trabajador
    where valor = 50000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'$$,
  'R-04: el abono pasa por registrar_abono (evento con el saldo anterior) y dice de qué pago salió');
-- Cuotas de 60.000: con 50.000 abonados, la primera (la más antigua) queda debiendo 10.000 y la
-- segunda sigue entera. El motor reparte así (src/lib/cartera.ts); aquí se comprueba el saldo.
select is(
  (select sum(valor)::bigint from cuotas where prestamo_id = '00000000-0000-4000-d000-0000000e0001' and ciclo = 1)
    - (select sum(valor)::bigint from abonos where prestamo_id = '00000000-0000-4000-d000-0000000e0001' and ciclo = 1),
  70000::bigint, 'R-04: el saldo del ciclo vigente baja en lo aprobado');
select is((select abonado_en_caja from ciclos_caja where prestamo_id = '00000000-0000-4000-d000-0000000e0001' and ciclo = 1),
  50000::bigint, 'R-16: lo aprobado entra a la caja');
select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where valor = 50000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'))$$,
  '55000', null, 'R-16: un pago no se aprueba dos veces');
select is((select count(*)::int from abonos where prestamo_id = '00000000-0000-4000-d000-0000000e0001'), 1,
  'R-16: la segunda aprobación no crea otro abono');
reset role;
select is((cuenta_cliente('00000000-0000-4000-c000-0000000e0001') -> 'prestamos' -> 0 ->> 'abonado')::int, 50000,
  'R-16: aprobado, el cliente sí lo ve en su portal');

-- Rechazado, el trabajador lo registra de nuevo corregido (el tope vuelve a contar solo lo pendiente).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0002", "role": "authenticated"}';
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0001', 60000, (select d from hoy))$$,
  'R-16: tras el rechazo, el trabajador lo registra de nuevo corregido');
select results_eq(
  $$select motivo_rechazo from cobros_trabajador where estado = 'rechazado'$$,
  $$values ('Fueron 60.000, no 70.000'::text)$$,
  'R-16: el trabajador ve el motivo del rechazo');
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0004', 10000, (select d from hoy))$$,
  'R-16: Pedro registra un pago en otro préstamo suyo');
reset role;

-- Si el préstamo cambió, la aprobación falla con un mensaje claro y el pago sigue pendiente --------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0001", "role": "authenticated"}';
-- Saldo menor: el dueño registra directo un abono de 20.000 (saldo 70.000 → 50.000; pendiente 60.000).
select lives_ok($$select registrar_abono('00000000-0000-4000-d000-0000000e0001', 20000, (select d from hoy))$$,
  'R-04: el dueño registra un abono directo');
select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where valor = 60000 and prestamo_id = '00000000-0000-4000-d000-0000000e0001'))$$,
  'PR001', 'El saldo del préstamo ahora es $50.000 y este pago es de $60.000: no se puede aprobar. Recházalo con el motivo.',
  'R-16: no se aprueba un pago que pasa del saldo de hoy');
reset role;

-- Renovado (el ciclo avanzó) y pagado (ya no está activo): se cambian como postgres.
update prestamos set ciclo = 2 where id = '00000000-0000-4000-d000-0000000e0002';
update prestamos set estado = 'pagado' where id = '00000000-0000-4000-d000-0000000e0004';

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0001", "role": "authenticated"}';
select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0002'))$$,
  'PR001', 'El préstamo se renovó después de este pago: no se puede aprobar. Recházalo y pídele al trabajador que lo registre de nuevo.',
  'R-16: no se aprueba un pago de un ciclo que ya se renovó');
select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0004'))$$,
  'PR001', 'El préstamo ya no está activo (pagado): este pago no se puede aprobar. Recházalo con el motivo.',
  'R-16: no se aprueba un pago de un préstamo que ya no está activo');
select is(
  (select count(*)::int from cobros_trabajador
   where prestamo_id::text like '00000000-0000-4000-d000-0000000e%' and estado = 'pendiente'),
  3, 'R-16: las aprobaciones que fallan dejan los pagos pendientes');
select is((select count(*)::int from abonos where prestamo_id in
    ('00000000-0000-4000-d000-0000000e0002', '00000000-0000-4000-d000-0000000e0004')), 0,
  'R-16: las aprobaciones que fallan no crean abonos');

-- Cuadre de Pedro: aprobado 50.000 (1), pendiente 70.000 (2), rechazado 70.000 (1).
select results_eq(
  $$select estado::text, cantidad, valor from cuadre_cobros
    where trabajador_id = '00000000-0000-4000-b000-0000000e0001' order by estado$$,
  $$values ('aprobado', 1, 50000::bigint), ('pendiente', 2, 70000::bigint), ('rechazado', 1, 70000::bigint)$$,
  'R-16: el cuadre suma los pagos de cada trabajador por estado');
reset role;

-- Un trabajador inactivo ya no registra pagos.
update trabajadores set activo = false where id = '00000000-0000-4000-b000-0000000e0002';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0003", "role": "authenticated"}';
select throws_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0002', '00000000-0000-4000-d000-0000000e0002', 1000, (select d from hoy))$$,
  '42501', null, 'R-16: un trabajador inactivo no registra pagos');
reset role;

-- Probador T-14b: bordes del tope, la fecha y la aprobación ---------------------------------------
-- P5, P6 y P7 de Pedro, iguales a los de arriba (120.000 en 2 cuotas, desembolso hace 20 días).
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas,
  valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
select ('00000000-0000-4000-d000-0000000e000' || n)::uuid, '00000000-0000-4000-c000-0000000e0001',
  100000, 1, 'quincenal', 2000, 20000, 120000, 2, 60000, 60000, (select d from hoy) - 20,
  '00000000-0000-4000-b000-0000000e0001', 1000
from generate_series(5, 7) as n;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-d000-0000000e000' || n)::uuid, 1, q, (select d from hoy) - 20 + 15 * q, 60000
from generate_series(5, 7) as n, generate_series(1, 2) as q;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0002", "role": "authenticated"}';
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0005', 40000, (select d from hoy) - 20)$$,
  'R-16: un pago con la fecha del desembolso sí se registra (borde)');
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0005', 80000, (select d from hoy))$$,
  'R-16: P5 queda con todo su saldo pendiente');
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0006', 120000, (select d from hoy))$$,
  'R-16: los pagos pendientes de otro préstamo no cuentan en el tope');
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0007', 100000, (select d from hoy))$$,
  'R-16: Pedro registra un pago en P7 (ciclo 1)');
reset role;

-- P7 se renueva (ciclo 2 con 120.000 en cuotas): lo pendiente del ciclo 1 no baja el tope del 2.
update prestamos set ciclo = 2 where id = '00000000-0000-4000-d000-0000000e0007';
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select '00000000-0000-4000-d000-0000000e0007', 2, q, (select d from hoy) + 15 * q, 60000
from generate_series(1, 2) as q;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0002", "role": "authenticated"}';
select lives_ok(
  $$insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha)
    values ('00000000-0000-4000-b000-0000000e0001', '00000000-0000-4000-d000-0000000e0007', 120000, (select d from hoy))$$,
  'R-16: tras renovar, lo pendiente del ciclo anterior no cuenta en el tope del nuevo');
select results_eq(
  $$select ciclo from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0007' order by ciclo$$,
  $$values (1), (2)$$,
  'R-16: cada pago queda con el ciclo vigente cuando se registró');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0001", "role": "authenticated"}';
select throws_ok(
  $$select aprobar_cobro_trabajador('00000000-0000-4000-e000-00000000dead')$$,
  'P0002', null, 'R-16: no se aprueba un pago que no existe');
select throws_ok(
  $$select rechazar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0006'), repeat('a', 301))$$,
  '23514', null, 'R-16: el motivo del rechazo tiene máximo 300 letras');
select lives_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0006'))$$,
  'R-16: se aprueba un pago igual al saldo (borde)');
select is((select estado::text from prestamos where id = '00000000-0000-4000-d000-0000000e0006'), 'pagado',
  'R-04: al aprobar todo el saldo, el préstamo queda pagado');
select throws_ok(
  $$update cobros_trabajador set estado = 'aprobado', abono_id = gen_random_uuid(), resuelto_en = now()
    where prestamo_id = '00000000-0000-4000-d000-0000000e0005' and valor = 40000$$,
  '42501', null, 'R-16: el administrador no marca un pago como aprobado sin abono real (UPDATE directo)');
-- Ni siquiera el dueño de la tabla (las funciones security definer) cambia un pago ya resuelto.
reset role;
select throws_ok(
  $$update cobros_trabajador set abono_id = null, estado = 'pendiente', resuelto_en = null
    where prestamo_id = '00000000-0000-4000-d000-0000000e0006'$$,
  '55000', null, 'R-16: un pago aprobado no vuelve a pendiente ni pierde su abono');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-0000000e0001", "role": "authenticated"}';

-- El dueño cobra P5 completo directo antes de aprobar: los pagos de P5 ya no se aprueban.
select lives_ok($$select registrar_abono('00000000-0000-4000-d000-0000000e0005', 120000, (select d from hoy))$$,
  'R-04: el dueño cobra todo P5 directo');
select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0005' and valor = 40000))$$,
  'PR001', 'El préstamo ya no está activo (pagado): este pago no se puede aprobar. Recházalo con el motivo.',
  'R-16: un pago de un préstamo que se pagó antes de aprobarlo no se aprueba');
select lives_ok(
  $$select rechazar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0005' and valor = 40000), 'Ya lo cobré yo')$$,
  'R-16: ese pago sí se puede rechazar con el motivo');

-- El renovado de verdad (P7): el pago del ciclo 1 no se aprueba; el del ciclo 2 sí.
select throws_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0007' and ciclo = 1))$$,
  'PR001', null, 'R-16: el pago del ciclo anterior a la renovación no se aprueba');
select lives_ok(
  $$select aprobar_cobro_trabajador((select id from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-0000000e0007' and ciclo = 2))$$,
  'R-16: el pago del ciclo vigente sí se aprueba');
select is((select ciclo from abonos where prestamo_id = '00000000-0000-4000-d000-0000000e0007'), 2,
  'R-04: el abono aprobado queda en el ciclo vigente');

-- Cuadre del administrador: ve el de los dos trabajadores.
select results_eq(
  $$select trabajador_id, estado::text, cantidad, valor from cuadre_cobros
    where trabajador_id::text like '00000000-0000-4000-b000-0000000e%' order by trabajador_id, estado$$,
  $$values ('00000000-0000-4000-b000-0000000e0001'::uuid, 'aprobado', 3, 290000::bigint),
           ('00000000-0000-4000-b000-0000000e0001'::uuid, 'pendiente', 4, 250000::bigint),
           ('00000000-0000-4000-b000-0000000e0001'::uuid, 'rechazado', 2, 110000::bigint),
           ('00000000-0000-4000-b000-0000000e0002'::uuid, 'pendiente', 1, 30000::bigint)$$,
  'R-16: el administrador ve el cuadre de cada trabajador por estado');
reset role;

select * from finish();
rollback;
