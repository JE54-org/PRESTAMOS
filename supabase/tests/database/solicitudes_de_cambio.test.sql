-- Pruebas de las solicitudes de cambio del trabajador (T-32; R-16, R-06, R-04, R-01, R-12).
-- Corren con `npx supabase test db`; todo va en una transacción que se deshace y solo mira sus datos.
-- Préstamos: 100.000 a 1 mes, quincenal, cliente al 20 % y dueño al 10 % → 120.000 en 2 cuotas de
-- 60.000; desembolso hace 20 días.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select no_plan();

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000320001', 'admin.t32@ejemplo.test'),
  ('00000000-0000-4000-a000-000000320002', 'pedro.t32@ejemplo.test'),
  ('00000000-0000-4000-a000-000000320003', 'luisa.t32@ejemplo.test');
insert into trabajadores (id, nombre, telefono) values
  ('00000000-0000-4000-b000-000000320001', 'Pedro T32', '3003200001'),
  ('00000000-0000-4000-b000-000000320002', 'Luisa T32', '3003200002');
insert into perfiles (id, nombre, rol, trabajador_id) values
  ('00000000-0000-4000-a000-000000320001', 'Administrador T32', 'admin', null),
  ('00000000-0000-4000-a000-000000320002', 'Pedro T32', 'cobrador', '00000000-0000-4000-b000-000000320001'),
  ('00000000-0000-4000-a000-000000320003', 'Luisa T32', 'cobrador', '00000000-0000-4000-b000-000000320002');
-- C1 y C3 de Pedro, C2 de Luisa, C4 del dueño.
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-c000-000000320001', '7320000001', 'Cliente Uno T32', '3003200011', 'Calle 1', 'Centro', '00000000-0000-4000-b000-000000320001'),
  ('00000000-0000-4000-c000-000000320002', '7320000002', 'Cliente Dos T32', '3003200012', 'Calle 2', 'Centro', '00000000-0000-4000-b000-000000320002'),
  ('00000000-0000-4000-c000-000000320003', '7320000003', 'Cliente Tres T32', '3003200013', 'Calle 3', 'Centro', '00000000-0000-4000-b000-000000320001'),
  ('00000000-0000-4000-c000-000000320004', '7320000004', 'Cliente Cuatro T32', '3003200014', 'Calle 4', 'Centro', null);

-- P2 es de Luisa; los demás, de Pedro. P3 está pagado (abono de 120.000). P1 y P8 tienen un abono de 20.000.
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas,
  valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
select ('00000000-0000-4000-d000-00000032000' || n)::uuid,
  case when n = 2 then '00000000-0000-4000-c000-000000320002'::uuid else '00000000-0000-4000-c000-000000320001'::uuid end,
  100000, 1, 'quincenal', 2000, 20000, 120000, 2, 60000, 60000, (select d from hoy) - 20,
  case when n = 2 then '00000000-0000-4000-b000-000000320002'::uuid else '00000000-0000-4000-b000-000000320001'::uuid end,
  1000
