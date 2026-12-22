-- Plazo en medios meses (T-29; R-02, R-03, R-06, R-16). Decisión del responsable del 2026-12-22:
-- - El plazo va de 1 a 12 meses en medios meses (1, 1,5, 2 …); con cuota mensual, meses enteros.
-- - Interés proporcional: 1.000.000 al 10 % por 1,5 meses = 150.000 (total 1.150.000).
-- - Cuotas = meses × 4 (semanal) o × 2 (quincenal): 1,5 meses = 6 semanales o 3 quincenales.
-- Mismos números que src/lib/prestamo.test.ts. Todo va en una transacción que se deshace; los datos
-- son propios (ids ...29x). El desembolso es hoy en Colombia, así la prueba no envejece.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(59);

-- Datos: administrador; Tula, trabajadora activa; un cliente del dueño y uno de Tula -----------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000291', 'admin.t29@ejemplo.test');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000291', 'Tula T29', '3002910001');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000291', 'Administrador T29', 'admin', null);
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-8000-000000000291', '2902910001', 'Cliente del dueño T29', '3002920001', 'Calle 1', 'Centro', null),
  ('00000000-0000-4000-8000-000000000292', '2902910002', 'Cliente de Tula T29', '3002920002', 'Calle 2', 'Centro', '00000000-0000-4000-b000-000000000291');

-- Esquema ----------------------------------------------------------------------------------------
select col_type_is('public', 'prestamos', 'meses', 'numeric', 'R-02: prestamos.meses es numeric (medios meses)');
select col_type_is('public', 'solicitudes_credito', 'meses', 'numeric', 'R-16: solicitudes_credito.meses es numeric');
select ok(has_function_privilege('authenticated',
  'public.crear_prestamo(uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, uuid, integer)',
  'execute') and not has_function_privilege('anon',
  'public.crear_prestamo(uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, uuid, integer)',
  'execute'), 'R-12: crear_prestamo con meses numeric conserva sus permisos');
select ok(has_function_privilege('authenticated',
  'public.aprobar_solicitud(uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, integer)',
  'execute') and has_function_privilege('authenticated',
  'public.crear_prestamo_de_cliente(uuid, uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, integer)',
  'execute') and not has_function_privilege('anon',
  'public.aprobar_solicitud(uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint, date, jsonb, integer)',
  'execute'), 'R-12: aprobar_solicitud y crear_prestamo_de_cliente conservan sus permisos');
select is(
  (select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('crear_prestamo', 'crear_cliente_con_prestamo', 'crear_prestamo_de_cliente',
       'aprobar_solicitud', 'renovar_prestamo')
     and pg_get_function_identity_arguments(p.oid) ~ 'p_meses integer'),
  0, 'R-02: no queda ninguna versión vieja con p_meses integer');

-- Los préstamos que ya existían no cambian (datos sintéticos del seed) ----------------------------
select is(
  (select row(meses, interes, interes_dueno, numero_cuotas, valor_cuota)::text from prestamos
   where id = '00000000-0000-4000-9000-0000000000a1'),
  row(3::numeric, 300000::bigint, 300000::bigint, 12, 108400::bigint)::text,
  'R-02: un préstamo del seed (1.000.000 a 3 meses) queda con el mismo plazo, interés y cuotas');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000291", "role": "authenticated"}';

