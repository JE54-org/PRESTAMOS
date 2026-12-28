-- Pruebas de eliminar un crédito del todo (T-33; R-02, R-12, R-14).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Las fechas salen de hoy en Colombia. Las cuentas se hacen solo sobre los datos de esta prueba.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(53);

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000330001', 'admin.t33@ejemplo.test'),
  ('00000000-0000-4000-a000-000000330002', 'pedro.t33@ejemplo.test');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000330001', 'Pedro T33', '3003300001');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000330001', 'Administrador T33', 'admin', null),
  ('00000000-0000-4000-a000-000000330002', 'Pedro T33', 'cobrador', '00000000-0000-4000-b000-000000330001');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-c000-000000330001', '7330000001', 'Cliente T33', '3003300011', 'Calle 1', 'Centro', null),
  ('00000000-0000-4000-c000-000000330002', '7330000002', 'Cliente de Pedro T33', '3003300012', 'Calle 2', 'Centro', '00000000-0000-4000-b000-000000330001');

-- Todos: 100.000 a 1 mes, quincenal, al 20 % → 120.000 en 2 cuotas de 60.000; hace 20 días.
-- P1 renovado (ciclo 2) · P2 pagado · P3 de Pedro, con solicitud y pagos · P4 anulado ·
-- P5 y P6 no se eliminan: son del mismo cliente que P1 y que P3.
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas,
  valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
select ('00000000-0000-4000-d000-00000033000' || n)::uuid,
  case when n in (3, 6) then '00000000-0000-4000-c000-000000330002'::uuid else '00000000-0000-4000-c000-000000330001'::uuid end,
  100000, 1, 'quincenal', 2000, 20000, 120000, 2, 60000, 60000, (select d from hoy) - 20,
  case when n in (3, 6) then '00000000-0000-4000-b000-000000330001'::uuid end,
  case when n in (3, 6) then 1000 end
from generate_series(1, 6) as n;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-d000-00000033000' || n)::uuid, 1, q, (select d from hoy) - 20 + 15 * q, 60000
from generate_series(1, 6) as n, generate_series(1, 2) as q;
insert into eventos (prestamo_id, tipo, datos)
select id, 'creacion', jsonb_build_object('capital', capital, 'desembolso', desembolso,
  'interes_trabajador', interes - interes_dueno)
from prestamos where id::text like '00000000-0000-4000-d000-00000033000%';

-- P1: abonó 70.000 y, debiendo 50.000, se renovó con 50.000 más; en el ciclo 2 abonó 10.000.
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-d000-000000330001', 1, 70000, (select d from hoy) - 10),
  ('00000000-0000-4000-d000-000000330002', 1, 120000, (select d from hoy) - 4),
  ('00000000-0000-4000-d000-000000330005', 1, 30000, (select d from hoy) - 4);
update prestamos set ciclo = 2, desembolso = (select d from hoy) - 5
where id = '00000000-0000-4000-d000-000000330001';
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select '00000000-0000-4000-d000-000000330001', 2, q, (select d from hoy) - 5 + 15 * q, 60000
from generate_series(1, 2) as q;
insert into eventos (prestamo_id, tipo, datos) values
  ('00000000-0000-4000-d000-000000330001', 'renovacion',
   jsonb_build_object('ciclo', 2, 'saldo_anterior', 50000, 'entregado', 50000,
     'capital_nuevo', 100000, 'desembolso', (select d from hoy) - 5));
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-d000-000000330001', 2, 10000, (select d from hoy) - 1);
update prestamos set estado = 'pagado' where id = '00000000-0000-4000-d000-000000330002';
update prestamos set estado = 'anulado' where id = '00000000-0000-4000-d000-000000330004';