from generate_series(1, 9) as n;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-d000-00000032000' || n)::uuid, 1, q, (select d from hoy) - 20 + 15 * q, 60000
from generate_series(1, 9) as n, generate_series(1, 2) as q;
insert into abonos (id, prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-f000-000000320001', '00000000-0000-4000-d000-000000320001', 1, 20000, (select d from hoy) - 5),
  ('00000000-0000-4000-f000-000000320002', '00000000-0000-4000-d000-000000320002', 1, 20000, (select d from hoy) - 5),
  ('00000000-0000-4000-f000-000000320003', '00000000-0000-4000-d000-000000320003', 1, 120000, (select d from hoy) - 5),
  ('00000000-0000-4000-f000-000000320008', '00000000-0000-4000-d000-000000320008', 1, 20000, (select d from hoy) - 5);
update prestamos set estado = 'pagado' where id = '00000000-0000-4000-d000-000000320003';

-- Atajos: entrar como alguien y pedir cada cosa ----------------------------------------------------
create function pg_temp.como(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-4000-a000-00000032000' || p_n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.pedir_renovar(p_n int, p_trabajador int default 1, p_fecha date default (now() at time zone 'America/Bogota')::date)
returns uuid language sql as $$
  insert into public.solicitudes_cambio (tipo, trabajador_id, prestamo_id, entregado, meses, frecuencia, tasa, fecha, nota)
  values ('renovacion', ('00000000-0000-4000-b000-00000032000' || p_trabajador)::uuid,
    ('00000000-0000-4000-d000-00000032000' || p_n)::uuid, 100000, 1, 'quincenal', 2000, p_fecha, 'Necesita más')
  returning id;
$$;
create function pg_temp.pedir_anular(p_n int, p_trabajador int default 1) returns uuid language sql as $$
  insert into public.solicitudes_cambio (tipo, trabajador_id, abono_id, motivo)
  values ('anular_abono', ('00000000-0000-4000-b000-00000032000' || p_trabajador)::uuid,
    ('00000000-0000-4000-f000-00000032000' || p_n)::uuid, 'Lo registré dos veces')
  returning id;
$$;
create function pg_temp.pedir_datos(p_n int, p_cedula text, p_nombre text, p_trabajador int default 1) returns uuid language sql as $$
  insert into public.solicitudes_cambio (tipo, trabajador_id, cliente_id, cedula, nombre, telefono, direccion, barrio)
  values ('datos_cliente', ('00000000-0000-4000-b000-00000032000' || p_trabajador)::uuid,
    ('00000000-0000-4000-c000-00000032000' || p_n)::uuid, p_cedula, p_nombre, '3003200099', 'Calle 99', 'Norte')
  returning id;
$$;
-- La única solicitud pendiente de un tipo y objeto (préstamo, abono o cliente, por su número).
create function pg_temp.pendiente(p_tipo text, p_n int) returns uuid language sql as $$
  select id from public.solicitudes_cambio
  where estado = 'pendiente' and tipo::text = p_tipo
    and right(coalesce(abono_id, prestamo_id, cliente_id)::text, 6) = '32000' || p_n;
$$;
-- Aprobar una renovación con los datos dados: saldo + entregado al 20 %, un mes, quincenal.
create function pg_temp.aprobar_renovar(p_id uuid, p_saldo bigint, p_entregado bigint default 100000, p_fecha date default (now() at time zone 'America/Bogota')::date)
returns jsonb language sql as $$
  select public.aprobar_renovacion_pedida(p_id, p_entregado, 1, 'quincenal', 2000, 1000, p_fecha, p_saldo,
    (p_saldo + p_entregado) * 12 / 10);
$$;

grant execute on function pg_temp.como(int), pg_temp.pedir_renovar(int, int, date), pg_temp.pedir_anular(int, int),
  pg_temp.pedir_datos(int, text, text, int), pg_temp.pendiente(text, int),
  pg_temp.aprobar_renovar(uuid, bigint, bigint, date) to authenticated, anon;

-- Permisos ---------------------------------------------------------------------------------------
select is((select relrowsecurity from pg_class where oid = 'public.solicitudes_cambio'::regclass), true, 'R-12: RLS activa');
select table_privs_are('public', 'solicitudes_cambio', 'anon', array[]::text[], 'R-12: sin sesión no hay permisos');
select table_privs_are('public', 'solicitudes_cambio', 'authenticated', array['SELECT'],
  'R-16: con sesión solo se lee la tabla entera (insertar va por columnas)');
select ok(not has_any_column_privilege('authenticated', 'public.solicitudes_cambio', 'update'), 'R-16: nadie cambia por la API');
select ok(not has_column_privilege('authenticated', 'public.solicitudes_cambio', c, 'insert'), 'R-16: ' || c || ' lo pone la base')
from unnest(array['estado', 'ciclo', 'datos_antes', 'abono_valor', 'abono_fecha', 'motivo_rechazo', 'solicitado_por', 'resuelto_por', 'resuelto_en', 'creado_en']) c;
select hasnt_column('public', 'solicitudes_cambio', 'tasa_dueno', 'R-16: la tasa del dueño no está donde lee el trabajador');
select ok(not has_function_privilege('anon', f, 'execute') and has_function_privilege('authenticated', f, 'execute'),
  'R-12: ' || f || ' solo con sesión')
from unnest(array[
  'public.aprobar_renovacion_pedida(uuid,bigint,numeric,public.frecuencia_pago,integer,integer,date,bigint,bigint)',
  'public.aprobar_datos_cliente(uuid)', 'public.aprobar_anulacion_pedida(uuid)',
  'public.rechazar_solicitud_cambio(uuid,text)', 'public.cancelar_solicitud_trabajador(text,uuid)']) f;
select ok(not has_function_privilege('authenticated', f, 'execute'), 'R-12: ' || f || ' no se llama por la API')
from unnest(array['public.tomar_solicitud_cambio(uuid,public.tipo_solicitud_cambio)',
  'public.datos_del_cliente(public.clientes)', 'public.preparar_solicitud_cambio()', 'public.validar_resolucion_cambio()']) f;
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('aprobar_renovacion_pedida', 'aprobar_datos_cliente', 'aprobar_anulacion_pedida',
      'rechazar_solicitud_cambio', 'cancelar_solicitud_trabajador', 'tomar_solicitud_cambio', 'preparar_solicitud_cambio')
    and p.prosecdef and p.proconfig @> array['search_path=""']), 7, 'R-12: security definer con search_path vacío');

set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$select 1 from solicitudes_cambio$$, '42501', null, 'R-12: anon no lee');
select throws_ok($$select pg_temp.pedir_renovar(1)$$, '42501', null, 'R-12: anon no pide');
select throws_ok($$select cancelar_solicitud_trabajador('cambio', gen_random_uuid())$$, '42501', null, 'R-12: anon no cancela');

-- Aislamiento entre trabajadores ------------------------------------------------------------------
set local role authenticated;
select pg_temp.como(3);
select lives_ok($$select pg_temp.pedir_renovar(2, 2)$$, 'R-16: Luisa pide renovar su préstamo');
select pg_temp.como(2);
select is_empty($$select 1 from solicitudes_cambio$$, 'R-16: Pedro no ve la solicitud de Luisa');
select throws_ok($$select pg_temp.pedir_renovar(2)$$, '42501', 'Ese préstamo o pago no es de ese trabajador', 'R-16: Pedro no pide renovar el de Luisa');
select throws_ok($$select pg_temp.pedir_renovar(2, 2)$$, '42501', 'Solo pides cambios a tu nombre', 'R-16: ni a nombre de ella');
select throws_ok($$select pg_temp.pedir_anular(2)$$, '42501', 'Ese préstamo o pago no es de ese trabajador', 'R-16: ni anular un abono de ella');
select throws_ok($$select pg_temp.pedir_anular(9)$$, '42501', 'Ese préstamo o pago no es de ese trabajador', 'R-16: un abono que no existe da el mismo error');
select throws_ok($$select pg_temp.pedir_datos(2, '7320000099', 'Otro')$$, '42501', 'Ese cliente no es de ese trabajador', 'R-16: ni corregir su cliente');
select throws_ok($$select pg_temp.pedir_datos(4, '7320000099', 'Otro')$$, '42501', 'Ese cliente no es de ese trabajador', 'R-16: ni uno del dueño');
select pg_temp.como(1);
select throws_ok($$select pg_temp.pedir_renovar(1)$$, '42501', null, 'R-16: el administrador no pide: renueva directo');