-- crear_prestamo con 1,5 meses -------------------------------------------------------------------
-- 1.000.000 al 10 % por 1,5 meses: interés 150.000, total 1.150.000.
-- Semanal: 6 cuotas de 191.700 (la última 191.500), cada 7 días.
select lives_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      1000000, 1.5, 'semanal', 1000, 150000, 1150000, 6, 191700, 191500, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n,
         'valor', case when n = 6 then 191500 else 191700 end) order by n)
       from generate_series(1, 6) n))
    from f$$,
  'R-02: crear_prestamo guarda 1.000.000 a 1,5 meses semanal (6 cuotas)'
);
select is(
  (select row(meses, interes, total, numero_cuotas, valor_cuota, ultima_cuota, interes_dueno)::text
   from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291' and frecuencia = 'semanal'),
  row(1.5::numeric, 150000::bigint, 1150000::bigint, 6, 191700::bigint, 191500::bigint, 150000::bigint)::text,
  'R-02: 1,5 meses al 10 % → interés 150.000 proporcional, 6 cuotas de 191.700 y la última de 191.500'
);
select is(
  (select (e.datos ->> 'meses')::numeric from eventos e join prestamos p on p.id = e.prestamo_id
   where p.cliente_id = '00000000-0000-4000-8000-000000000291' and p.frecuencia = 'semanal'
     and e.tipo = 'creacion'),
  1.5, 'R-02: el evento de creación guarda el plazo 1,5'
);

-- Quincenal: 3 cuotas de 383.400 (la última 383.200), cada 15 días.
select lives_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      1000000, 1.5, 'quincenal', 1000, 150000, 1150000, 3, 383400, 383200, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 15 * n,
         'valor', case when n = 3 then 383200 else 383400 end) order by n)
       from generate_series(1, 3) n))
    from f$$,
  'R-02: crear_prestamo guarda 1.000.000 a 1,5 meses quincenal (3 cuotas)'
);
select is(
  (select array_agg(q.vence - p.desembolso order by q.numero) from cuotas q
   join prestamos p on p.id = q.prestamo_id
   where p.cliente_id = '00000000-0000-4000-8000-000000000291' and p.frecuencia = 'quincenal'),
  array[15, 30, 45], 'R-03: las 3 cuotas quincenales de 1,5 meses vencen a los 15, 30 y 45 días'
);

-- Medio peso en el redondeo del interés: 100.010 × 10 % × 1,5 = 15.001,5 → 15.002 (la mitad sube,
-- como Math.round del motor). Total 115.012: 6 cuotas de 19.200 y la última de 19.012.
select lives_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000292',
      100010, 1.5, 'semanal', 1000, 15002, 115012, 6, 19200, 19012, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n,
         'valor', case when n = 6 then 19012 else 19200 end) order by n)
       from generate_series(1, 6) n),
      '00000000-0000-4000-b000-000000000291', 1000)
    from f$$,
  'R-02: 100.010 a 1,5 meses: el interés 15.001,5 se redondea a 15.002'
);
select is(
  (select interes_dueno from prestamos where cliente_id = '00000000-0000-4000-8000-000000000292'),
  15002::bigint, 'R-15: el interés del dueño de 1,5 meses también sube la mitad (15.002)'
);
select throws_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      100010, 1.5, 'semanal', 1000, 15001, 115011, 6, 19200, 19011, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n,
         'valor', case when n = 6 then 19011 else 19200 end) order by n)
       from generate_series(1, 6) n))
    from f$$,
  '23514', null, 'R-02: la base rechaza el interés 15.001 (redondeado hacia abajo)'
);

