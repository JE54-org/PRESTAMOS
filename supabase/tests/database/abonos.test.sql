-- Pruebas de registrar y anular abonos (T-07c; R-04, R-12).
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
-- Las fechas salen de hoy en Colombia, como en las funciones.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(35);

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000071', 'admin.abonos@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000072', 'sin.rol.abonos@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000071', 'Administrador de prueba', 'admin');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio) values
  ('00000000-0000-4000-8000-000000000071', '7100000071', 'Cliente Abonos', '3000000071', 'Calle 71', 'Centro');

-- P1: 300.000 al 10 % en 4 cuotas semanales de 82.500 (total 330.000), desembolso hace 20 días.
-- P2: igual, para el ciclo anterior. P3: anulado.
insert into prestamos (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso)
select ('00000000-0000-4000-9000-0000000007' || s)::uuid, '00000000-0000-4000-8000-000000000071', 1,
  300000, 1, 'semanal', 1000, 30000, 330000, 4, 82500, 82500, (select d from hoy) - 20
from unnest(array['01', '02', '03']) as s;
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select ('00000000-0000-4000-9000-0000000007' || s)::uuid, 1, n, (select d from hoy) - 20 + 7 * n, 82500
from unnest(array['01', '02', '03']) as s, generate_series(1, 4) as n;
update prestamos set estado = 'anulado' where id = '00000000-0000-4000-9000-000000000703';

-- Permisos ---------------------------------------------------------------------------------------
select ok(not has_table_privilege('authenticated', 'public.abonos', 'insert'),
  'R-04: la app no inserta abonos directo: solo por registrar_abono');
select ok(not has_table_privilege('authenticated', 'public.abonos', 'update'),
  'R-04: nadie cambia un abono por la API');
select ok(not has_table_privilege('authenticated', 'public.abonos', 'delete'),
  'R-04: nadie borra un abono por la API: solo por anular_abono');
select ok(not has_function_privilege('anon', 'public.registrar_abono(uuid, bigint, date)', 'execute'),
  'R-12: sin sesión no se registran abonos');
select ok(not has_function_privilege('anon', 'public.anular_abono(uuid, text)', 'execute'),
  'R-12: sin sesión no se anulan abonos');

-- Usuario con sesión sin rol de administrador ---------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000072", "role": "authenticated"}';
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', 1000, (select d from hoy))$$,
  '42501', null, 'R-12: sin rol de administrador no se registra un abono');
select throws_ok(
  $$insert into public.abonos (prestamo_id, ciclo, valor, fecha)
    values ('00000000-0000-4000-9000-000000000701', 1, 1000, (select d from hoy))$$,
  '42501', null, 'R-12: sin rol de administrador tampoco se inserta directo');
reset role;

-- Administrador ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000071", "role": "authenticated"}';

select throws_ok(
  $$insert into public.abonos (prestamo_id, ciclo, valor, fecha)
    values ('00000000-0000-4000-9000-000000000701', 1, 1000, (select d from hoy))$$,
  '42501', null, 'R-04: ni el administrador inserta un abono directo (se saltaría el tope del saldo)');

select is(
  registrar_abono('00000000-0000-4000-9000-000000000701', 100000, (select d from hoy) - 3) - 'abono_id',
  '{"saldo": 230000, "pagado": false}'::jsonb,
  'R-04: un abono de 100.000 deja el saldo en 230.000');
select results_eq(
  $$select ciclo, valor, fecha, registrado_por::text from abonos
    where prestamo_id = '00000000-0000-4000-9000-000000000701'$$,
  $$values (1, 100000::bigint, (select d from hoy) - 3, '00000000-0000-4000-a000-000000000071')$$,
  'R-04: el abono queda en el ciclo vigente, con su fecha y su autor');
select results_eq(
  $$select tipo::text, (datos->>'valor')::bigint, (datos->>'saldo_anterior')::bigint, registrado_por::text
    from eventos where prestamo_id = '00000000-0000-4000-9000-000000000701'$$,
  $$values ('abono', 100000::bigint, 330000::bigint, '00000000-0000-4000-a000-000000000071')$$,
  'R-04: el abono deja su evento en el historial');

select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', 230001, (select d from hoy))$$,
  'PR001', 'El abono pasa del saldo del préstamo (230000).', 'R-04: no se abona más que el saldo');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', 0, (select d from hoy))$$,
  'PR001', null, 'R-04: un abono de cero se rechaza');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', -5, (select d from hoy))$$,
  'PR001', null, 'R-04: un abono negativo se rechaza');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', 1000, null)$$,
  'PR001', null, 'R-04: un abono sin fecha se rechaza');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', 1000, (select d from hoy) + 1)$$,
  'PR001', 'La fecha del abono no puede ser después de hoy.', 'R-04: un abono con fecha futura se rechaza');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', 1000, (select d from hoy) - 21)$$,
  'PR001', null, 'R-04: un abono antes del desembolso se rechaza');
