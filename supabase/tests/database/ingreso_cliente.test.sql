-- Pruebas del ingreso del cliente y su cuenta (T-06; R-07, R-08).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);

-- Clientes del seed: Ana 1000000001 (PIN 0001), Bruno 1000000002 (PIN 0002).
create function pg_temp.ingreso(cedula text, pin text) returns text language sql as $f$
  select resultado from public.ingresar_cliente(cedula, pin)
$f$;
create function pg_temp.intentos(cedula text) returns int language sql as $f$
  select cc.intentos_fallidos from public.credenciales_clientes cc
  join public.clientes c on c.id = cc.cliente_id where c.cedula = $1
$f$;

-- R-08: entra con su cédula y los últimos 4 dígitos -----------------------------------------------
select is(
  (select cliente_id from ingresar_cliente('1000000001', '0001')),
  '00000000-0000-4000-8000-000000000001'::uuid,
  'R-08: con la cédula y el PIN correctos entra y devuelve su propio cliente'
);
select is(pg_temp.ingreso('1000000001', '1234'), 'invalido', 'R-08: un PIN errado no entra');
select is(pg_temp.intentos('1000000001'), 1, 'R-08: el PIN errado suma un intento fallido');
select is(pg_temp.ingreso('1000000001', '0001'), 'ok', 'R-08: después de un fallo, el PIN correcto entra');
select is(pg_temp.intentos('1000000001'), 0, 'R-08: entrar reinicia los intentos fallidos');
select is(pg_temp.ingreso('1000000002', '0001'), 'invalido',
  'R-08: el PIN de otro cliente no sirve (cada cédula tiene el suyo)');
select is(pg_temp.ingreso('9999999999', '9999'), 'invalido',
  'R-08: una cédula que no existe responde igual que un PIN errado');
select is(
  (select cliente_id from ingresar_cliente('9999999999', '9999')), null,
  'R-08: una cédula que no existe no devuelve ningún cliente'
);
select is(pg_temp.ingreso('1000000002', '002'), 'invalido', 'R-08: un PIN de 3 dígitos no entra');
select is(pg_temp.ingreso('1000000002', null), 'invalido', 'R-08: sin PIN no entra');

-- R-08: 5 fallos seguidos bloquean 15 minutos -----------------------------------------------------
update credenciales_clientes set intentos_fallidos = 0
where cliente_id = '00000000-0000-4000-8000-000000000002';
do $$ begin
  for i in 1..4 loop perform public.ingresar_cliente('1000000002', '1111'); end loop;
