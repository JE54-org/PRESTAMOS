-- Pruebas de la base (T-05, probador): integridad referencial, escalada de rol, escritura por la
-- API y coherencia de los datos sintéticos (R-01, R-04, R-08, R-12; base para R-06).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(46);

-- Integridad referencial y llaves -----------------------------------------------------------------
select throws_ok(
  $$insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
    values ('00000000-0000-4000-9000-0000000000a1', 1, 1, '2026-12-31', 1000)$$,
  '23505', null, 'R-03: no puede haber dos cuotas con el mismo préstamo, ciclo y número'
);
select is(
  (select count(distinct ciclo)::int from cuotas
   where prestamo_id = '00000000-0000-4000-9000-0000000000d1' and numero = 1),
  2, 'R-06: el mismo número de cuota sí se repite en otro ciclo (préstamo renovado del seed)'
);
select throws_ok(
  $$insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
    values ('00000000-0000-4000-9000-0000000000a1', 1, 99, '2026-12-31', 0)$$,
  '23514', null, 'R-03: una cuota debe valer más que cero'
);
select throws_ok(
  $$insert into abonos (prestamo_id, ciclo, valor, fecha)
    values ('00000000-0000-4000-9000-00000000ffff', 1, 1000, '2026-12-06')$$,
  '23503', null, 'R-04: no se puede abonar a un préstamo que no existe'
);
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-00000000ffff', 300000, 1, 'mensual', 1000, 30000, 330000,
      1, 330000, 330000, '2026-12-06')$$,
  '23503', null, 'R-02: no se puede crear un préstamo para un cliente que no existe'
);
-- Cliente con un préstamo sin abonos: así el bloqueo tiene que venir de clientes → préstamos.
insert into clientes (id, cedula, nombre, telefono, direccion, barrio)
values ('00000000-0000-4000-8000-0000000000e0', '81810000', 'Sin abonos', '300', 'Calle', 'Barrio');
insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
    numero_cuotas, valor_cuota, ultima_cuota, desembolso)
values ('00000000-0000-4000-8000-0000000000e0', 300000, 1, 'mensual', 1000, 30000, 330000,
    1, 330000, 330000, '2026-12-06');
select throws_ok(
  $$delete from clientes where id = '00000000-0000-4000-8000-0000000000e0'$$,
  '23503', null, 'R-01: no se puede borrar un cliente que tiene préstamos (aunque no tengan abonos)'
);
select throws_ok(
  $$delete from prestamos where id = '00000000-0000-4000-9000-0000000000a1'$$,
  '23503', null, 'R-04: no se puede borrar un préstamo que tiene abonos'
);
select throws_ok(
  $$insert into prestamos (cliente_id, capital, meses, frecuencia, tasa, interes, total,
      numero_cuotas, valor_cuota, ultima_cuota, desembolso)
    values ('00000000-0000-4000-8000-000000000001', 300000, 1, 'semanal', 1000, 30000, 330000,
      4, 82400, 82800, '2026-12-06')$$,
  '23514', null, 'R-02: la última cuota no puede ser mayor que las demás (aunque sumen el total)'
);
select throws_ok(
  $$update credenciales_clientes set intentos_fallidos = -1
    where cliente_id = '00000000-0000-4000-8000-000000000001'$$,
  '23514', null, 'R-08: los intentos fallidos no pueden ser negativos'
);

-- R-08: el PIN con hash ---------------------------------------------------------------------------
insert into clientes (id, cedula, nombre, telefono, direccion, barrio) values
  ('00000000-0000-4000-8000-0000000000e1', '71230007', 'Pin Uno', '300', 'Calle', 'Barrio'),
  ('00000000-0000-4000-8000-0000000000e2', '99990007', 'Pin Dos', '300', 'Calle', 'Barrio');