-- P3 salió de una solicitud aprobada; hay otra solicitud pendiente del mismo cliente.
insert into solicitudes_credito (id, trabajador_id, cliente_id, capital, meses, frecuencia, tasa, estado, prestamo_id, resuelto_en) values
  ('00000000-0000-4000-e000-000000330001', '00000000-0000-4000-b000-000000330001', '00000000-0000-4000-c000-000000330002',
   100000, 1, 'quincenal', 2000, 'aprobada', '00000000-0000-4000-d000-000000330003', now()),
  ('00000000-0000-4000-e000-000000330002', '00000000-0000-4000-b000-000000330001', '00000000-0000-4000-c000-000000330002',
   100000, 1, 'quincenal', 2000, 'pendiente', null, null);
insert into pagos_trabajadores (trabajador_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000330001', 5000, (select d from hoy));
insert into movimientos_caja (tipo, valor, fecha) values ('ingreso', 1000000, (select d from hoy) - 30);

-- Pedro registra tres pagos de P3 (uno se aprueba, uno se rechaza y uno queda pendiente) y uno de P6.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000330002", "role": "authenticated"}';
insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000330001', '00000000-0000-4000-d000-000000330003', 40000, (select d from hoy) - 2),
  ('00000000-0000-4000-b000-000000330001', '00000000-0000-4000-d000-000000330003', 20000, (select d from hoy) - 1),
  ('00000000-0000-4000-b000-000000330001', '00000000-0000-4000-d000-000000330003', 15000, (select d from hoy)),
  ('00000000-0000-4000-b000-000000330001', '00000000-0000-4000-d000-000000330006', 25000, (select d from hoy));
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000330001", "role": "authenticated"}';
select aprobar_cobro_trabajador(id) from cobros_trabajador
where prestamo_id = '00000000-0000-4000-d000-000000330003' and valor = 40000;
select rechazar_cobro_trabajador(id, 'No llegó') from cobros_trabajador
where prestamo_id = '00000000-0000-4000-d000-000000330003' and valor = 20000;
reset role;

-- Todo lo que cuelga de un préstamo, para comparar la copia y lo que no se toca.
create function pg_temp.foto(p uuid) returns jsonb language sql as $$
  select jsonb_build_object(
    'prestamo', (select to_jsonb(x) from public.prestamos x where id = p),
    'cuotas', (select coalesce(jsonb_agg(to_jsonb(x) order by ciclo, numero), '[]') from public.cuotas x where prestamo_id = p),
    'abonos', (select coalesce(jsonb_agg(to_jsonb(x) order by ciclo, fecha, creado_en, id), '[]') from public.abonos x where prestamo_id = p),
    'eventos', (select coalesce(jsonb_agg(to_jsonb(x) order by id), '[]') from public.eventos x where prestamo_id = p),
    'cobros_trabajador', (select coalesce(jsonb_agg(to_jsonb(x) order by creado_en, id), '[]') from public.cobros_trabajador x where prestamo_id = p),
    'solicitud', (select to_jsonb(x) from public.solicitudes_credito x where prestamo_id = p));
$$;
create function pg_temp.vacio() returns jsonb language sql as $$
  select '{"prestamo": null, "cuotas": [], "abonos": [], "eventos": [], "cobros_trabajador": [], "solicitud": null}'::jsonb;
$$;
create temporary table fotos on commit drop as
select n, pg_temp.foto(('00000000-0000-4000-d000-00000033000' || n)::uuid) as foto from generate_series(1, 6) as n;
-- El último evento de cada préstamo, como lo ve la pantalla.
create temporary table ultimos on commit drop as
select n, (select max(id) from eventos
  where prestamo_id = ('00000000-0000-4000-d000-00000033000' || n)::uuid) as evento
from generate_series(1, 6) as n;
grant select on ultimos to authenticated, anon;
create temporary table otros on commit drop as
select
  (select jsonb_agg(to_jsonb(c) order by id) from clientes c where cedula like '733000000%') as clientes,
  (select jsonb_agg(to_jsonb(c)) from pagos_trabajadores c where trabajador_id = '00000000-0000-4000-b000-000000330001') as pagos;

-- Permisos ----------------------------------------------------------------------------------------
select is((select relrowsecurity from pg_class where oid = 'public.prestamos_eliminados'::regclass), true,
  'R-12: la tabla de copias tiene RLS');
select table_privs_are('public', 'prestamos_eliminados', 'anon', array[]::text[],
  'R-12: sin sesión no hay ningún permiso sobre las copias');
select table_privs_are('public', 'prestamos_eliminados', 'authenticated', array['SELECT'],
  'R-12: con sesión, las copias son de solo lectura');
select table_privs_are('public', 'prestamos_eliminados', 'service_role', array['SELECT'],
  'R-12: la clave secreta tampoco escribe las copias');
select ok(not has_function_privilege('anon', 'public.eliminar_prestamo(uuid, integer, bigint, bigint, bigint, text)', 'execute'),
  'R-12: sin sesión no se eliminan créditos');
select ok(has_function_privilege('authenticated', 'public.eliminar_prestamo(uuid, integer, bigint, bigint, bigint, text)', 'execute'),
  'R-02: con sesión se puede llamar (la función revisa el rol)');
select ok(
  (select prosecdef and proconfig @> array['search_path=""'] from pg_proc
   where oid = 'public.eliminar_prestamo(uuid, integer, bigint, bigint, bigint, text)'::regprocedure),
  'R-12: security definer con search_path vacío');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 2, 80000, 0, (select evento from ultimos where n = 1), 'fue un error')$$,
  '42501', null, 'R-12: anon no elimina');
