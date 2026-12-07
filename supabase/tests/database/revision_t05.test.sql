-- Pruebas de las correcciones de la revisión de T-05 (R-02, R-06, R-08, R-12).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

-- R-02: interés y cuota iguales a los del motor ---------------------------------------------------
-- Valores: capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota
create function pg_temp.prestamo_con(valores text) returns text language sql as $f$
  select format(
    'insert into prestamos (cliente_id, desembolso, capital, meses, frecuencia, tasa, interes, '
      'total, numero_cuotas, valor_cuota, ultima_cuota) values (%L, %L, %s)',
    '00000000-0000-4000-8000-000000000001', '2026-12-06', valores)
$f$;

-- Total, cuotas y centenas cuadran; solo el interés no es capital × tasa × meses.
select throws_ok(
  pg_temp.prestamo_con('100000, 1, ''mensual'', 1000, 10001, 110001, 1, 110100, 110001'),
  '23514', null, 'R-02: rechaza un interés distinto al del motor (10.001 en vez de 10.000)'
);
-- Suman el total y van a la centena, pero la cuota no es la del motor (82.500).
select throws_ok(
  pg_temp.prestamo_con('300000, 1, ''semanal'', 1000, 30000, 330000, 4, 82600, 82200'),
  '23514', null, 'R-02: rechaza una cuota distinta a la del motor (82.600 en vez de 82.500)'
);

select throws_ok(
  pg_temp.prestamo_con('300000, 1, ''semanal'', 1000, 30000, 330000, 0, 82500, 82500'),
  '23514', null, 'R-02: rechaza cero cuotas como restricción, no como división por cero'
);
select throws_ok(
  pg_temp.prestamo_con('10000000, 12, ''mensual'', 2000000000, 24000000000000, 24000010000000, 12, 2000000833400, 2000000832600'),
  '23514', null, 'R-02: rechaza una tasa con la que el motor no puede calcular exacto'
);

-- R-06: el ciclo nace en 1 y solo avanza de uno en uno -------------------------------------------
select throws_ok(
  $$insert into prestamos (cliente_id, ciclo, desembolso, capital, meses, frecuencia, tasa, interes,
      total, numero_cuotas, valor_cuota, ultima_cuota)
    values ('00000000-0000-4000-8000-000000000001', 2, '2026-12-06', 300000, 1, 'semanal', 1000,
      30000, 330000, 4, 82500, 82500)$$,
  '23514', null, 'R-06: un préstamo nuevo no puede empezar en el ciclo 2'
);
select throws_ok(
  $$update prestamos set ciclo = 3 where id = '00000000-0000-4000-9000-0000000000a1'$$,
  '23514', null, 'R-06: el ciclo no salta de 1 a 3'
);
select throws_ok(
  $$update prestamos set ciclo = 1 where id = '00000000-0000-4000-9000-0000000000d1'$$,
  '23514', null, 'R-06: el ciclo no baja de 2 a 1'
);
select lives_ok(
  $$update prestamos set ciclo = 2 where id = '00000000-0000-4000-9000-0000000000a1'$$,
  'R-06: el ciclo sí avanza de 1 a 2 (renovación)'
);
select lives_ok(
  $$update prestamos set estado = 'activo' where id = '00000000-0000-4000-9000-0000000000d1'$$,
  'R-06: actualizar otra columna no toca el ciclo'
);

-- R-04, R-06: el historial no se borra con el préstamo --------------------------------------------
select throws_ok(
  $$delete from prestamos where id = '00000000-0000-4000-9000-0000000000c1'$$,
  '23503', null, 'R-06: no se borra un préstamo que tiene historial (eventos)'
);

-- R-08: reenviar la misma cédula no borra el bloqueo ---------------------------------------------
update credenciales_clientes
set intentos_fallidos = 5, bloqueado_hasta = now() + interval '15 minutes'
where cliente_id = '00000000-0000-4000-8000-000000000002';
update clientes set cedula = cedula, nombre = 'Bruno Ejemplo'
where id = '00000000-0000-4000-8000-000000000002';

select ok(
  (select intentos_fallidos = 5 and bloqueado_hasta > now()
   from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-000000000002'),
  'R-08: guardar el cliente con la misma cédula no reinicia los intentos ni el bloqueo'
);

-- R-12: lo que se cree después en public no queda abierto ----------------------------------------
create table public.tabla_nueva_de_prueba (id int);
create function public.funcion_nueva_de_prueba() returns int language sql as 'select 1';

select ok(
  not has_table_privilege('anon', 'public.tabla_nueva_de_prueba', 'select'),
  'R-12: una tabla nueva no se puede leer sin sesión'
);
select ok(
  not has_table_privilege('authenticated', 'public.tabla_nueva_de_prueba', 'truncate'),
  'R-12: una tabla nueva no se puede vaciar con TRUNCATE (se salta RLS) desde una sesión'
);
select ok(
  not has_function_privilege('anon', 'public.funcion_nueva_de_prueba()', 'execute')
  and not has_function_privilege('authenticated', 'public.funcion_nueva_de_prueba()', 'execute'),
  'R-12: una función nueva no se puede ejecutar por la API salvo que se otorgue a mano'
);

select * from finish();
rollback;