-- Pedir: validaciones -----------------------------------------------------------------------------
select pg_temp.como(2);
select throws_ok($$select pg_temp.pedir_renovar(3)$$, 'PR001', 'Este préstamo ya no está activo: no se renueva.', 'R-06: uno pagado no se renueva');
select throws_ok($$select pg_temp.pedir_renovar(1, 1, (select d from hoy) + 1)$$, 'PR001', 'La renovación no puede ser después de hoy.', 'R-06: fecha futura');
select throws_ok($$select pg_temp.pedir_renovar(1, 1, (select d from hoy) - 6)$$, 'PR001', null, 'R-06: antes del último pago');
select throws_ok(
  $$insert into solicitudes_cambio (tipo, trabajador_id, prestamo_id, entregado)
    values ('renovacion', '00000000-0000-4000-b000-000000320001', '00000000-0000-4000-d000-000000320001', 1000)$$,
  '23514', null, 'R-06: una renovación incompleta no entra');
select throws_ok(
  $$insert into solicitudes_cambio (tipo, trabajador_id, abono_id, motivo, entregado)
    values ('anular_abono', '00000000-0000-4000-b000-000000320001', '00000000-0000-4000-f000-000000320001', 'Repetido', 1000)$$,
  '23514', null, 'R-04: no se mezclan campos de otro tipo');
select throws_ok(
  $$insert into solicitudes_cambio (tipo, trabajador_id, abono_id, motivo)
    values ('anular_abono', '00000000-0000-4000-b000-000000320001', '00000000-0000-4000-f000-000000320001', 'no')$$,
  '23514', null, 'R-04: el motivo de anular lleva al menos 3 letras');
select throws_ok(
  $$insert into solicitudes_cambio (tipo, trabajador_id, cliente_id, cedula, nombre, telefono, direccion, barrio)
    select 'datos_cliente', trabajador_id, id, cedula, nombre, telefono, direccion, barrio from clientes
    where id = '00000000-0000-4000-c000-000000320001'$$,
  'PR001', 'No cambiaste ningún dato del cliente.', 'R-01: sin cambios no hay solicitud');
select lives_ok($$select pg_temp.pedir_datos(3, '7320000004', 'Cliente Tres T32')$$,
  'R-01: una cédula repetida no se le cuenta al trabajador al pedir');

-- Renovación ---------------------------------------------------------------------------------------
select lives_ok($$select pg_temp.pedir_renovar(1)$$, 'R-16: Pedro pide renovar P1');
select results_eq(
  $$select estado::text, ciclo, cliente_id, solicitado_por, creado_en = now(), resuelto_en from solicitudes_cambio
    where id = pg_temp.pendiente('renovacion', 1)$$,
  $$values ('pendiente', 1, '00000000-0000-4000-c000-000000320001'::uuid, '00000000-0000-4000-a000-000000320002'::uuid, true, null::timestamptz)$$,
  'R-16: la base pone estado, ciclo, cliente, quién y cuándo');
select is((select ciclo from prestamos where id = '00000000-0000-4000-d000-000000320001'), 1, 'R-16: pedir no cambia el préstamo');
select throws_ok($$select pg_temp.pedir_renovar(1)$$, 'PR001', 'Ya hay una solicitud igual pendiente. Espera la respuesta o cancélala en Solicitudes.', 'R-16: una sola pendiente por préstamo');
select throws_ok($$update solicitudes_cambio set entregado = 1$$, '42501', null, 'R-16: el trabajador no cambia su solicitud');
select throws_ok($$delete from solicitudes_cambio$$, '42501', null, 'R-16: ni la borra');
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 1), 100000)$$, '42501', null, 'R-12: el trabajador no aprueba');
select throws_ok($$select rechazar_solicitud_cambio(pg_temp.pendiente('renovacion', 1), 'x')$$, '42501', null, 'R-12: ni rechaza');
select throws_ok($$select aprobar_datos_cliente(gen_random_uuid())$$, '42501', null, 'R-12: el rol se revisa primero (datos)');
select throws_ok($$select aprobar_anulacion_pedida(gen_random_uuid())$$, '42501', null, 'R-12: el rol se revisa primero (anular)');

-- Con un pago por aprobar no se renueva.
insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000320001', '00000000-0000-4000-d000-000000320001', 10000, (select d from hoy));
select pg_temp.como(1);
select throws_ok($$update solicitudes_cambio set estado = 'aprobada'$$, '42501', null, 'R-16: el administrador tampoco cambia filas directo');
select throws_ok($$delete from solicitudes_cambio$$, '42501', null, 'R-16: ni las borra');
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 1), 100000)$$, 'PR001',
  'Este préstamo tiene pagos por aprobar: apruébalos o recházalos antes de renovar.', 'R-16: con pagos por aprobar no se renueva');
select lives_ok($$select aprobar_cobro_trabajador(id) from cobros_trabajador
  where prestamo_id = '00000000-0000-4000-d000-000000320001' and estado = 'pendiente'$$, 'R-04: se aprueba el pago (saldo 90.000)');
select pg_temp.como(2);
select lives_ok($$select pg_temp.pedir_anular(1)$$, 'R-16: y Pedro pide anular el abono de 20.000');
select pg_temp.como(1);
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 1), 90000)$$, 'PR001',
  'Te pidieron anular un pago de este préstamo: responde eso antes de renovar.', 'R-16: con una anulación pendiente tampoco');
select throws_ok($$select aprobar_anulacion_pedida(pg_temp.pendiente('renovacion', 1))$$, 'P0002', null, 'R-16: cada tipo se aprueba con su función');
select lives_ok($$select rechazar_solicitud_cambio(pg_temp.pendiente('anular_abono', 1), '  Ese sí llegó ')$$, 'R-16: el dueño rechaza la anulación');
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 1), 100000)$$, 'PR001', null, 'R-06: con el saldo viejo no se aprueba');
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 1), 90000, 100000, null)$$, 'PR001', 'Elige la fecha de la renovación.', 'R-06: sin fecha no se asume hoy');
select throws_ok($$select aprobar_renovacion_pedida(pg_temp.pendiente('renovacion', 1), 100000, 1, 'quincenal', 2000, 2001, (select d from hoy), 90000, 228000)$$,
  'PR001', null, 'R-15: la tasa del dueño no pasa de la del cliente');
select is((select ciclo from prestamos where id = '00000000-0000-4000-d000-000000320001'), 1, 'R-16: los intentos fallidos no dejan nada a medias');