select ok(
  (select bool_and(pin_hash like '$2_$%' and crypt('0007', pin_hash) = pin_hash
                   and crypt('0070', pin_hash) <> pin_hash)
   from credenciales_clientes
   where cliente_id in ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e2')),
  'R-08: el PIN se guarda con bcrypt, conserva los ceros y rechaza otro PIN'
);
select isnt(
  (select pin_hash from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-0000000000e1'),
  (select pin_hash from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-0000000000e2'),
  'R-08: dos clientes con el mismo PIN tienen hash distinto (sal propia)'
);

create temp table hash_antes as
  select pin_hash from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-0000000000e1';
update credenciales_clientes set intentos_fallidos = 2
  where cliente_id = '00000000-0000-4000-8000-0000000000e1';
update clientes set nombre = 'Pin Uno Editado', telefono = '301'
  where id = '00000000-0000-4000-8000-0000000000e1';
select ok(
  (select c.pin_hash = h.pin_hash and c.intentos_fallidos = 2
   from credenciales_clientes c, hash_antes h
   where c.cliente_id = '00000000-0000-4000-8000-0000000000e1'),
  'R-08: editar datos del cliente que no son la cédula no cambia el PIN ni reinicia intentos'
);

delete from clientes where id = '00000000-0000-4000-8000-0000000000e2';
select is(
  (select count(*)::int from credenciales_clientes where cliente_id = '00000000-0000-4000-8000-0000000000e2'),
  0, 'R-08: al borrar un cliente sin préstamos se borra su credencial'
);

-- Funciones: privilegios ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'public.sincronizar_pin_cliente()', 'execute')
  and not has_function_privilege('authenticated', 'public.sincronizar_pin_cliente()', 'execute'),
  'R-08: la API no puede ejecutar la función que escribe el PIN'
);
select ok(
  (select prosecdef and proconfig @> array['search_path=""']
   from pg_proc where oid = 'public.es_admin()'::regprocedure),
  'R-12: es_admin fija search_path vacío (no se puede suplantar con otro esquema)'
);

-- R-12: usuarios de prueba --------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000011', 'admin.integridad@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000012', 'sin.rol.integridad@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000013', 'cobrador.integridad@ejemplo.test');
-- Desde T-14a un cobrador siempre está enlazado a un trabajador (perfiles_cobrador_con_trabajador).
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000000013', 'Trabajador integridad', '3000000013');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000000011', 'Admin integridad', 'admin', null),
  ('00000000-0000-4000-a000-000000000013', 'Cobrador integridad', 'cobrador', '00000000-0000-4000-b000-000000000013');

select throws_ok(
  $$insert into perfiles (id, nombre, rol) values ('00000000-0000-4000-a000-000000000012', 'X', 'dueño')$$,
  '22P02', null, 'R-12: un perfil no acepta un rol que no existe'
);

-- Sin sesión (anon) --------------------------------------------------------------------------------
set local role anon;
select throws_ok(format('select count(*) from public.%I', t), '42501', null,
  format('R-12: sin sesión no se puede leer %s', t))
from unnest(array['perfiles', 'credenciales_clientes', 'cuotas', 'abonos', 'eventos']) as t;
select throws_ok(
  $$insert into public.clientes (cedula, nombre, telefono, direccion, barrio)
    values ('44445555', 'Anónimo', '300', 'Calle', 'Barrio')$$,
  '42501', null, 'R-12: sin sesión no se pueden crear clientes'
);
select throws_ok($$delete from public.abonos$$, '42501', null,
  'R-12: sin sesión no se pueden borrar abonos');
select throws_ok('select public.es_admin()', '42501', null,
  'R-12: sin sesión ni siquiera se puede ejecutar es_admin');
reset role;

-- Autenticado sin perfil: no cambia nada aunque lo intente ------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000012", "role": "authenticated"}';
select is(public.es_admin(), false, 'R-12: es_admin responde falso para un usuario sin perfil');
select is((select count(*)::int from public.perfiles), 0,
  'R-12: un usuario sin perfil no ve perfiles de otros');
select throws_ok(
  $$insert into public.perfiles (id, nombre, rol)
    values ('00000000-0000-4000-a000-000000000012', 'Me hago admin', 'admin')$$,
  '42501', null, 'R-12: un usuario sin perfil no puede darse el rol de administrador'
);
select throws_ok(
  $$insert into public.abonos (prestamo_id, ciclo, valor, fecha)
    values ('00000000-0000-4000-9000-0000000000a1', 1, 1000, '2026-12-06')$$,
  '42501', null, 'R-12: un usuario sin perfil no puede registrar abonos'
);
update public.clientes set nombre = 'Alterado por intruso';
delete from public.cuotas;
delete from public.prestamos;
reset role;
select is((select count(*)::int from clientes where nombre = 'Alterado por intruso'), 0,
  'R-12: un usuario sin perfil no puede editar clientes');
select is((select count(*)::int from cuotas), 31,
  'R-12: un usuario sin perfil no puede borrar cuotas (siguen las 31 del seed)');
select is((select count(*)::int from prestamos), 6,
  'R-12: un usuario sin perfil no puede borrar préstamos');

-- Cobrador: ve su perfil, no la cartera del dueño, y no se sube de rol -----------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000013", "role": "authenticated"}';
select is((select count(*)::int from public.perfiles), 1, 'R-12: el cobrador solo ve su propio perfil');
select is((select count(*)::int from public.prestamos), 0, 'R-12: el cobrador no ve préstamos que no son de su trabajador');
update public.perfiles set rol = 'admin' where id = '00000000-0000-4000-a000-000000000013';
reset role;
select is((select rol::text from perfiles where id = '00000000-0000-4000-a000-000000000013'), 'cobrador',
  'R-12: el cobrador no puede cambiarse a administrador');