select throws_ok($$select 1 from prestamos_eliminados$$, '42501', null, 'R-12: anon no lee las copias');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000330002", "role": "authenticated"}';
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330003', 1, 40000, 15000, (select evento from ultimos where n = 3), 'fue un error')$$,
  '42501', 'Solo el administrador elimina créditos', 'R-12: el trabajador no elimina ni su propio crédito');
select throws_ok(
  $$select eliminar_prestamo(gen_random_uuid(), 1, 0, 0, 0, '')$$,
  '42501', null, 'R-12: el rol se revisa antes que todo lo demás');

-- Validación: no cambia nada ----------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000330001", "role": "authenticated"}';
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 2, 80000, 0, (select evento from ultimos where n = 1), '  no  ')$$,
  'PR001', 'Escribe por qué lo eliminas (de 3 a 200 letras).', 'R-02: motivo muy corto (sin contar espacios)');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 2, 80000, 0, (select evento from ultimos where n = 1), null)$$,
  'PR001', null, 'R-02: sin motivo');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 2, 80000, 0, (select evento from ultimos where n = 1), repeat('a', 201))$$,
  'PR001', null, 'R-02: motivo de más de 200 letras');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 1, 80000, 0, (select evento from ultimos where n = 1), 'fue un error')$$,
  'PR001', 'El crédito cambió mientras lo revisabas. Recarga la ficha y mira las cifras antes de eliminarlo.',
  'R-02: el ciclo visto no es el de ahora');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 2, 10000, 0, (select evento from ultimos where n = 1), 'fue un error')$$,
  'PR001', null, 'R-02: lo abonado visto cuenta todos los ciclos, no solo el vigente');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', null, null, 0, (select evento from ultimos where n = 1), 'fue un error')$$,
  'PR001', null, 'R-02: sin lo visto no se elimina');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-0000003300ff', 1, 0, 0, 0, 'fue un error')$$,
  'PR001', 'Ese crédito no existe o ya se eliminó.', 'R-02: un crédito que no existe');
reset role;
select is(pg_temp.foto('00000000-0000-4000-d000-000000330001'), (select foto from fotos where n = 1),
  'R-02: tras los rechazos el crédito está intacto');
select is((select count(*)::int from prestamos_eliminados where cliente_id = '00000000-0000-4000-c000-000000330001'), 0,
  'R-02: y no quedó ninguna copia');

-- P1, renovado --------------------------------------------------------------------------------------
select is((select count(*)::int from ciclos_caja where prestamo_id = '00000000-0000-4000-d000-000000330001'), 2,
  'R-14: antes de eliminar, la caja cuenta sus dos ciclos');