-- El dueño ajusta: 60.000 en vez de 100.000, 2 meses, mensual, al 10 % y 5 % suyo.
create temporary table s1 on commit drop as select pg_temp.pendiente('renovacion', 1) as id;
select lives_ok($$select aprobar_renovacion_pedida((select id from s1), 60000, 2, 'mensual', 1000, 500, (select d from hoy), 90000, 180000)$$,
  'R-16: el dueño aprueba con ajustes');
select results_eq(
  $$select ciclo, capital, meses, frecuencia::text, tasa, tasa_dueno, total, desembolso from prestamos where id = '00000000-0000-4000-d000-000000320001'$$,
  $$select 2, 150000::bigint, 2::numeric, 'mensual', 1000, 500, 180000::bigint, d from hoy$$,
  'R-06: el ciclo nuevo sale con los ajustes del dueño');
select results_eq(
  $$select estado::text, entregado, resuelto_por, resuelto_en is not null from solicitudes_cambio where id = (select id from s1)$$,
  $$values ('aprobada', 100000::bigint, '00000000-0000-4000-a000-000000320001'::uuid, true)$$,
  'R-16: queda aprobada, con lo que se pidió');
select is((select datos ->> 'solicitud_id' from eventos where prestamo_id = '00000000-0000-4000-d000-000000320001' and tipo = 'renovacion'),
  (select id::text from s1), 'R-06: el historial dice de qué solicitud salió');
select throws_ok($$select pg_temp.aprobar_renovar((select id from s1), 150000)$$, '55000', null, 'R-16: no se aprueba dos veces');
select throws_ok($$select rechazar_solicitud_cambio((select id from s1), 'tarde')$$, '55000', null, 'R-16: ni se rechaza después');
select throws_ok($$select rechazar_solicitud_cambio(gen_random_uuid(), 'x')$$, 'P0002', null, 'R-16: una que no existe');
select throws_ok($$select rechazar_solicitud_cambio(gen_random_uuid(), '  ')$$, '23514', null, 'R-16: rechazar pide motivo');

-- El préstamo cambió desde la solicitud.
select pg_temp.como(2);
select lives_ok($$select pg_temp.pedir_renovar(4)$$, 'R-16: Pedro pide renovar P4');
select lives_ok($$select pg_temp.pedir_renovar(5)$$, 'R-16: y P5');
select pg_temp.como(1);
select lives_ok($$select renovar_prestamo('00000000-0000-4000-d000-000000320004', 100000, 1, 'quincenal', 2000, 1000, 120000, 264000)$$, 'R-06: el dueño renueva P4 directo');
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 4), 264000)$$, 'PR001', 'El préstamo ya se renovó después de esta solicitud: recházala.', 'R-16: ya renovado');
select lives_ok($$select registrar_abono('00000000-0000-4000-d000-000000320005', 120000, (select d from hoy))$$, 'R-04: P5 se paga');
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 5), 120000)$$, 'PR001', 'El préstamo ya no está activo (pagado): no se puede renovar. Rechaza la solicitud.', 'R-16: ya no está activo');
select lives_ok($$select rechazar_solicitud_cambio(pg_temp.pendiente('renovacion', 5), 'Ya lo pagó')$$, 'R-16: lo imposible de aprobar se rechaza');

-- Datos del cliente ---------------------------------------------------------------------------------
select pg_temp.como(2);
select lives_ok($$select pg_temp.pedir_datos(1, '7320000091', 'Cliente Uno Corregido')$$, 'R-16: Pedro pide corregir los datos de C1');
select is((select nombre from clientes where id = '00000000-0000-4000-c000-000000320001'), 'Cliente Uno T32', 'R-16: pedir no cambia el cliente');
select is((select datos_antes from solicitudes_cambio where id = pg_temp.pendiente('datos_cliente', 1)),
  '{"cedula": "7320000001", "nombre": "Cliente Uno T32", "telefono": "3003200011", "direccion": "Calle 1", "barrio": "Centro"}'::jsonb,
  'R-01: guarda los datos que había');
select pg_temp.como(1);
create temporary table s2 on commit drop as select pg_temp.pendiente('datos_cliente', 1) as id;
select lives_ok($$select aprobar_datos_cliente((select id from s2))$$, 'R-16: el dueño aprueba los datos');
select results_eq(
  $$select cedula, nombre, telefono, direccion, barrio, trabajador_id from clientes where id = '00000000-0000-4000-c000-000000320001'$$,
  $$values ('7320000091', 'Cliente Uno Corregido', '3003200099', 'Calle 99', 'Norte', '00000000-0000-4000-b000-000000320001'::uuid)$$,
  'R-01: cambian los cinco datos y no el dueño');
select throws_ok($$select aprobar_datos_cliente((select id from s2))$$, '55000', null, 'R-16: no se aprueba dos veces');
select throws_ok($$select aprobar_datos_cliente(pg_temp.pendiente('datos_cliente', 3))$$, 'PR001', 'Ya hay otro cliente con la cédula 7320000004: rechaza la solicitud.', 'R-01: cédula repetida');
select is((select telefono from clientes where id = '00000000-0000-4000-c000-000000320003'), '3003200013', 'R-01: y no cambió ningún otro dato');
update clientes set barrio = 'Sur' where id = '00000000-0000-4000-c000-000000320003';
select throws_ok($$select aprobar_datos_cliente(pg_temp.pendiente('datos_cliente', 3))$$, 'PR001', 'Los datos del cliente cambiaron después de esta solicitud: recházala y pídele al trabajador que la haga de nuevo.', 'R-01: otra corrección entró primero');
update clientes set trabajador_id = null where id = '00000000-0000-4000-c000-000000320003';
select throws_ok($$select aprobar_datos_cliente(pg_temp.pendiente('datos_cliente', 3))$$, 'PR001', 'Este cliente ya no es de ese trabajador (le cambiaron el dueño): rechaza la solicitud.', 'R-16: el cliente cambió de dueño');