-- Administrador: gestiona la cartera, pero no toca credenciales ------------------------------------
-- Total real de perfiles (la base local puede tener el administrador de `npm run db:admin`).
create temp table total_perfiles as select count(*)::int as n from public.perfiles;
grant select on total_perfiles to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000011", "role": "authenticated"}';
select is((select count(*)::int from public.prestamos), 6, 'R-12: el administrador ve todos los préstamos (5 del seed + 1 de esta prueba)');
select is((select count(*)::int from public.perfiles), (select n from total_perfiles),
  'R-12: el administrador ve todos los perfiles');
select lives_ok(
  $$insert into public.clientes (id, cedula, nombre, telefono, direccion, barrio)
    values ('00000000-0000-4000-8000-0000000000e3', '55556666', 'Alta por admin', '300', 'Calle', 'Barrio')$$,
  'R-01: el administrador puede crear un cliente por la API'
);
select throws_ok(
  $$update public.credenciales_clientes set pin_hash = 'x'$$,
  '42501', null, 'R-08: el administrador no puede cambiar hash de PIN por la API'
);
select throws_ok(
  $$insert into public.credenciales_clientes (cliente_id, pin_hash)
    values ('00000000-0000-4000-8000-0000000000e3', 'x')$$,
  '42501', null, 'R-08: el administrador no puede crear credenciales por la API'
);
select throws_ok(
  $$delete from public.credenciales_clientes$$,
  '42501', null, 'R-08: el administrador no puede borrar credenciales por la API'
);
reset role;
select ok(
  (select crypt('6666', pin_hash) = pin_hash from credenciales_clientes
   where cliente_id = '00000000-0000-4000-8000-0000000000e3'),
  'R-08: el cliente creado por el administrador recibe su PIN aunque él no pueda escribir credenciales'
);

-- Coherencia de los datos sintéticos (seed) --------------------------------------------------------
select is(
  (select count(*)::int from clientes c
   where not exists (select 1 from credenciales_clientes k where k.cliente_id = c.id)),
  0, 'R-08: todo cliente tiene credencial'
);
select is_empty(
  $$select p.id from prestamos p
    left join cuotas q on q.prestamo_id = p.id and q.ciclo = p.ciclo
    where p.id::text like '00000000-0000-4000-9000-%'
    group by p.id, p.total, p.numero_cuotas
    having coalesce(sum(q.valor), 0) <> p.total or count(q.numero) <> p.numero_cuotas
      or min(q.numero) <> 1 or max(q.numero) <> p.numero_cuotas$$,
  'R-03: en el seed, las cuotas del ciclo vigente suman el total y van de 1 a numero_cuotas'
);
select is_empty(
  $$select q.prestamo_id, q.ciclo, q.numero from cuotas q
    join prestamos p on p.id = q.prestamo_id
    where q.ciclo > p.ciclo
       or q.vence <= p.desembolso and q.ciclo = p.ciclo
       or exists (select 1 from cuotas r where r.prestamo_id = q.prestamo_id and r.ciclo = q.ciclo
                  and r.numero < q.numero and r.vence >= q.vence)$$,
  'R-03: en el seed, las cuotas vencen después del desembolso, en orden y sin ciclos futuros'
);
select is_empty(
  $$select a.prestamo_id, a.ciclo from abonos a
    join prestamos p on p.id = a.prestamo_id
    group by a.prestamo_id, a.ciclo, p.ciclo
    having a.ciclo > p.ciclo
       or sum(a.valor) > (select sum(q.valor) from cuotas q
                          where q.prestamo_id = a.prestamo_id and q.ciclo = a.ciclo)$$,
  'R-04: en el seed, ningún ciclo tiene abonos de más ni abonos de un ciclo inexistente'
);
select ok(
  (select (datos ->> 'saldo_anterior')::bigint = 330000 - (select sum(valor) from abonos
     where prestamo_id = e.prestamo_id and ciclo = 1)
     and (datos ->> 'saldo_anterior')::bigint + (datos ->> 'entregado')::bigint
         = (datos ->> 'capital_nuevo')::bigint
   from eventos e where tipo = 'renovacion' and prestamo_id = '00000000-0000-4000-9000-0000000000d1'),
  'R-06: en el seed, la renovación cuadra: saldo anterior + entregado = capital nuevo'
);

select * from finish();
rollback;