set local role authenticated;
select lives_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 2, 80000, 0, (select evento from ultimos where n = 1), '  Me equivoqué de cliente ')$$,
  'R-02: el administrador elimina un crédito renovado');
select results_eq(
  $$select cliente_id, motivo, eliminado_por, eliminado_en = now() from prestamos_eliminados
    where prestamo_id = '00000000-0000-4000-d000-000000330001'$$,
  $$values ('00000000-0000-4000-c000-000000330001'::uuid, 'Me equivoqué de cliente',
    '00000000-0000-4000-a000-000000330001'::uuid, true)$$,
  'R-02: el administrador ve la copia con cliente, motivo limpio, quién y cuándo');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330001', 2, 80000, 0, (select evento from ultimos where n = 1), 'fue un error')$$,
  'PR001', 'Ese crédito no existe o ya se eliminó.', 'R-02: no se elimina dos veces');
reset role;
select is(pg_temp.foto('00000000-0000-4000-d000-000000330001'), pg_temp.vacio(),
  'R-02: no queda nada del crédito renovado');
select is((select copia from prestamos_eliminados where prestamo_id = '00000000-0000-4000-d000-000000330001'),
  (select foto from fotos where n = 1), 'R-02: la copia tiene todo lo borrado, de los dos ciclos');
select is((select count(*)::int from ciclos_caja where prestamo_id = '00000000-0000-4000-d000-000000330001'), 0,
  'R-14: la caja ya no lo cuenta');

-- P2, pagado, y P4, anulado ------------------------------------------------------------------------
set local role authenticated;
select lives_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330002', 1, 120000, 0, (select evento from ultimos where n = 2), 'Repetido')$$,
  'R-02: se elimina un crédito pagado');
select lives_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330004', 1, 0, 0, (select evento from ultimos where n = 4), 'Repetido')$$,
  'R-02: se elimina un crédito anulado, sin abonos');
reset role;
select is(pg_temp.foto('00000000-0000-4000-d000-000000330002'), pg_temp.vacio(), 'R-02: no queda nada del pagado');
select is(pg_temp.foto('00000000-0000-4000-d000-000000330004'), pg_temp.vacio(), 'R-02: no queda nada del anulado');
select is((select copia from prestamos_eliminados where prestamo_id = '00000000-0000-4000-d000-000000330002'),
  (select foto from fotos where n = 2), 'R-02: copia completa del pagado');
select is((select copia from prestamos_eliminados where prestamo_id = '00000000-0000-4000-d000-000000330004'),
  (select foto from fotos where n = 4), 'R-02: copia completa del anulado (listas vacías)');

-- P3, de un trabajador ------------------------------------------------------------------------------
select is(
  (select array_agg(c ->> 'estado' order by c ->> 'estado') from fotos, jsonb_array_elements(foto -> 'cobros_trabajador') c where n = 3),
  array['aprobado', 'pendiente', 'rechazado'], 'R-16: P3 tiene pagos en los tres estados');
set local role authenticated;
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330003', 1, 40000, null, (select evento from ultimos where n = 3), 'Repetido')$$,
  'PR001', null, 'R-16: sin lo pendiente visto no se elimina');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330003', 1, 40000, 15000, null, 'Repetido')$$,
  'PR001', null, 'R-02: sin el evento visto no se elimina');
-- Entra un pago de Pedro después de abrir la ficha: ni el ciclo, ni lo abonado, ni los eventos cambian.
savepoint pago_nuevo;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000330002", "role": "authenticated"}';
insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000330001', '00000000-0000-4000-d000-000000330003', 7000, (select d from hoy));
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000330001", "role": "authenticated"}';
select is((select max(id) from eventos where prestamo_id = '00000000-0000-4000-d000-000000330003'),
  (select evento from ultimos where n = 3), 'R-16: registrar un pago no deja evento');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330003', 1, 40000, 15000, (select evento from ultimos where n = 3), 'Repetido')$$,
  'PR001', 'El crédito cambió mientras lo revisabas. Recarga la ficha y mira las cifras antes de eliminarlo.',
  'R-16: un pago nuevo que la pantalla no mostró no se borra');