-- Anular un abono -----------------------------------------------------------------------------------
select pg_temp.como(2);
select throws_ok($$select pg_temp.pedir_anular(1)$$, 'PR001', 'El préstamo se renovó después de ese pago: ya no se puede anular.', 'R-04: solo del ciclo vigente');
select lives_ok($$select pg_temp.pedir_anular(3)$$, 'R-16: se pide anular el abono que dejó pagado P3');
select results_eq(
  $$select prestamo_id, abono_valor, abono_fecha from solicitudes_cambio where id = pg_temp.pendiente('anular_abono', 3)$$,
  $$select '00000000-0000-4000-d000-000000320003'::uuid, 120000::bigint, d - 5 from hoy$$,
  'R-04: la solicitud guarda el valor y la fecha del abono');
select pg_temp.como(1);
create temporary table s3 on commit drop as select pg_temp.pendiente('anular_abono', 3) as id;
select lives_ok($$select aprobar_anulacion_pedida((select id from s3))$$, 'R-16: el dueño aprueba anularlo');
select is_empty($$select 1 from abonos where id = '00000000-0000-4000-f000-000000320003'$$, 'R-04: el abono se borró');
select is((select estado::text from prestamos where id = '00000000-0000-4000-d000-000000320003'), 'activo', 'R-04: el préstamo vuelve a activo');
select results_eq($$select estado::text, abono_valor from solicitudes_cambio where id = (select id from s3)$$,
  $$values ('aprobada', 120000::bigint)$$, 'R-04: la solicitud conserva la copia');
select results_eq(
  $$select datos ->> 'motivo', datos ->> 'solicitud_id' from eventos where prestamo_id = '00000000-0000-4000-d000-000000320003' and tipo = 'anulacion'$$,
  $$select 'Lo registré dos veces', id::text from s3$$, 'R-04: el historial guarda el motivo del trabajador y la solicitud');
select throws_ok($$select aprobar_anulacion_pedida((select id from s3))$$, '55000', null, 'R-16: no se aprueba dos veces');

-- El abono salió de un pago aprobado del trabajador (P6): se anula y el cuadre lo separa.
select pg_temp.como(2);
insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000320001', '00000000-0000-4000-d000-000000320006', 30000, (select d from hoy));
select pg_temp.como(1);
select lives_ok($$select aprobar_cobro_trabajador(id) from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-000000320006'$$, 'R-04: el pago de P6 se aprueba');
select pg_temp.como(2);
select results_eq($$select estado::text, cantidad, valor, anulado from cuadre_cobros order by 1, 4$$,
  $$values ('aprobado', 2, 40000::bigint, false)$$, 'R-16: el cuadre de Pedro cuenta los dos pagos aprobados');
select lives_ok(
  $$insert into solicitudes_cambio (tipo, trabajador_id, abono_id, motivo)
    select 'anular_abono', trabajador_id, abono_id, 'El cliente no pagó' from cobros_trabajador
    where prestamo_id = '00000000-0000-4000-d000-000000320006'$$, 'R-16: Pedro pide anular el abono de ese pago');
select pg_temp.como(1);
select lives_ok($$select aprobar_anulacion_pedida(id) from solicitudes_cambio
  where prestamo_id = '00000000-0000-4000-d000-000000320006' and estado = 'pendiente'$$, 'R-04: se anula aunque salió de un pago aprobado');
select is((select estado::text from cobros_trabajador where prestamo_id = '00000000-0000-4000-d000-000000320006'), 'aprobado', 'R-16: el pago aprobado no se reescribe');
select pg_temp.como(2);
select results_eq($$select estado::text, cantidad, valor, anulado from cuadre_cobros order by 1, 4$$,
  $$values ('aprobado', 1, 10000::bigint, false), ('aprobado', 1, 30000::bigint, true)$$, 'R-16: el cuadre lo muestra aparte, como anulado');

-- El abono ya no existe, o el préstamo se renovó.
select lives_ok($$select pg_temp.pedir_anular(8)$$, 'R-16: Pedro pide anular el abono de P8');
select pg_temp.como(1);
select lives_ok($$select renovar_prestamo('00000000-0000-4000-d000-000000320008', 100000, 1, 'quincenal', 2000, 1000, 100000, 240000)$$, 'R-06: el dueño renueva P8 directo');
select throws_ok($$select aprobar_anulacion_pedida(pg_temp.pendiente('anular_abono', 8))$$, 'PR001', 'El préstamo se renovó después de esta solicitud: ese pago ya no se puede anular. Recházala.', 'R-04: es de un ciclo anterior');
select lives_ok($$select anular_renovacion('00000000-0000-4000-d000-000000320008', 'Me equivoqué')$$, 'R-06: se deshace');
select lives_ok($$select anular_abono('00000000-0000-4000-f000-000000320008', 'Repetido')$$, 'R-04: y el dueño anula el abono directo');
select throws_ok($$select aprobar_anulacion_pedida(pg_temp.pendiente('anular_abono', 8))$$, 'PR001', 'Ese pago ya no existe (ya se anuló): rechaza la solicitud.', 'R-04: el abono ya no existe');

-- Cancelar ------------------------------------------------------------------------------------------
select throws_ok($$select cancelar_solicitud_trabajador('cambio', pg_temp.pendiente('anular_abono', 8))$$, '42501', null, 'R-16: el administrador no cancela por el trabajador');
select pg_temp.como(3);
insert into solicitudes_credito (trabajador_id, cliente_id, capital, meses, frecuencia, tasa) values
  ('00000000-0000-4000-b000-000000320002', '00000000-0000-4000-c000-000000320002', 50000, 1, 'semanal', 2000);
insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000320002', '00000000-0000-4000-d000-000000320002', 5000, (select d from hoy));
create temporary table de_luisa on commit drop as
  select 'credito' as origen, id from solicitudes_credito
  union all select 'pago', id from cobros_trabajador
  union all select 'cambio', id from solicitudes_cambio;
select is((select count(*)::int from de_luisa), 3, 'R-16: Luisa tiene un crédito, un pago y un cambio pendientes');
select pg_temp.como(2);
select throws_ok(format('select cancelar_solicitud_trabajador(%L, %L)', origen, id), 'P0002', 'Esa solicitud no existe',
  'R-16: Pedro no cancela lo de Luisa (' || origen || ')') from de_luisa;
select throws_ok($$select cancelar_solicitud_trabajador('otra', gen_random_uuid())$$, '22023', null, 'R-16: un tipo desconocido');
-- Tras el trigger de resolución, el trabajador sigue sin poder resolver nada por la API.
select throws_ok($$update cobros_trabajador set estado = 'rechazado'$$, '42501', null, 'R-16: no cambia pagos directo');
select pg_temp.como(3);
update solicitudes_credito set estado = 'rechazada', motivo_rechazo = 'x', resuelto_en = now();
select is((select estado::text from solicitudes_credito where id = (select id from de_luisa where origen = 'credito')), 'pendiente',
  'R-16: su UPDATE directo sobre un crédito pedido no toca ninguna fila');
select lives_ok(format('select cancelar_solicitud_trabajador(%L, %L)', origen, id), 'R-16: Luisa cancela lo suyo (' || origen || ')') from de_luisa;
select results_eq(
  $$select estado::text, motivo_rechazo, resuelto_por, resuelto_en is not null from solicitudes_credito
    union all select estado::text, motivo_rechazo, resuelto_por, resuelto_en is not null from cobros_trabajador
    union all select estado::text, motivo_rechazo, resuelto_por, resuelto_en is not null from solicitudes_cambio$$,
  $$select e, 'Cancelada por el trabajador', '00000000-0000-4000-a000-000000320003'::uuid, true
    from unnest(array['rechazada', 'rechazado', 'rechazada']) e$$,
  'R-16: quedan rechazadas, con su rastro y a nombre de Luisa');
select throws_ok(format('select cancelar_solicitud_trabajador(%L, %L)', origen, id), 'PR001', 'Esta solicitud ya no está pendiente. Recarga la página.',
  'R-16: no se cancela dos veces (' || origen || ')') from de_luisa;
select lives_ok($$select pg_temp.pedir_renovar(2, 2)$$, 'R-16: cancelada, se puede pedir otra vez');
select pg_temp.como(2);
select throws_ok($$select cancelar_solicitud_trabajador('cambio', (select id from s1))$$, 'PR001', null, 'R-16: lo que el dueño ya aprobó no se cancela');
select pg_temp.como(1);
select throws_ok($$select rechazar_solicitud_cambio((select id from de_luisa where origen = 'cambio'), 'x')$$, '55000', null, 'R-16: el dueño ya no responde una cancelada');

-- Trabajador desactivado ------------------------------------------------------------------------------
update trabajadores set activo = false where id = '00000000-0000-4000-b000-000000320002';
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente('renovacion', 2), 100000)$$, 'PR001',
  'El trabajador de este préstamo no está activo: no se le renuevan préstamos.', 'R-15: no se renueva a un trabajador inactivo');
