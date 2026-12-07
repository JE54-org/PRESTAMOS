-- Pruebas de la base (T-05): restricciones, PIN y seguridad por rol (R-01, R-02, R-08, R-12).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

-- Estructura -------------------------------------------------------------------------------------
select has_table('public', t, format('existe la tabla %s', t))
from unnest(array['perfiles', 'clientes', 'credenciales_clientes', 'prestamos', 'cuotas', 'abonos', 'eventos']) as t;

select ok(
  (select bool_and(relrowsecurity) from pg_class
   where relnamespace = 'public'::regnamespace and relkind = 'r'),
  'R-12: todas las tablas tienen RLS activo'
);

-- R-01: clientes ---------------------------------------------------------------------------------
select throws_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio)
    values ('1000000001', 'Duplicado', '300', 'Calle', 'Barrio')$$,
  '23505', null, 'R-01: la cédula es única'
);
select throws_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio)
    values ('10.000', 'Puntos', '300', 'Calle', 'Barrio')$$,
  '23514', null, 'R-01: la cédula solo lleva dígitos'
);
select throws_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio)
    values ('123', 'Corta', '300', 'Calle', 'Barrio')$$,
  '23514', null, 'R-08: la cédula tiene al menos 4 dígitos (de ahí sale el PIN)'
);
select throws_ok(
  $$insert into clientes (cedula, nombre, telefono, direccion, barrio)
    values ('5555', '  ', '300', 'Calle', 'Barrio')$$,
  '23514', null, 'R-01: el nombre no puede estar vacío'
);

-- R-08: PIN = últimos 4 dígitos, con hash ---------------------------------------------------------
insert into clientes (id, cedula, nombre, telefono, direccion, barrio)
values ('00000000-0000-4000-8000-0000000000ff', '987654321', 'Prueba Pin', '300', 'Calle', 'Barrio');

select ok(
  (select pin_hash <> '4321' and crypt('4321', pin_hash) = pin_hash
   from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-0000000000ff'),
  'R-08: al crear el cliente su PIN son los últimos 4 dígitos, guardado con hash'
);

update credenciales_clientes set intentos_fallidos = 3
where cliente_id = '00000000-0000-4000-8000-0000000000ff';
update clientes set cedula = '987650000' where id = '00000000-0000-4000-8000-0000000000ff';

select ok(
  (select crypt('0000', pin_hash) = pin_hash and intentos_fallidos = 0
   from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-0000000000ff'),
  'R-08: si cambia la cédula, cambia el PIN y se reinician los intentos'
);

-- R-02: préstamos coherentes con el motor ---------------------------------------------------------
-- Valores: capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota
create function pg_temp.prestamo_con(valores text) returns text language sql as $f$
  select format(
    'insert into prestamos (cliente_id, desembolso, capital, meses, frecuencia, tasa, interes, '
      'total, numero_cuotas, valor_cuota, ultima_cuota) values (%L, %L, %s)',
    '00000000-0000-4000-8000-0000000000ff', '2026-12-06', valores)
$f$;

select lives_ok(
  pg_temp.prestamo_con('1000000, 3, ''semanal'', 1000, 300000, 1300000, 12, 108400, 107600'),
  'R-02: acepta el caso de referencia 1.000.000 a 3 meses semanal'
);

select throws_ok(
  pg_temp.prestamo_con('10000001, 1, ''mensual'', 0, 0, 10000001, 1, 10000100, 10000001'),
  '23514', null, 'R-02: rechaza un monto mayor a $10.000.000'
);
select throws_ok(
  pg_temp.prestamo_con('100000, 13, ''mensual'', 0, 0, 100000, 13, 7700, 7600'),
  '23514', null, 'R-02: rechaza un plazo de 13 meses'
);
select throws_ok(
  pg_temp.prestamo_con('100000, 1, ''mensual'', 1000, 10000, 110001, 1, 110100, 110001'),
  '23514', null, 'R-02: rechaza un total que no es capital + interés'
);
select throws_ok(
  pg_temp.prestamo_con('300000, 1, ''semanal'', 1000, 30000, 330000, 3, 110000, 110000'),
  '23514', null, 'R-02: rechaza un número de cuotas que no corresponde a la frecuencia'
);
select throws_ok(
  pg_temp.prestamo_con('300000, 1, ''semanal'', 1000, 30000, 330000, 4, 82550, 82350'),
  '23514', null, 'R-02: rechaza una cuota que no está redondeada a la centena'
);
select throws_ok(
  pg_temp.prestamo_con('300000, 1, ''semanal'', 1000, 30000, 330000, 4, 82500, 82400'),
  '23514', null, 'R-02: rechaza cuotas que no suman el total (329.900 frente a 330.000)'
);
select throws_ok(
  $$insert into abonos (prestamo_id, ciclo, valor, fecha)
    values ('00000000-0000-4000-9000-0000000000a1', 1, 0, '2026-12-06')$$,
  '23514', null, 'R-04: un abono debe ser mayor que cero'
);

-- R-06: cuotas y abonos solo en ciclos existentes ------------------------------------------------
select throws_ok(
  $$insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
    values ('00000000-0000-4000-9000-0000000000a1', 2, 1, '2027-02-01', 1000)$$,
  '23514', null, 'R-06: no se crea una cuota en un ciclo futuro del préstamo'
);
select throws_ok(
  $$insert into abonos (prestamo_id, ciclo, valor, fecha)
    values ('00000000-0000-4000-9000-0000000000a1', 2, 1000, '2026-12-06')$$,
  '23514', null, 'R-06: no se registra un abono en un ciclo futuro del préstamo'
);
select lives_ok(
  $$insert into abonos (prestamo_id, ciclo, valor, fecha)
    values ('00000000-0000-4000-9000-0000000000d1', 1, 1000, '2026-12-06')$$,
  'R-06: sí se puede registrar en un ciclo anterior (historial de la renovación)'
);

-- R-12: seguridad por rol ------------------------------------------------------------------------
-- Usuarios de prueba: un administrador y un usuario autenticado sin perfil.
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000001', 'admin.prueba@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000002', 'sin.rol@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000001', 'Administrador de prueba', 'admin');

-- Sin sesión (anon): no puede leer nada.
set local role anon;
select throws_ok('select count(*) from public.clientes', '42501', null,
  'R-12: sin sesión no se pueden leer clientes');
select throws_ok('select count(*) from public.prestamos', '42501', null,
  'R-12: sin sesión no se pueden leer préstamos');
reset role;

-- Autenticado sin perfil de administrador: no ve filas.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000002", "role": "authenticated"}';
select is((select count(*)::int from public.clientes), 0,
  'R-12: un usuario sin rol de administrador no ve clientes');
select is((select count(*)::int from public.abonos), 0,
  'R-12: un usuario sin rol de administrador no ve abonos');
select throws_ok(
  $$insert into public.clientes (cedula, nombre, telefono, direccion, barrio)
    values ('22223333', 'Intruso', '300', 'Calle', 'Barrio')$$,
  '42501', null, 'R-12: un usuario sin rol de administrador no puede crear clientes'
);
reset role;

-- Administrador: ve todo, menos las credenciales.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000001", "role": "authenticated"}';
select is((select count(*)::int from public.clientes), 5,
  'R-12: el administrador ve todos los clientes (4 de prueba + 1 de esta prueba)');
select throws_ok('select pin_hash from public.credenciales_clientes', '42501', null,
  'R-08: ni el administrador puede leer los hash de PIN por la API');
reset role;

select * from finish();
rollback;