-- Rechazos ---------------------------------------------------------------------------------------
select throws_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      1000000, 1.5, 'mensual', 1000, 150000, 1150000, 1, 1150000, 1150000, f.d,
      jsonb_build_array(jsonb_build_object('numero', 1, 'vence', (f.d + interval '1 month')::date, 'valor', 1150000)))
    from f$$,
  '23514', 'Con cuota mensual el plazo va en meses enteros.',
  'R-02: con cuota mensual no se acepta 1,5 meses'
);
select throws_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      1000000, 1.25, 'semanal', 1000, 125000, 1125000, 5, 225000, 225000, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n, 'valor', 225000) order by n)
       from generate_series(1, 5) n))
    from f$$,
  '23514', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-02: 1,25 meses no es un plazo válido'
);
select throws_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      1000000, 12.5, 'semanal', 1000, 1250000, 2250000, 50, 45000, 45000, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n, 'valor', 45000) order by n)
       from generate_series(1, 50) n))
    from f$$,
  '23514', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-02: el máximo sigue siendo 12 meses (12,5 no)'
);
-- La tabla también lo exige (por si algo inserta sin pasar por crear_prestamo).
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-000000000291', 1000000, 1.5, 'mensual', 0, 0, 1000000,
      1, 1000000, 1000000, (now() at time zone 'America/Bogota')::date)$$,
  '23514', null, 'R-02: la tabla rechaza 1,5 meses con cuota mensual'
);
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-000000000291', 1000000, 1.49, 'semanal', 0, 0, 1000000,
      6, 166700, 166500, (now() at time zone 'America/Bogota')::date)$$,
  '23514', null, 'R-02: la tabla rechaza 1,49 meses (no lo redondea a 1,5)'
);
-- Mensual entero sigue igual: 100.000 a 2 meses al 10 % → 120.000 en 2 cuotas de 60.000.
select lives_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      100000, 2, 'mensual', 1000, 20000, 120000, 2, 60000, 60000, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', (f.d + make_interval(months => n))::date,
         'valor', 60000) order by n)
       from generate_series(1, 2) n))
    from f$$,
  'R-02: un préstamo mensual de meses enteros se sigue creando'
);

-- Alta con préstamo y préstamo nuevo de un cliente con 1,5 meses ---------------------------------
select lives_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_cliente_con_prestamo('2902910003', 'Cliente nuevo T29', '3002920003', 'Calle 3', 'Centro',
      1000000, 1.5, 'quincenal', 1000, 150000, 1150000, 3, 383400, 383200, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 15 * n,
         'valor', case when n = 3 then 383200 else 383400 end) order by n)
       from generate_series(1, 3) n))
    from f$$,
  'R-01: alta de cliente con un préstamo de 1,5 meses'
);
select lives_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo_de_cliente('00000000-0000-4000-8000-000000000292',
      '00000000-0000-4000-b000-000000000291',
      1000000, 2.5, 'semanal', 2000, 500000, 1500000, 10, 150000, 150000, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n, 'valor', 150000) order by n)
       from generate_series(1, 10) n),
      1000)
    from f$$,
  'R-02: préstamo nuevo de un cliente de Tula a 2,5 meses (10 cuotas semanales)'
);
select is(
  (select interes_dueno from prestamos
   where cliente_id = '00000000-0000-4000-8000-000000000292' and meses = 2.5),
  250000::bigint, 'R-15: 1.000.000 × 10 % del dueño × 2,5 meses = 250.000 del dueño'
);
reset role;

-- Solicitud de crédito y su aprobación con 1,5 meses ----------------------------------------------
select lives_ok(
  $$insert into solicitudes_credito (id, trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-e000-000000000291', '00000000-0000-4000-b000-000000000291',
      '00000000-0000-4000-8000-000000000292', 300000, 1.5, 'quincenal', 2000)$$,
  'R-16: una solicitud de 1,5 meses quincenal se guarda'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000291', '00000000-0000-4000-8000-000000000292',
      300000, 1.5, 'mensual', 2000)$$,
  '23514', null, 'R-16: una solicitud de 1,5 meses con cuota mensual se rechaza'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000291', '00000000-0000-4000-8000-000000000292',
      300000, 1.75, 'semanal', 2000)$$,
  '23514', null, 'R-16: una solicitud de 1,75 meses se rechaza'
);

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000291", "role": "authenticated"}';
-- 300.000 al 20 % por 1,5 meses: interés 90.000, total 390.000, 3 cuotas de 130.000; del dueño
-- (10 %) 45.000.
select lives_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select aprobar_solicitud('00000000-0000-4000-e000-000000000291',
      300000, 1.5, 'quincenal', 2000, 90000, 390000, 3, 130000, 130000, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 15 * n, 'valor', 130000) order by n)
       from generate_series(1, 3) n),
      1000)
    from f$$,
  'R-16: el administrador aprueba la solicitud de 1,5 meses'
);
select is(
  (select row(p.meses, p.numero_cuotas, p.interes, p.interes_dueno)::text from solicitudes_credito s
   join prestamos p on p.id = s.prestamo_id where s.id = '00000000-0000-4000-e000-000000000291'),
  row(1.5::numeric, 3, 90000::bigint, 45000::bigint)::text,
  'R-16: el préstamo aprobado queda a 1,5 meses, 3 cuotas, interés 90.000 (45.000 del dueño)'
);