select pg_temp.como(3);
select is_empty($$select 1 from solicitudes_cambio$$, 'R-16: desactivado, no ve sus solicitudes');
select throws_ok($$select pg_temp.pedir_anular(2, 2)$$, '42501', null, 'R-16: ni pide');
select throws_ok(format('select cancelar_solicitud_trabajador(%L, %L)', 'cambio', id), '42501', null, 'R-16: ni cancela') from de_luisa where origen = 'cambio';
reset role;

-- Borrar el usuario vacía quién pidió, sin reabrir nada.
-- (Su crédito pedido se quita antes: el trigger de T-14a no deja vaciar ese dato en uno ya resuelto.)
delete from solicitudes_credito where trabajador_id = '00000000-0000-4000-b000-000000320002';
select lives_ok($$delete from perfiles where id = '00000000-0000-4000-a000-000000320003'$$, 'R-12: se puede borrar el usuario de quien pidió');
select is((select count(*)::int from solicitudes_cambio where trabajador_id = '00000000-0000-4000-b000-000000320002' and solicitado_por is null), 2,
  'R-12: sus solicitudes quedan sin usuario');
select throws_ok($$update solicitudes_cambio set estado = 'pendiente', resuelto_en = null where id = (select id from s1)$$, '55000', null,
  'R-16: una resuelta no se reabre ni desde la base');
-- Si dos envíos pasaran el trigger a la vez, el índice los para.
select index_is_unique('public', 'solicitudes_cambio', 'cambios_una_pendiente', 'R-16: el índice asegura una sola pendiente');

-- Cambiar el dueño de un cliente (T-25) ---------------------------------------------------------------
-- C8 y C9 son de Pedro: C8 con una corrección pedida y C9 con un préstamo y su renovación pedida.
insert into clientes (id, cedula, nombre, telefono, direccion, barrio, trabajador_id) values
  ('00000000-0000-4000-c000-000000320008', '7320000008', 'Cliente Ocho T32', '3003200018', 'Calle 8', 'Centro', '00000000-0000-4000-b000-000000320001'),
  ('00000000-0000-4000-c000-000000320009', '7320000009', 'Cliente Nueve T32', '3003200019', 'Calle 9', 'Centro', '00000000-0000-4000-b000-000000320001');
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas,
  valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
values ('00000000-0000-4000-d000-000000320010', '00000000-0000-4000-c000-000000320009', 100000, 1, 'quincenal', 2000,
  20000, 120000, 2, 60000, 60000, (select d from hoy) - 20, '00000000-0000-4000-b000-000000320001', 1000);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select '00000000-0000-4000-d000-000000320010', 1, q, (select d from hoy) - 20 + 15 * q, 60000 from generate_series(1, 2) as q;
create function pg_temp.al_dueno(p_n int) returns void language sql as $$
  select public.cambiar_dueno_cliente(('00000000-0000-4000-c000-00000032000' || p_n)::uuid, null, '00000000-0000-4000-b000-000000320001');
