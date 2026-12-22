-- Cargar el cuaderno sin errores (T-27; R-01, R-02, R-03). Decisiones del responsable del 2026-12-21:
-- - El desembolso de un préstamo nuevo puede ser de hasta 12 meses atrás (hoy en Colombia menos
--   interval '12 months'): ese día se acepta, el anterior no. Lo revisa crear_prestamo, y por él
--   crear_cliente_con_prestamo, crear_prestamo_de_cliente y aprobar_solicitud.
-- - Los datos del cliente se corrigen desde su ficha (update directo con RLS de administrador); si
--   cambia la cédula, el PIN pasa a ser sus últimos 4 dígitos (trigger clientes_pin_al_cambiar_cedula).
-- Las fechas se calculan con la fecha de hoy, así la prueba no envejece. Todo va en una transacción
-- que se deshace; los datos son propios (ids ...27x). Préstamo de las pruebas: 100.000 a 1 mes,
-- mensual, al 20 % → 120.000 en 1 cuota.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

-- Datos: administrador; Dora, trabajadora activa con su usuario ------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000271', 'admin.t27@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000272', 'dora.t27@ejemplo.test');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000271', 'Dora T27', '3002710001');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000271', 'Administrador T27', 'admin', null),
  ('00000000-0000-4000-a000-000000000272', 'Dora T27', 'cobrador', '00000000-0000-4000-b000-000000000271');

-- c271 del dueño; c272 de Dora. Dos solicitudes de Dora de hace 13 meses (para probar la
-- aprobación): una para c272 y otra para un cliente nuevo.
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-8000-000000000271', '2702710001', 'Cliente del dueño T27', '3002720001', 'Calle 1', 'Centro', null),
  ('00000000-0000-4000-8000-000000000272', '2702710002', 'Cliente de Dora T27', '3002720002', 'Calle 2', 'Centro', '00000000-0000-4000-b000-000000000271');
insert into solicitudes_credito (id, trabajador_id, cliente_id, capital, meses, frecuencia, tasa, creado_en) values
  ('00000000-0000-4000-e000-000000000271', '00000000-0000-4000-b000-000000000271',
   '00000000-0000-4000-8000-000000000272', 100000, 1, 'mensual', 2000, now() - interval '13 months');
insert into solicitudes_credito (id, trabajador_id, cedula, nombre, telefono, direccion, barrio, capital, meses, frecuencia, tasa, creado_en) values
  ('00000000-0000-4000-e000-000000000272', '00000000-0000-4000-b000-000000000271',
   '2702710004', 'Cliente nuevo de Dora T27', '3002720004', 'Calle 4', 'Centro', 100000, 1, 'mensual', 2000,
   now() - interval '13 months');

-- Límite del desembolso (administrador) -------------------------------------------------------------
-- En cada llamada, `f.d` es el desembolso: el límite (hoy − 12 meses) o un día antes.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000271", "role": "authenticated"}';

select throws_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date - 1 as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000271',
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)))
    from f$$,
  '23514', 'Revisa la fecha: es de hace más de 12 meses.',
  'R-03: crear_prestamo rechaza un desembolso de hace 12 meses y un día'
);
select lives_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000271',
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)))
    from f$$,
  'R-03: crear_prestamo acepta el desembolso de hace 12 meses justos'
);
select throws_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date + 1) as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000271',
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)))
    from f$$,
  '23514', 'El desembolso no puede ser después de hoy',
  'R-03: sigue rechazando un desembolso futuro'
);

select throws_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date - 1 as d)
    select crear_cliente_con_prestamo('2702710003', 'Cliente nuevo T27', '3002720003', 'Calle 3', 'Centro',
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)))
    from f$$,
  '23514', 'Revisa la fecha: es de hace más de 12 meses.',
  'R-02: crear_cliente_con_prestamo rechaza un desembolso de hace más de 12 meses'
);
select is(
  (select count(*)::int from clientes where cedula = '2702710003'), 0,
  'R-01: con la fecha rechazada tampoco queda el cliente'
);
select lives_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date as d)
    select crear_cliente_con_prestamo('2702710003', 'Cliente nuevo T27', '3002720003', 'Calle 3', 'Centro',
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)))
    from f$$,
  'R-02: crear_cliente_con_prestamo acepta el desembolso de hace 12 meses justos'
);