-- Renovación con 1,5 meses y deshacerla -----------------------------------------------------------
-- El préstamo semanal de 1,5 meses (saldo 1.150.000) se renueva con 100.000: capital 1.250.000 a
-- 1,5 meses semanal al 10 % → interés 187.500, total 1.437.500, 6 cuotas de 239.600 (última 239.500).
select is(
  renovar_prestamo(
    (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
       and frecuencia = 'semanal' and capital = 1000000),
    100000, 1.5, 'semanal', 1000, null, 1150000, 1437500),
  '{"ciclo": 2, "capital": 1250000, "total": 1437500}'::jsonb,
  'R-06: renovar a 1,5 meses: 1.150.000 + 100.000 = 1.250.000, total 1.437.500'
);
select is(
  (select row(meses, numero_cuotas, valor_cuota, ultima_cuota)::text from prestamos
   where cliente_id = '00000000-0000-4000-8000-000000000291' and capital = 1250000),
  row(1.5::numeric, 6, 239600::bigint, 239500::bigint)::text,
  'R-06: el ciclo nuevo de 1,5 meses tiene 6 cuotas de 239.600 y la última de 239.500'
);
select throws_ok(
  $$select renovar_prestamo(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and frecuencia = 'quincenal' and capital = 1000000),
      100000, 1.5, 'mensual', 1000, null, 1150000, 1250000)$$,
  'PR001', 'Con cuota mensual el plazo va en meses enteros: elige otro plazo o pago semanal o quincenal.',
  'R-06: no se renueva a 1,5 meses con cuota mensual'
);
select throws_ok(
  $$select renovar_prestamo(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and frecuencia = 'quincenal' and capital = 1000000),
      100000, 1.25, 'semanal', 1000, null, 1150000, 1250000)$$,
  'PR001', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-06: no se renueva a 1,25 meses'
);
-- Deshacer: el préstamo vuelve a su ciclo de 1,5 meses.
select lives_ok(
  $$select anular_renovacion(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and capital = 1250000), 'Prueba T-29')$$,
  'R-06: se deshace la renovación de 1,5 meses'
);
select is(
  (select row(ciclo, meses, numero_cuotas, total)::text from prestamos
   where cliente_id = '00000000-0000-4000-8000-000000000291' and frecuencia = 'semanal'
     and capital = 1000000),
  row(1, 1.5::numeric, 6, 1150000::bigint)::text,
  'R-06: al deshacer vuelve el ciclo anterior con sus 1,5 meses (no 2)'
);
-- La vista de la caja (recreada en la migración) sigue leyendo los préstamos nuevos.
select is(
  (select sum(c.total)::bigint from ciclos_caja c join prestamos p on p.id = c.prestamo_id
   where p.cliente_id = '00000000-0000-4000-8000-000000000291' and p.capital = 1000000),
  2300000::bigint, 'R-14: ciclos_caja da el total de los dos préstamos de 1,5 meses (1.150.000 c/u)'
);
reset role;