$$;
grant execute on function pg_temp.al_dueno(int) to authenticated;
create temporary table de_c8 (id uuid) on commit drop;
grant select, insert on de_c8 to authenticated;
set local role authenticated;
select pg_temp.como(2);
insert into de_c8 select pg_temp.pedir_datos(8, '7320000098', 'Ocho corregido');
insert into solicitudes_cambio (tipo, trabajador_id, prestamo_id, entregado, meses, frecuencia, tasa, fecha) values
  ('renovacion', '00000000-0000-4000-b000-000000320001', '00000000-0000-4000-d000-000000320010', 100000, 1, 'quincenal', 2000, (select d from hoy));
select pg_temp.como(1);
select throws_ok($$select pg_temp.al_dueno(8)$$, 'PR001',
  'Este cliente tiene una corrección de datos pendiente de Pedro T32: apruébala o recházala antes de cambiar el dueño.',
  'R-15: no se cambia el dueño con una corrección de datos pendiente');
select is((select trabajador_id from clientes where id = '00000000-0000-4000-c000-000000320008'), '00000000-0000-4000-b000-000000320001'::uuid,
  'R-15: el cliente sigue siendo de Pedro');
select lives_ok($$select rechazar_solicitud_cambio((select id from de_c8), 'No')$$, 'R-16: se responde la corrección');
select lives_ok($$select pg_temp.al_dueno(8)$$, 'R-15: respondida, el dueño sí se cambia');
select lives_ok($$select pg_temp.al_dueno(9)$$, 'R-15: una renovación pedida no lo impide');
select lives_ok($$select pg_temp.aprobar_renovar((select id from solicitudes_cambio
  where prestamo_id = '00000000-0000-4000-d000-000000320010'), 120000)$$,
  'R-16: y se aprueba después: el préstamo sigue siendo de Pedro');
reset role;

-- Casos que faltaban (probador) -------------------------------------------------------------------------
-- De Pedro, para C1: P11 sin pagos; P12 anulado con un pago; P13 pagado por completo pero todavía
-- activo; P14 que pasa a Luisa; P15 con dos pagos.
insert into prestamos (id, cliente_id, capital, meses, frecuencia, tasa, interes, total, numero_cuotas,
  valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
select ('00000000-0000-4000-d000-0000003200' || n)::uuid, '00000000-0000-4000-c000-000000320001',
  100000, 1, 'quincenal', 2000, 20000, 120000, 2, 60000, 60000, (select d from hoy) - 20,
  '00000000-0000-4000-b000-000000320001', 1000
from generate_series(11, 15) as n;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-d000-0000003200' || n)::uuid, 1, q, (select d from hoy) - 20 + 15 * q, 60000
from generate_series(11, 15) as n, generate_series(1, 2) as q;
insert into abonos (id, prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-f000-000000320012', '00000000-0000-4000-d000-000000320012', 1, 20000, (select d from hoy) - 5),
  ('00000000-0000-4000-f000-000000320013', '00000000-0000-4000-d000-000000320013', 1, 120000, (select d from hoy) - 5),
  ('00000000-0000-4000-f000-000000320015', '00000000-0000-4000-d000-000000320015', 1, 20000, (select d from hoy) - 5),
  ('00000000-0000-4000-f000-000000320016', '00000000-0000-4000-d000-000000320015', 1, 30000, (select d from hoy) - 4);
update prestamos set estado = 'anulado' where id = '00000000-0000-4000-d000-000000320012';
create function pg_temp.pedir_renovar_de(p_prestamo uuid, p_fecha date) returns uuid language sql as $$
  insert into public.solicitudes_cambio (tipo, trabajador_id, prestamo_id, entregado, meses, frecuencia, tasa, fecha)
  values ('renovacion', '00000000-0000-4000-b000-000000320001', p_prestamo, 100000, 1, 'quincenal', 2000, p_fecha)
  returning id;
$$;
create function pg_temp.pedir_anular_de(p_abono uuid) returns uuid language sql as $$
  insert into public.solicitudes_cambio (tipo, trabajador_id, abono_id, motivo)
  values ('anular_abono', '00000000-0000-4000-b000-000000320001', p_abono, 'Lo registré dos veces')
  returning id;
$$;
create function pg_temp.pendiente_de(p_prestamo uuid) returns uuid language sql as $$
  select id from public.solicitudes_cambio where prestamo_id = p_prestamo and estado = 'pendiente';
$$;
grant execute on function pg_temp.pedir_renovar_de(uuid, date), pg_temp.pedir_anular_de(uuid),
  pg_temp.pendiente_de(uuid) to authenticated;

set local role authenticated;
select pg_temp.como(2);
select throws_ok($$select pg_temp.pedir_renovar_de('00000000-0000-4000-d000-000000320011', (select d from hoy) - 21)$$, 'PR001',
  'La renovación no puede ser antes del desembolso ni del último pago (' || (select to_char(d - 20, 'DD/MM/YYYY') from hoy) || ').',
  'R-06: sin pagos, el límite de la fecha es el desembolso');
select throws_ok($$select pg_temp.pedir_renovar_de('00000000-0000-4000-d000-000000320013', (select d from hoy))$$, 'PR001',
  'Este préstamo ya está pagado: pide un crédito nuevo.', 'R-06: sin saldo no se pide renovar, aunque siga activo');
select throws_ok($$select pg_temp.pedir_anular_de('00000000-0000-4000-f000-000000320012')$$, 'PR001',
  'El préstamo está anulado: sus pagos no se cambian.', 'R-04: no se pide anular un pago de un préstamo anulado');
select lives_ok($$select pg_temp.pedir_renovar_de('00000000-0000-4000-d000-000000320011', (select d from hoy) - 3)$$, 'R-16: Pedro pide renovar P11 con fecha pasada');
select lives_ok($$select pg_temp.pedir_renovar_de('00000000-0000-4000-d000-000000320014', (select d from hoy))$$, 'R-16: y P14');
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente_de('00000000-0000-4000-d000-000000320011'), 120000)$$, '42501',
  'Solo el administrador aprueba solicitudes', 'R-12: aprobar revisa el rol antes que nada, sin contar con renovar_prestamo');