end $$;
select is(pg_temp.intentos('1000000002'), 4, 'R-08: cuatro fallos se cuentan sin bloquear');
select is(pg_temp.ingreso('1000000002', '1111'), 'bloqueado', 'R-08: el quinto fallo bloquea');
select ok(
  (select bloqueado_hasta between now() + interval '14 minutes 59 seconds'
                              and now() + interval '15 minutes 1 second'
   from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-000000000002'),
  'R-08: el bloqueo dura 15 minutos'
);
select is(pg_temp.ingreso('1000000002', '0002'), 'bloqueado',
  'R-08: mientras está bloqueado ni el PIN correcto entra');
select is(
  (select bloqueado_hasta from ingresar_cliente('1000000002', '0002')),
  (select bloqueado_hasta from credenciales_clientes
   where cliente_id = '00000000-0000-4000-8000-000000000002'),
  'R-08: el bloqueo dice hasta cuándo dura'
);
update credenciales_clientes set bloqueado_hasta = now() - interval '1 second'
where cliente_id = '00000000-0000-4000-8000-000000000002';
select is(pg_temp.ingreso('1000000002', '0002'), 'ok', 'R-08: vencido el bloqueo, el PIN correcto entra');
select ok(
  (select bloqueado_hasta is null and intentos_fallidos = 0
   from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-000000000002'),
  'R-08: entrar después del bloqueo deja la cuenta limpia'
);

-- R-07: la cuenta trae solo lo del cliente ----------------------------------------------------------
select is(
  (select jsonb_array_length(cuenta_cliente('00000000-0000-4000-8000-000000000003') -> 'prestamos')),
  2, 'R-07: Carla ve sus 2 préstamos'
);
select ok(
  (select bool_and((p ->> 'id') in ('00000000-0000-4000-9000-0000000000c1', '00000000-0000-4000-9000-0000000000c2'))
   from jsonb_array_elements(cuenta_cliente('00000000-0000-4000-8000-000000000003') -> 'prestamos') p),
  'R-07: y ninguno de otro cliente'
);
select is(
  (select (p ->> 'abonado')::bigint
   from jsonb_array_elements(cuenta_cliente('00000000-0000-4000-8000-000000000004') -> 'prestamos') p),
  247500::bigint,
  'R-07: lo abonado es solo del ciclo vigente (renovación de Diego: 3 × 82.500)'
);

-- R-08: casos de borde del contador (probador T-06) -----------------------------------------------
-- Carla 1000000003 (PIN 0003), Diego 1000000004 (PIN 0004).
select is(pg_temp.ingreso('1000000003', 'abcd'), 'invalido', 'R-08: un PIN con letras no entra');
select is(pg_temp.intentos('1000000003'), 1,
  'R-08: un PIN con formato inválido también cuenta como intento fallido');
select is(pg_temp.ingreso('1000000003', null), 'invalido', 'R-08: sin PIN no entra (Carla)');
select is(pg_temp.intentos('1000000003'), 2, 'R-08: un intento sin PIN también cuenta');
do $$ begin
  perform public.ingresar_cliente('1000000003', '00031');
  perform public.ingresar_cliente('1000000003', '');
end $$;
select is(pg_temp.ingreso('1000000003', '3'), 'bloqueado',
  'R-08: cinco fallos de formato inválido también bloquean');

-- Bloqueo en curso: los intentos no lo alargan ni lo reinician.
update credenciales_clientes
set intentos_fallidos = 0, bloqueado_hasta = now() + interval '5 minutes'
where cliente_id = '00000000-0000-4000-8000-000000000004';
do $$ begin
  for i in 1..6 loop perform public.ingresar_cliente('1000000004', '9999'); end loop;
end $$;
select ok(
  (select bloqueado_hasta = now() + interval '5 minutes' and intentos_fallidos = 0
   from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-000000000004'),
  'R-08: los intentos durante el bloqueo no lo alargan ni suman intentos'
);

-- Vencido el bloqueo, el contador arranca de cero: un fallo no vuelve a bloquear.
update credenciales_clientes set bloqueado_hasta = now() - interval '1 second'
where cliente_id = '00000000-0000-4000-8000-000000000003';
select is(pg_temp.ingreso('1000000003', '1111'), 'invalido',
  'R-08: vencido el bloqueo, un fallo no vuelve a bloquear');
select is(pg_temp.intentos('1000000003'), 1, 'R-08: y cuenta como el primer intento de la nueva serie');

-- Una cédula que no existe no cambia ninguna credencial.
create temp table antes as
  select cliente_id, intentos_fallidos, bloqueado_hasta from credenciales_clientes;
do $$ begin
  for i in 1..6 loop perform public.ingresar_cliente('9999999999', '9999'); end loop;
end $$;
select ok(
  not exists (
    select 1 from credenciales_clientes cc join antes a using (cliente_id)
    where cc.intentos_fallidos is distinct from a.intentos_fallidos
       or cc.bloqueado_hasta is distinct from a.bloqueado_hasta),
  'R-08: los intentos con una cédula que no existe no tocan ninguna credencial'
);
select is(pg_temp.ingreso('1000000001 ', '0001'), 'invalido',
  'R-08: la base compara la cédula exacta (el servidor la normaliza antes)');

-- Concurrencia: la función bloquea la fila de la credencial antes de contar. Dos sesiones a la
-- vez no se pueden simular dentro de una transacción de pgTAP; se comprueba la estructura.
select ok(
  pg_get_functiondef('public.ingresar_cliente(text, text)'::regprocedure) ~* 'for\s+update',
  'R-08 (estructural): el contador se lee con FOR UPDATE para que dos intentos simultáneos cuenten'
);

-- R-07: casos de borde de la cuenta (probador T-06) ----------------------------------------------
select is(cuenta_cliente('00000000-0000-4000-8000-0000000000ff'), null,
  'R-07: la cuenta de un id que no existe es nula');
update prestamos set estado = 'anulado' where id = '00000000-0000-4000-9000-0000000000c1';
select is(
  (select jsonb_agg(p ->> 'id')
   from jsonb_array_elements(cuenta_cliente('00000000-0000-4000-8000-000000000003') -> 'prestamos') p),
  '["00000000-0000-4000-9000-0000000000c2"]'::jsonb,
  'R-07: un préstamo anulado no aparece en la cuenta'
);

-- R-08, R-12: nadie las llama por la API ----------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.ingresar_cliente(text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.ingresar_cliente(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.cuenta_cliente(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.cuenta_cliente(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.ingresar_cliente(text, text)', 'execute')
  and has_function_privilege('service_role', 'public.cuenta_cliente(uuid)', 'execute'),
  'R-08: solo el servidor (service_role) puede validar un PIN o leer una cuenta'
);

select * from finish();
rollback;