-- Probador T-29: más rechazos en las funciones (no solo en la tabla) -----------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000291", "role": "authenticated"}';
select throws_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      1000000, 0.5, 'semanal', 1000, 50000, 1050000, 2, 525000, 525000, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n, 'valor', 525000) order by n)
       from generate_series(1, 2) n))
    from f$$,
  '23514', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-02 (probador T-29): crear_prestamo rechaza 0,5 meses (el mínimo sigue siendo 1)'
);
select throws_ok(
  $$with f as (select (now() at time zone 'America/Bogota')::date as d)
    select crear_prestamo('00000000-0000-4000-8000-000000000291',
      1000000, 1.49, 'semanal', 1000, 149000, 1149000, 6, 191500, 191500, f.d,
      (select jsonb_agg(jsonb_build_object('numero', n, 'vence', f.d + 7 * n, 'valor', 191500) order by n)
       from generate_series(1, 6) n))
    from f$$,
  '23514', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-02 (probador T-29): crear_prestamo rechaza 1,49 meses con su mensaje (no lo redondea a 1,5)'
);
select is(
  (select count(*)::int from prestamos where meses not in (1, 1.5, 2, 2.5)
     and cliente_id in ('00000000-0000-4000-8000-000000000291', '00000000-0000-4000-8000-000000000292')),
  0, 'R-02 (probador T-29): los rechazos no dejan préstamos con 0,5, 1,25, 1,49 ni 12,5 meses'
);
-- renovar_prestamo: los mismos bordes que crear_prestamo (el préstamo quincenal de 1,5 sigue activo).
select throws_ok(
  $$select renovar_prestamo(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and frecuencia = 'quincenal' and capital = 1000000),
      100000, 0.5, 'semanal', 1000, null, 1150000, 1312500)$$,
  'PR001', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-06 (probador T-29): no se renueva a 0,5 meses'
);
select throws_ok(
  $$select renovar_prestamo(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and frecuencia = 'quincenal' and capital = 1000000),
      100000, 12.5, 'semanal', 1000, null, 1150000, 2812500)$$,
  'PR001', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-06 (probador T-29): no se renueva a 12,5 meses'
);
select throws_ok(
  $$select renovar_prestamo(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and frecuencia = 'quincenal' and capital = 1000000),
      100000, 1.49, 'semanal', 1000, null, 1150000, 1436250)$$,
  'PR001', 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).',
  'R-06 (probador T-29): no se renueva a 1,49 meses'
);
select is(
  (select row(ciclo, meses)::text from prestamos
   where cliente_id = '00000000-0000-4000-8000-000000000291' and frecuencia = 'quincenal'
     and capital = 1000000),
  row(1, 1.5::numeric)::text,
  'R-06 (probador T-29): las renovaciones rechazadas no cambian el préstamo'
);
reset role;
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000291', '00000000-0000-4000-8000-000000000292',
      300000, 0.5, 'semanal', 2000)$$,
  '23514', null, 'R-16 (probador T-29): una solicitud de 0,5 meses se rechaza'
);
select throws_ok(
  $$insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa)
    values ('00000000-0000-4000-b000-000000000291', '00000000-0000-4000-8000-000000000292',
      300000, 12.5, 'semanal', 2000)$$,
  '23514', null, 'R-16 (probador T-29): una solicitud de 12,5 meses se rechaza'
);