-- La fecha que confirma el dueño es la que manda en el préstamo, las cuotas y la caja (no hoy).
select pg_temp.como(1);
select lives_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente_de('00000000-0000-4000-d000-000000320011'), 120000, 100000, (select d from hoy) - 7)$$,
  'R-16: el dueño la aprueba con otra fecha pasada');
select results_eq(
  $$select p.ciclo, p.capital, p.desembolso, c.desembolso, c.entregado,
      (select array_agg(q.vence order by q.numero) from cuotas q where q.prestamo_id = p.id and q.ciclo = 2)
    from prestamos p join ciclos_caja c on c.prestamo_id = p.id and c.ciclo = p.ciclo
    where p.id = '00000000-0000-4000-d000-000000320011'$$,
  $$select 2, 220000::bigint, d - 7, d - 7, 100000::bigint, array[d + 8, d + 23] from hoy$$,
  'R-06, R-14: el desembolso, las cuotas y la caja salen de la fecha aprobada');
select pg_temp.como(2);
select is_empty($$select 1 from eventos where prestamo_id = '00000000-0000-4000-d000-000000320011'$$,
  'R-16: el trabajador no lee el historial, que guarda la tasa del dueño');
reset role;

-- El préstamo pasó a otro trabajador (hoy ninguna función lo hace).
update prestamos set trabajador_id = '00000000-0000-4000-b000-000000320002' where id = '00000000-0000-4000-d000-000000320014';
set local role authenticated;
select pg_temp.como(1);
select throws_ok($$select pg_temp.aprobar_renovar(pg_temp.pendiente_de('00000000-0000-4000-d000-000000320014'), 120000)$$, 'PR001',
  'Este préstamo ya no es de ese trabajador: rechaza la solicitud.', 'R-16: no se aprueba lo que pidió quien ya no lo tiene');

-- Dos anulaciones del mismo préstamo: la solicitud queda solo en la suya.
select lives_ok($$select anular_abono('00000000-0000-4000-f000-000000320015', 'Del dueño')$$, 'R-04: el dueño anula un pago de P15 directo');
select pg_temp.como(2);
select lives_ok($$select pg_temp.pedir_anular_de('00000000-0000-4000-f000-000000320016')$$, 'R-16: Pedro pide anular el otro');
select pg_temp.como(1);
create temporary table s15 on commit drop as select pg_temp.pendiente_de('00000000-0000-4000-d000-000000320015') as id;
select lives_ok($$select aprobar_anulacion_pedida((select id from s15))$$, 'R-16: el dueño lo aprueba');
select results_eq(
  $$select datos ->> 'motivo', datos ->> 'solicitud_id' from eventos
    where prestamo_id = '00000000-0000-4000-d000-000000320015' and tipo = 'anulacion' order by id$$,
  $$select 'Del dueño', null::text union all select 'Lo registré dos veces', id::text from s15$$,
  'R-04: el historial no le atribuye al trabajador la anulación del dueño');
reset role;

-- Eliminar un crédito (T-33) --------------------------------------------------------------------------
-- Las llamadas a eliminar_prestamo, juntas aquí: si cambia su firma, solo se toca esta función.
create function pg_temp.eliminar(p_n int) returns uuid language sql as $$
  select public.eliminar_prestamo(p.id, p.ciclo,
    (select coalesce(sum(a.valor), 0)::bigint from public.abonos a where a.prestamo_id = p.id),
    (select coalesce(sum(c.valor), 0)::bigint from public.cobros_trabajador c where c.prestamo_id = p.id and c.estado = 'pendiente'),
    (select coalesce(max(e.id), 0) from public.eventos e where e.prestamo_id = p.id), 'Fue un error')
  from public.prestamos p where p.id = ('00000000-0000-4000-d000-00000032000' || p_n)::uuid;
$$;
grant execute on function pg_temp.eliminar(int) to authenticated;
create temporary table antes on commit drop as
select (select jsonb_agg(to_jsonb(s) order by creado_en, id) from solicitudes_cambio s where prestamo_id = '00000000-0000-4000-d000-000000320001') as p1,
  (select count(*)::int from solicitudes_cambio where tipo = 'datos_cliente' and cliente_id = '00000000-0000-4000-c000-000000320001') as datos,
  (select count(*)::int from solicitudes_cambio where prestamo_id = '00000000-0000-4000-d000-000000320008') as p8;
set local role authenticated;
select pg_temp.como(1);
select lives_ok($$select pg_temp.eliminar(1)$$, 'R-02: se elimina un crédito con solicitudes de cambio');
select lives_ok($$select pg_temp.eliminar(7)$$, 'R-02: y uno que no tiene');
reset role;
select is_empty($$select 1 from solicitudes_cambio where prestamo_id = '00000000-0000-4000-d000-000000320001'$$, 'R-02: no quedan sus solicitudes');
select is(jsonb_array_length((select p1 from antes)), 2, 'R-02: P1 tenía dos');
select is((select copia -> 'solicitudes_cambio' from prestamos_eliminados where prestamo_id = '00000000-0000-4000-d000-000000320001'),
  (select p1 from antes), 'R-02: quedan en la copia');
select ok(not (select copia ? 'solicitudes_cambio' from prestamos_eliminados where prestamo_id = '00000000-0000-4000-d000-000000320007'),
  'R-02: sin solicitudes, la copia es la de T-33');
select is((select count(*)::int from solicitudes_cambio where tipo = 'datos_cliente' and cliente_id = '00000000-0000-4000-c000-000000320001'),
  (select datos from antes), 'R-01: las de datos del cliente se conservan');
select is((select count(*)::int from solicitudes_cambio where prestamo_id = '00000000-0000-4000-d000-000000320008'),
  (select p8 from antes), 'R-16: las de otros préstamos no se tocan');

select * from finish();
rollback;