select lives_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000702', 1000, (select d from hoy) - 20)$$,
  'R-04: un abono el mismo día del desembolso se acepta (carga de préstamos del cuaderno)');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-0000000007ff', 1000, (select d from hoy))$$,
  'PR001', 'El préstamo no existe', 'R-04: un préstamo que no existe da su mensaje');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000703', 1000, (select d from hoy))$$,
  'PR001', null, 'R-04: a un préstamo anulado no se le abona');

-- Pagar el resto: el préstamo queda pagado y ya no recibe abonos.
select is(
  (registrar_abono('00000000-0000-4000-9000-000000000701', 230000, (select d from hoy)))->'pagado',
  'true'::jsonb, 'R-04: el abono que completa el total deja el saldo en cero');
select is((select estado::text from prestamos where id = '00000000-0000-4000-9000-000000000701'),
  'pagado', 'R-04: un préstamo con saldo cero queda pagado');
select throws_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000000701', 1, (select d from hoy))$$,
  'PR001', null, 'R-04: un préstamo pagado no recibe más abonos');

-- Anular -----------------------------------------------------------------------------------------
create temporary table ultimo on commit drop as
select id from abonos where prestamo_id = '00000000-0000-4000-9000-000000000701' and valor = 230000;

select throws_ok(
  $$select anular_abono((select id from ultimo), '  ')$$,
  'PR001', null, 'R-04: anular pide un motivo');
select throws_ok(
  $$select anular_abono((select id from ultimo), null)$$,
  'PR001', null, 'R-04: anular sin motivo se rechaza');
select is(
  anular_abono((select id from ultimo), '  Lo digité dos veces  '),
  '{"saldo": 230000}'::jsonb, 'R-04: anular el último abono devuelve el saldo a 230.000');
select is((select count(*)::int from abonos where id = (select id from ultimo)), 0,
  'R-04: el abono anulado ya no cuenta');
select is((select estado::text from prestamos where id = '00000000-0000-4000-9000-000000000701'),
  'activo', 'R-04: un préstamo pagado vuelve a activo al anular un abono');
select results_eq(
  $$select (datos->>'objeto'), (datos->>'valor')::bigint, (datos->>'motivo'), (datos->>'abono_id'),
           registrado_por::text
    from eventos where prestamo_id = '00000000-0000-4000-9000-000000000701' and tipo = 'anulacion'$$,
  $$values ('abono', 230000::bigint, 'Lo digité dos veces', (select id::text from ultimo),
            '00000000-0000-4000-a000-000000000071')$$,
  'R-04: la anulación guarda una copia del abono, el motivo y quién lo anuló');
select throws_ok(
  $$select anular_abono((select id from ultimo), 'otra vez')$$,
  'PR001', 'Ese abono no existe o ya se anuló.', 'R-04: un abono no se anula dos veces');
reset role;

-- Abono de un ciclo anterior (renovado) y de un préstamo anulado: no se anulan.
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-000000000703', 1, 5000, (select d from hoy) - 5);
update prestamos set ciclo = 2 where id = '00000000-0000-4000-9000-000000000702';
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000071", "role": "authenticated"}';
select throws_ok(
  $$select anular_abono((select id from abonos where prestamo_id = '00000000-0000-4000-9000-000000000702'), 'motivo')$$,
  'PR001', 'Solo se anulan abonos del ciclo vigente del préstamo.', 'R-04: no se anula un abono de un ciclo anterior');
select throws_ok(
  $$select anular_abono((select id from abonos where prestamo_id = '00000000-0000-4000-9000-000000000703'), 'motivo')$$,
  'PR001', null, 'R-04: no se anulan abonos de un préstamo anulado');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000072", "role": "authenticated"}';
select throws_ok(
  $$select anular_abono('00000000-0000-0000-0000-000000000000', 'motivo')$$,
  '42501', null, 'R-12: sin rol de administrador no se anula un abono');
reset role;

-- La caja ve el abono por la vista (security_invoker) igual que antes.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000071", "role": "authenticated"}';
select is(
  (select abonado from ciclos_caja where prestamo_id = '00000000-0000-4000-9000-000000000701'),
  100000::bigint, 'R-14: la caja cuenta lo abonado y no lo anulado');
reset role;

select ok(not exists (
  select 1 from pg_proc p where p.proname in ('registrar_abono', 'anular_abono')
    and not (p.prosecdef and p.proconfig @> array['search_path=""'])
), 'Las dos funciones son security definer con search_path vacío');

select * from finish();
rollback;
