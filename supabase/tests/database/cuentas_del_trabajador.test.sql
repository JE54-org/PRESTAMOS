-- Pruebas de cuentas_del_trabajador (T-22; R-16, R-18): cada trabajador lee solo lo suyo (sus
-- ciclos, los abonos de sus préstamos no anulados y los pagos que le hicieron) y nadie más la usa.
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Préstamo de las pruebas: 100.000 a 1 mes, mensual, cliente al 20 % y dueño al 10 % → 120.000 en
-- 1 cuota; 10.000 de interés para cada uno.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

-- Datos -------------------------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000221', 'admin.t22@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000222', 'pedro.t22@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000223', 'luisa.t22@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000224', 'inactivo.t22@ejemplo.test');

insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000221', 'Pedro T22', '3001110021'),
  ('00000000-0000-4000-b000-000000000222', 'Luisa T22', '3001110022'),
  ('00000000-0000-4000-b000-000000000223', 'Inactivo T22', '3001110023');

insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000221', 'Administrador T22', 'admin', null),
  ('00000000-0000-4000-a000-000000000222', 'Pedro T22', 'cobrador', '00000000-0000-4000-b000-000000000221'),
  ('00000000-0000-4000-a000-000000000223', 'Luisa T22', 'cobrador', '00000000-0000-4000-b000-000000000222'),
  ('00000000-0000-4000-a000-000000000224', 'Inactivo T22', 'cobrador', '00000000-0000-4000-b000-000000000223');

insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-c000-000000000221', '7200000001', 'Cliente de Pedro T22', '3002220021', 'Calle 1', 'Centro', '00000000-0000-4000-b000-000000000221'),
  ('00000000-0000-4000-c000-000000000222', '7200000002', 'Cliente de Luisa T22', '3002220022', 'Calle 2', 'Centro', '00000000-0000-4000-b000-000000000222'),
  ('00000000-0000-4000-c000-000000000223', '7200000003', 'Cliente del dueño T22', '3002220023', 'Calle 3', 'Centro', null);

-- Pedro: un préstamo con dos abonos y otro que se anula; Luisa y el dueño: uno cada uno.
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno) values
  ('00000000-0000-4000-d000-000000000221', '00000000-0000-4000-c000-000000000221', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', '00000000-0000-4000-b000-000000000221', 1000),
  ('00000000-0000-4000-d000-000000000222', '00000000-0000-4000-c000-000000000221', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', '00000000-0000-4000-b000-000000000221', 1000),
  ('00000000-0000-4000-d000-000000000223', '00000000-0000-4000-c000-000000000222', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', '00000000-0000-4000-b000-000000000222', 1000),
  ('00000000-0000-4000-d000-000000000224', '00000000-0000-4000-c000-000000000223', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, '2026-11-01', null, null);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select id, 1, 1, '2026-12-01', 120000 from prestamos where id::text like '00000000-0000-4000-d000-00000000022%';
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-d000-000000000221', 1, 30000, '2026-11-10'),
  ('00000000-0000-4000-d000-000000000221', 1, 30000, '2026-11-20'),
  ('00000000-0000-4000-d000-000000000222', 1, 50000, '2026-11-15'),
  ('00000000-0000-4000-d000-000000000223', 1, 50000, '2026-11-15'),
  ('00000000-0000-4000-d000-000000000224', 1, 50000, '2026-11-15');
update prestamos set estado = 'anulado' where id = '00000000-0000-4000-d000-000000000222';

insert into movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000000, '2026-11-01');
insert into pagos_trabajadores (trabajador_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000000221', 3000, '2026-11-25'),
  ('00000000-0000-4000-b000-000000000222', 1000, '2026-11-26');
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000000223';

-- La función ---------------------------------------------------------------------------------------
select has_function('public', 'cuentas_del_trabajador', 'R-16: existe cuentas_del_trabajador()');
select is((select prosecdef from pg_proc where proname = 'cuentas_del_trabajador'), true,
  'R-16: corre con los permisos de su dueño (lee lo que el trabajador no puede leer directo)');
select is((select proconfig from pg_proc where proname = 'cuentas_del_trabajador'), array['search_path=""'],
  'R-16: con search_path vacío');
select is(has_function_privilege('anon', 'public.cuentas_del_trabajador()', 'execute'), false,
  'R-12: un anónimo no la puede usar');

-- Lo que lee Pedro --------------------------------------------------------------------------------
create temp table cuentas_pedro as select null::jsonb as j;
grant all on cuentas_pedro to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000222", "role": "authenticated"}';
update cuentas_pedro set j = cuentas_del_trabajador();
reset role;

select is((select jsonb_array_length(j -> 'ciclos') from cuentas_pedro), 1,
  'R-16: Pedro lee solo su ciclo (no el anulado, ni los de Luisa ni los del dueño)');
select is((select j -> 'ciclos' -> 0 ->> 'prestamo_id' from cuentas_pedro), '00000000-0000-4000-d000-000000000221',
  'R-16: el ciclo es el de su préstamo');
select is((select (j -> 'ciclos' -> 0 ->> 'interes_trabajador')::bigint from cuentas_pedro), 10000::bigint,
  'R-15: con su interés (10.000)');
select is((select (j -> 'ciclos' -> 0 ->> 'abonado')::bigint from cuentas_pedro), 60000::bigint,
  'R-16: y lo abonado de su ciclo');
select is((select jsonb_array_length(j -> 'abonos') from cuentas_pedro), 2,
  'R-16: los abonos de su préstamo, sin los del anulado ni los de otros');
select is((select array_agg((a ->> 'valor')::bigint order by a ->> 'fecha') from cuentas_pedro, jsonb_array_elements(j -> 'abonos') a),
  array[30000, 30000]::bigint[], 'R-16: con su valor');
select is((select j -> 'pagos' from cuentas_pedro), '[{"valor": 3000, "fecha": "2026-11-25"}]'::jsonb,
  'R-18: solo los pagos que le hicieron a él');
select is((select (j ->> 'inicio_caja')::date from cuentas_pedro),
  (select min(fecha) from movimientos_caja where tipo = 'ingreso'),
  'R-18: el día en que abrió la caja');
select is((select j ? 'movimientos' from cuentas_pedro), false, 'R-16: sin los movimientos de la caja del dueño');

-- Luisa, el administrador, el trabajador inactivo y un anónimo ------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000223", "role": "authenticated"}';
select is(cuentas_del_trabajador() -> 'pagos', '[{"valor": 1000, "fecha": "2026-11-26"}]'::jsonb,
  'R-18: Luisa lee solo sus pagos');
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000221", "role": "authenticated"}';
select is(cuentas_del_trabajador(), null, 'R-16: el administrador no es un trabajador: null');
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000224", "role": "authenticated"}';
select is(cuentas_del_trabajador(), null, 'R-16: un trabajador inactivo no lee nada');
reset role;
set local role anon;
select throws_ok($$select cuentas_del_trabajador()$$, '42501', null, 'R-12: un anónimo no la puede llamar');
reset role;

select * from finish();
rollback;