-- Probador T-29: renovar el préstamo de Tula de 1,5 meses con abono (reparto y arrastre) ----------
-- El préstamo aprobado: 300.000 a 1,5 meses quincenal al 20 % (dueño 10 %): total 390.000, interés
-- 90.000 (45.000 del dueño, 45.000 de Tula). Se abona una cuota (130.000): la parte del dueño es
-- floor(130.000 × 345.000 / 390.000) = 115.000, Tula cobró 15.000 y le quedan 30.000 que pasan al
-- ciclo nuevo. Se renueva con 100.000 a 1,5 meses quincenal (20 %, dueño 10 %): capital 360.000,
-- interés 108.000 (54.000 del dueño), total 468.000 en 3 cuotas de 156.000; interés de Tula del
-- ciclo 2 = 54.000 + 30.000 = 84.000. Mismos números que src/lib/renovacion.test.ts (probador T-29).
insert into abonos (prestamo_id, ciclo, valor, fecha)
select s.prestamo_id, 1, 130000, (now() at time zone 'America/Bogota')::date
from solicitudes_credito s where s.id = '00000000-0000-4000-e000-000000000291';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000291", "role": "authenticated"}';
select is(
  renovar_prestamo(
    (select prestamo_id from solicitudes_credito where id = '00000000-0000-4000-e000-000000000291'),
    100000, 1.5, 'quincenal', 2000, 1000, 260000, 468000),
  '{"ciclo": 2, "capital": 360000, "total": 468000}'::jsonb,
  'R-06 (probador T-29): renovar el préstamo de Tula a 1,5 meses: 260.000 + 100.000 = 360.000, total 468.000'
);
select is(
  (select row(p.meses, p.interes, p.interes_dueno, p.interes_trabajador_arrastrado, p.numero_cuotas,
     p.valor_cuota, p.ultima_cuota)::text
   from prestamos p join solicitudes_credito s on s.prestamo_id = p.id
   where s.id = '00000000-0000-4000-e000-000000000291'),
  row(1.5::numeric, 108000::bigint, 54000::bigint, 30000::bigint, 3, 156000::bigint, 156000::bigint)::text,
  'R-15 (probador T-29): el ciclo de 1,5 meses: interés 108.000, del dueño 54.000, arrastra 30.000 de Tula'
);
select is(
  (select array_agg(c.interes_trabajador order by c.ciclo) from ciclos_caja c
   join solicitudes_credito s on s.prestamo_id = c.prestamo_id
   where s.id = '00000000-0000-4000-e000-000000000291'),
  array[45000, 84000]::bigint[],
  'R-14 (probador T-29): ciclos_caja da a Tula 45.000 del ciclo 1 y 54.000 + 30.000 del ciclo 2'
);
select is(
  (select array_agg(row(c.total, c.abonado, c.entregado)::text order by c.ciclo) from ciclos_caja c
   join solicitudes_credito s on s.prestamo_id = c.prestamo_id
   where s.id = '00000000-0000-4000-e000-000000000291'),
  array[row(390000::bigint, 130000::bigint, 300000::bigint)::text,
        row(468000::bigint, 0::bigint, 100000::bigint)::text],
  'R-14 (probador T-29): ciclos_caja: ciclo 1 de 390.000 con 130.000 abonados; ciclo 2 de 468.000 con 100.000 entregados'
);
select is(
  (select array_agg(q.vence - p.desembolso order by q.numero) from cuotas q
   join prestamos p on p.id = q.prestamo_id and q.ciclo = p.ciclo
   join solicitudes_credito s on s.prestamo_id = p.id
   where s.id = '00000000-0000-4000-e000-000000000291'),
  array[15, 30, 45], 'R-03 (probador T-29): el ciclo renovado de 1,5 meses vence a los 15, 30 y 45 días de hoy'
);
select is(
  (select (e.datos ->> 'meses')::numeric + (e.datos -> 'anterior' ->> 'meses')::numeric from eventos e
   join solicitudes_credito s on s.prestamo_id = e.prestamo_id
   where s.id = '00000000-0000-4000-e000-000000000291' and e.tipo = 'renovacion'),
  3.0, 'R-06 (probador T-29): el evento de renovación guarda 1,5 del ciclo nuevo y 1,5 del anterior'
);
-- Deshacer: vuelve el ciclo 1 de 1,5 meses sin arrastre y con su reparto.
select lives_ok(
  $$select anular_renovacion(
      (select prestamo_id from solicitudes_credito where id = '00000000-0000-4000-e000-000000000291'),
      'Prueba probador T-29')$$,
  'R-06 (probador T-29): se deshace la renovación del préstamo de Tula'
);
select is(
  (select row(p.ciclo, p.meses, p.capital, p.interes, p.interes_dueno, p.interes_trabajador_arrastrado,
     p.numero_cuotas, p.tasa_dueno)::text
   from prestamos p join solicitudes_credito s on s.prestamo_id = p.id
   where s.id = '00000000-0000-4000-e000-000000000291'),
  row(1, 1.5::numeric, 300000::bigint, 90000::bigint, 45000::bigint, 0::bigint, 3, 1000)::text,
  'R-06 (probador T-29): al deshacer vuelve 1,5 meses (no 1 ni 2), interés 90.000 (45.000 del dueño) y sin arrastre'
);
select is(
  (select array_agg(row(c.ciclo, c.interes_trabajador, c.abonado)::text) from ciclos_caja c
   join solicitudes_credito s on s.prestamo_id = c.prestamo_id
   where s.id = '00000000-0000-4000-e000-000000000291'),
  array[row(1, 45000::bigint, 130000::bigint)::text],
  'R-14 (probador T-29): tras deshacer, ciclos_caja solo tiene el ciclo 1 (45.000 de Tula, 130.000 abonados)'
);
reset role;