select throws_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date - 1 as d)
    select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000271', null,
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)))
    from f$$,
  '23514', 'Revisa la fecha: es de hace más de 12 meses.',
  'R-02: crear_prestamo_de_cliente rechaza un desembolso de hace más de 12 meses'
);
select lives_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date as d)
    select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000271', null,
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)))
    from f$$,
  'R-02: crear_prestamo_de_cliente acepta el desembolso de hace 12 meses justos'
);

select throws_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date - 1 as d)
    select aprobar_solicitud('00000000-0000-4000-e000-000000000271',
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)), 1000)
    from f$$,
  '23514', 'Revisa la fecha: es de hace más de 12 meses.',
  'R-16: aprobar_solicitud rechaza una transferencia de hace más de 12 meses'
);
select is(
  (select estado::text from solicitudes_credito where id = '00000000-0000-4000-e000-000000000271'),
  'pendiente', 'R-16: la solicitud rechazada por la fecha sigue pendiente'
);
select lives_ok(
  $$with f as (select ((now() at time zone 'America/Bogota')::date - interval '12 months')::date as d)
    select aprobar_solicitud('00000000-0000-4000-e000-000000000272',
      100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 120000)), 1000)
    from f$$,
  'R-16: aprobar_solicitud acepta una transferencia de hace 12 meses justos'
);
reset role;

select is(
  (select count(*)::int from prestamos p join clientes c on c.id = p.cliente_id
   where c.cedula in ('2702710001', '2702710002', '2702710003', '2702710004')
     and p.desembolso = ((now() at time zone 'America/Bogota')::date - interval '12 months')::date),
  4, 'R-02: quedan los cuatro préstamos con el desembolso en el límite'
);

-- Los préstamos que ya existen no se tocan: uno de hace dos años (cargado antes) sigue ahí y se
-- puede seguir editando su estado; la regla es solo para préstamos nuevos.
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota, desembolso) values
  ('00000000-0000-4000-d000-000000000279', '00000000-0000-4000-8000-000000000271', 100000, 1, 'mensual', 2000, 20000, 120000, 1, 120000, 120000,
   ((now() at time zone 'America/Bogota')::date - interval '24 months')::date);
select lives_ok(
  $$update prestamos set estado = 'pagado' where id = '00000000-0000-4000-d000-000000000279'$$,
  'R-02: un préstamo viejo que ya estaba no se bloquea por la fecha'
);

-- Editar los datos del cliente (administrador) ------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000271", "role": "authenticated"}';
select throws_ok(
  $$update clientes set cedula = '2702710002' where id = '00000000-0000-4000-8000-000000000271'$$,
  '23505', null, 'R-01: al editar, una cédula que ya es de otro cliente se rechaza'
);
select lives_ok(
  $$update clientes set nombre = 'Cliente corregido T27', telefono = '3112720001',
      direccion = 'Carrera 9', barrio = 'Norte', cedula = '2702715678'
    where id = '00000000-0000-4000-8000-000000000271'$$,
  'R-01: el administrador corrige nombre, cédula, teléfono, dirección y barrio'
);
reset role;
select is(
  (select array[nombre, cedula, telefono, direccion, barrio] from clientes
   where id = '00000000-0000-4000-8000-000000000271'),
  array['Cliente corregido T27', '2702715678', '3112720001', 'Carrera 9', 'Norte'],
  'R-01: los datos corregidos quedan guardados'
);
select ok(
  (select pin_hash = extensions.crypt('5678', pin_hash) from credenciales_clientes
   where cliente_id = '00000000-0000-4000-8000-000000000271'),
  'R-08: con la cédula nueva, el PIN pasa a ser sus últimos 4 dígitos'
);
select ok(
  (select pin_hash <> extensions.crypt('0001', pin_hash) from credenciales_clientes
   where cliente_id = '00000000-0000-4000-8000-000000000271'),
  'R-08: el PIN viejo (últimos 4 de la cédula anterior) ya no sirve'
);
select is(
  (select count(*)::int from clientes where cedula = '2702710001'), 0,
  'R-01: la cédula vieja queda libre'
);

-- Un trabajador no edita los datos de un cliente, ni de uno suyo (solo lectura).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000272", "role": "authenticated"}';
with u as (
  update clientes set nombre = 'Cambiado por Dora' where id = '00000000-0000-4000-8000-000000000272'
  returning 1
)
select is(count(*)::int, 0, 'R-12: un trabajador no cambia los datos de sus clientes') from u;
reset role;

select * from finish();
rollback;