rollback to savepoint pago_nuevo;
-- Un evento nuevo sin cambio de ciclo, abonado ni pendientes (p. ej. una renovación corregida).
savepoint evento_nuevo;
insert into eventos (prestamo_id, tipo, datos)
values ('00000000-0000-4000-d000-000000330003', 'renovacion', '{"ciclo": 1}');
select throws_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330003', 1, 40000, 15000, (select evento from ultimos where n = 3), 'Repetido')$$,
  'PR001', 'El crédito cambió mientras lo revisabas. Recarga la ficha y mira las cifras antes de eliminarlo.',
  'R-02: un evento nuevo que la pantalla no vio no deja eliminar');
rollback to savepoint evento_nuevo;
reset role;
select is(pg_temp.foto('00000000-0000-4000-d000-000000330003'), (select foto from fotos where n = 3),
  'R-02: tras esos rechazos el crédito está intacto');
-- Un préstamo sin eventos se ve con 0.
savepoint sin_eventos;
delete from eventos where prestamo_id = '00000000-0000-4000-d000-000000330005';
set local role authenticated;
select lives_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330005', 1, 30000, 0, 0, 'Repetido')$$,
  'R-02: un crédito sin eventos se elimina con evento visto 0');
rollback to savepoint sin_eventos;
set local role authenticated;
select lives_ok(
  $$select eliminar_prestamo('00000000-0000-4000-d000-000000330003', 1, 40000, 15000, (select evento from ultimos where n = 3), 'Repetido')$$,
  'R-16: se elimina el crédito de un trabajador con pagos y solicitud de origen');
reset role;
select is(pg_temp.foto('00000000-0000-4000-d000-000000330003'), pg_temp.vacio(),
  'R-16: no quedan sus pagos ni su solicitud');
select is((select copia from prestamos_eliminados where prestamo_id = '00000000-0000-4000-d000-000000330003'),
  (select foto from fotos where n = 3), 'R-16: la copia guarda también los pagos y la solicitud');
select is((select estado::text from solicitudes_credito where id = '00000000-0000-4000-e000-000000330002'), 'pendiente',
  'R-16: otra solicitud del mismo cliente no se toca');
select is(
  (select jsonb_agg(to_jsonb(c)) from pagos_trabajadores c where trabajador_id = '00000000-0000-4000-b000-000000330001'),
  (select pagos from otros), 'R-18: lo ya pagado al trabajador no se toca');

-- Lo que no se toca ---------------------------------------------------------------------------------
select is(pg_temp.foto('00000000-0000-4000-d000-000000330005'), (select foto from fotos where n = 5),
  'R-02: el otro crédito del mismo cliente queda igual');
select is(pg_temp.foto('00000000-0000-4000-d000-000000330006'), (select foto from fotos where n = 6),
  'R-16: el otro crédito del trabajador queda igual, con su pago pendiente');
select is((select jsonb_agg(to_jsonb(c) order by id) from clientes c where cedula like '733000000%'),
  (select clientes from otros), 'R-01: los clientes se conservan');

-- Las copias, por la API -----------------------------------------------------------------------------
set local role authenticated;
select throws_ok(
  $$insert into prestamos_eliminados (prestamo_id, cliente_id, copia, motivo)
    values (gen_random_uuid(), '00000000-0000-4000-c000-000000330001', '{}', 'inventada')$$,
  '42501', null, 'R-12: ni el administrador inserta copias directo');
select throws_ok($$update prestamos_eliminados set motivo = 'otro' where cliente_id = '00000000-0000-4000-c000-000000330001'$$,
  '42501', null, 'R-12: ni las cambia');
select throws_ok($$delete from prestamos_eliminados where cliente_id = '00000000-0000-4000-c000-000000330001'$$,
  '42501', null, 'R-12: ni las borra');
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000330002", "role": "authenticated"}';
select is_empty($$select 1 from prestamos_eliminados$$, 'R-12: el trabajador no ve las copias');
reset role;

select * from finish();
rollback;