-- Probador T-29: restricciones de la tabla, cada una sola (lo demás del préstamo cuadra) ----------
-- 1,25 y 0,5 meses semanal al 0 %: 5 y 2 cuotas cuadran con meses × 4, solo falla el plazo.
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-000000000291', 1000000, 1.25, 'semanal', 0, 0, 1000000,
      5, 200000, 200000, (now() at time zone 'America/Bogota')::date)$$,
  '23514', 'new row for relation "prestamos" violates check constraint "prestamos_meses_validos"',
  'R-02 (probador T-29): la tabla rechaza 1,25 meses aunque las 5 cuotas cuadren'
);
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-000000000291', 1000000, 0.5, 'semanal', 0, 0, 1000000,
      2, 500000, 500000, (now() at time zone 'America/Bogota')::date)$$,
  '23514', 'new row for relation "prestamos" violates check constraint "prestamos_meses_validos"',
  'R-02 (probador T-29): la tabla rechaza 0,5 meses aunque las 2 cuotas cuadren'
);
-- Límite de exactitud en medios meses: 10.000.000 × tasa × 3 ≤ 2^53 − 1. Con 1,5 meses la tasa
-- máxima es 300.239.975 (centésimas): pasa; con una más no. Mismos números que prestamo.test.ts.
select lives_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-000000000291', 10000000, 1.5, 'semanal', 300239975,
      450359962500, 450369962500, 6, 75061660500, 75061660000,
      (now() at time zone 'America/Bogota')::date)$$,
  'R-02 (probador T-29): 10.000.000 a 1,5 meses con la tasa límite se acepta (interés del motor)'
);
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-000000000291', 10000000, 1.5, 'semanal', 300239976,
      450359964000, 450369964000, 6, 75061660700, 75061660500,
      (now() at time zone 'America/Bogota')::date)$$,
  '23514', 'new row for relation "prestamos" violates check constraint "prestamos_calculo_seguro"',
  'R-02 (probador T-29): una centésima más de tasa pasa el límite contado en medios meses'
);
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000291", "role": "authenticated"}';
select throws_ok(
  $$select renovar_prestamo(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and frecuencia = 'quincenal' and capital = 1000000),
      8850000, 1.5, 'semanal', 300239976, null, 1150000, 450369964000)$$,
  'PR001', 'La tasa es demasiado alta para calcular el préstamo.',
  'R-06 (probador T-29): renovar_prestamo cuenta el límite de la tasa en medios meses'
);
select lives_ok(
  $$select renovar_prestamo(
      (select id from prestamos where cliente_id = '00000000-0000-4000-8000-000000000291'
         and frecuencia = 'quincenal' and capital = 1000000),
      8850000, 1.5, 'semanal', 300239975, null, 1150000, 450369962500)$$,
  'R-06 (probador T-29): con la tasa límite la renovación de 1,5 meses sí se hace'
);
reset role;

select * from finish();
rollback;
