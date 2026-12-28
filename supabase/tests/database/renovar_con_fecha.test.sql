-- Pruebas de renovar con fecha elegida y de corregir la última renovación (T-31; R-06, R-12, R-14,
-- R-15). Corren con `npx supabase test db`; todo va en una transacción que se deshace.
-- Las fechas salen de hoy en Colombia, como en las funciones. No usa datos que ya estén en la base.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(61);

create temporary table hoy on commit drop as
select (now() at time zone 'America/Bogota')::date as d;
grant select on hoy to authenticated, anon;

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000311', 'admin.t31@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000312', 'sin.rol.t31@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000311', 'Administrador T-31', 'admin');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio) values
  ('00000000-0000-4000-8000-000000000311', '8100000311', 'Cliente T-31', '3000000311', 'Calle 31', 'Centro');
insert into trabajadores (id, nombre, telefono, activo) values
  ('00000000-0000-4000-b000-000000000311', 'Trabajador T-31', '3100000311', true);

-- P1 y P2: del dueño, 300.000 al 10 % en 4 cuotas semanales (330.000), hace 20 días. P1 abonó 160.000
-- hace 5 días: debe 170.000 (caso E-01). P2 no tiene abonos.
-- P3: de un trabajador (20 % / 10 %): 300.000 → 360.000, abonó 180.000 hace 5 días; de los 180.000
-- que debe, 15.000 son del trabajador (T-24).
-- P4: del dueño, desembolsado hace 500 días, sin abonos.
insert into prestamos (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
values
  ('00000000-0000-4000-9000-000000003101', '00000000-0000-4000-8000-000000000311', 1, 300000, 1,
   'semanal', 1000, 30000, 330000, 4, 82500, 82500, (select d from hoy) - 20, null, null),
  ('00000000-0000-4000-9000-000000003102', '00000000-0000-4000-8000-000000000311', 1, 300000, 1,
   'semanal', 1000, 30000, 330000, 4, 82500, 82500, (select d from hoy) - 20, null, null),
  ('00000000-0000-4000-9000-000000003103', '00000000-0000-4000-8000-000000000311', 1, 300000, 1,
   'semanal', 2000, 60000, 360000, 4, 90000, 90000, (select d from hoy) - 20,
   '00000000-0000-4000-b000-000000000311', 1000),
  ('00000000-0000-4000-9000-000000003104', '00000000-0000-4000-8000-000000000311', 1, 300000, 1,
   'semanal', 1000, 30000, 330000, 4, 82500, 82500, (select d from hoy) - 500, null, null);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select p.id, 1, n, p.desembolso + 7 * n, p.valor_cuota
from prestamos p, generate_series(1, 4) as n
where p.cliente_id = '00000000-0000-4000-8000-000000000311';
insert into eventos (prestamo_id, tipo, datos)
select id, 'creacion', jsonb_build_object('capital', capital, 'desembolso', desembolso,
  'interes_trabajador', interes - interes_dueno)
from prestamos where cliente_id = '00000000-0000-4000-8000-000000000311';
insert into abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-000000003101', 1, 100000, (select d from hoy) - 12),
  ('00000000-0000-4000-9000-000000003101', 1, 60000, (select d from hoy) - 5),
  ('00000000-0000-4000-9000-000000003103', 1, 180000, (select d from hoy) - 5);

-- Todo lo que guarda un préstamo, para comprobar que un intento fallido no cambió nada.
create function pg_temp.foto(p uuid) returns text language sql as $$
  select md5(concat(
    (select to_jsonb(x)::text from public.prestamos x where x.id = p),
    (select jsonb_agg(to_jsonb(x) order by x.ciclo, x.numero)::text from public.cuotas x where x.prestamo_id = p),
    (select jsonb_agg(to_jsonb(x) order by x.id)::text from public.abonos x where x.prestamo_id = p),
    (select jsonb_agg(to_jsonb(x) order by x.id)::text from public.eventos x where x.prestamo_id = p)));
$$;
-- El préstamo, sus cuotas y su caja, sin el historial: para comparar tras deshacer.
create function pg_temp.datos(p uuid) returns jsonb language sql as $$
  select jsonb_build_object('prestamo', to_jsonb(x),
    'cuotas', (select jsonb_agg(jsonb_build_array(q.ciclo, q.numero, q.vence, q.valor) order by q.ciclo, q.numero)
      from public.cuotas q where q.prestamo_id = p),
    'caja', (select jsonb_agg(to_jsonb(c) order by c.ciclo) from public.ciclos_caja c where c.prestamo_id = p))
  from public.prestamos x where x.id = p;
$$;
grant execute on function pg_temp.foto(uuid), pg_temp.datos(uuid) to authenticated;
create temporary table original on commit drop as
select id, pg_temp.datos(id) as datos from prestamos
where cliente_id = '00000000-0000-4000-8000-000000000311';
-- El evento de la renovación vigente: lo que "ve" la pantalla.
create function pg_temp.vigente(p uuid) returns bigint language sql as $$
  select max(e.id) from public.eventos e join public.prestamos x on x.id = e.prestamo_id
  where x.id = p and e.tipo = 'renovacion' and (e.datos ->> 'ciclo')::integer = x.ciclo;
$$;
grant execute on function pg_temp.vigente(uuid) to authenticated;
create temporary table vistos (nombre text primary key, evento bigint) on commit drop;
grant select, insert on vistos to authenticated;
create temporary table fotos (nombre text primary key, foto text) on commit drop;
grant select on original to authenticated;
grant select, insert on fotos to authenticated;

-- Permisos ---------------------------------------------------------------------------------------
select is(
  (select array_agg(p.oid::regprocedure::text) from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'renovar_prestamo'),
  array['renovar_prestamo(uuid,bigint,numeric,frecuencia_pago,integer,integer,bigint,bigint,date)'],
  'R-06: queda una sola renovar_prestamo (con dos, la app desplegada no sabría cuál llamar)');
select ok(
  has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute')
    and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)
    and p.prosecdef and p.proconfig = array['search_path=""'],
  'R-12: ' || p.proname || ' es solo para authenticated, con search_path vacío')
from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('renovar_prestamo', 'corregir_renovacion') order by p.proname;

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000312", "role": "authenticated"}';
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 130000, 1, 'semanal', 1000,
    null, (select d from hoy), 170000, 330000)$$,
  '42501', null, 'R-12: sin rol de administrador no se corrige una renovación');

-- Límites de la fecha ----------------------------------------------------------------------------
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000311", "role": "authenticated"}';
insert into fotos values
  ('P1', pg_temp.foto('00000000-0000-4000-9000-000000003101')),
  ('P2', pg_temp.foto('00000000-0000-4000-9000-000000003102'));
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003101', 130000, 1, 'semanal', 1000, null,
    170000, 330000, (select d from hoy) + 1)$$,
  'PR001', 'La renovación no puede ser después de hoy.', 'R-06: no se renueva con fecha futura');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003102', 70000, 1, 'semanal', 1000, null,
    330000, 440000, (select d from hoy) - 21)$$,
  'PR001', 'La renovación no puede ser antes del desembolso del préstamo ('
    || (select to_char(d - 20, 'DD/MM/YYYY') from hoy) || ').',
  'R-06: no se renueva antes del desembolso del ciclo');
select throws_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003101', 130000, 1, 'semanal', 1000, null,
    170000, 330000, (select d from hoy) - 6)$$,
  'PR001', 'La renovación no puede ser antes del último abono ('
    || (select to_char(d - 5, 'DD/MM/YYYY') from hoy) || ').',
  'R-06: no se renueva antes del último abono (el más reciente, no el primero)');
select is(pg_temp.foto('00000000-0000-4000-9000-000000003101'), (select foto from fotos where nombre = 'P1'),
  'R-06: los intentos rechazados no cambian el préstamo con abonos');
select is(pg_temp.foto('00000000-0000-4000-9000-000000003102'), (select foto from fotos where nombre = 'P2'),
  'R-06: los intentos rechazados no cambian el préstamo sin abonos');

-- Fechas que sirven ------------------------------------------------------------------------------
-- P1 el mismo día de su último abono: caso E-01, 170.000 + 130.000 = 300.000 → 330.000.
select is(
  renovar_prestamo('00000000-0000-4000-9000-000000003101', 130000, 1, 'semanal', 1000, null,
    170000, 330000, (select d from hoy) - 5),
  '{"ciclo": 2, "capital": 300000, "total": 330000}'::jsonb,
  'R-06 (E-01): se renueva con la fecha del último abono');
select results_eq(
  $$select numero, vence, valor from cuotas
    where prestamo_id = '00000000-0000-4000-9000-000000003101' and ciclo = 2 order by numero$$,
  $$select n, (select d from hoy) - 5 + 7 * n, 82500::bigint from generate_series(1, 4) as n$$,
  'R-03: las cuotas salen de la fecha elegida');
select results_eq(
  $$select ciclo, entregado, desembolso from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000003101' order by ciclo$$,
  $$values (1, 300000::bigint, (select d from hoy) - 20), (2, 130000::bigint, (select d from hoy) - 5)$$,
  'R-14: el dinero sale de la caja el día de la renovación');
select is(
  (select (datos ->> 'desembolso')::date from eventos
   where prestamo_id = '00000000-0000-4000-9000-000000003101' and tipo = 'renovacion'),
  (select d - 5 from hoy), 'R-06: el evento guarda la fecha elegida');

-- P2 el mismo día del desembolso, y luego sin p_fecha (como llama la app ya desplegada).
select lives_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003102', 70000, 2, 'mensual', 1000, null,
    330000, 480000, (select d from hoy) - 20)$$,
  'R-06: se renueva el mismo día del desembolso');
select results_eq(
  $$select vence from cuotas
    where prestamo_id = '00000000-0000-4000-9000-000000003102' and ciclo = 2 order by numero$$,
  $$select ((select d from hoy) - 20 + make_interval(months => n))::date from generate_series(1, 2) as n$$,
  'R-03: las cuotas mensuales salen de la fecha elegida');
select is(
  renovar_prestamo(
    p_prestamo_id => '00000000-0000-4000-9000-000000003102', p_entregado => 20000, p_meses => 1,
    p_frecuencia => 'quincenal', p_tasa => 1000, p_tasa_dueno => null,
    p_saldo_visto => 480000, p_total_visto => 550000),
  '{"ciclo": 3, "capital": 500000, "total": 550000}'::jsonb,
  'R-06: con los 8 argumentos por nombre (la app ya desplegada) se sigue renovando');
select results_eq(
  $$select p.desembolso, q.vence from prestamos p join cuotas q on q.prestamo_id = p.id and q.ciclo = p.ciclo
    where p.id = '00000000-0000-4000-9000-000000003102' order by q.numero$$,
  $$values ((select d from hoy), (select d + 15 from hoy)), ((select d from hoy), (select d + 30 from hoy))$$,
  'R-06: sin p_fecha la renovación es de hoy');
select lives_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003104', 70000, 1, 'semanal', 1000, null,
    330000, 440000, (select d from hoy) - 450)$$,
  'R-06: una fecha de hace más de 12 meses sirve si el ciclo es de antes');

-- Corregir: monto, plazo, frecuencia, tasa y fecha -------------------------------------------------
-- P1 se corrige a 30.000 entregados hace 3 días, 1,5 meses quincenal al 20 %: 200.000 → 260.000.
select is(
  corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 30000, 1.5, 'quincenal', 2000, null,
    (select d from hoy) - 3, 170000, 260000),
  '{"ciclo": 2, "capital": 200000, "total": 260000}'::jsonb,
  'R-06: se corrige la renovación (170.000 + 30.000 = 200.000) y sigue en el ciclo 2');
select results_eq(
  $$select ciclo, capital, meses, frecuencia::text, tasa, total, numero_cuotas, desembolso from prestamos
    where id = '00000000-0000-4000-9000-000000003101'$$,
  $$values (2, 200000::bigint, 1.5::numeric, 'quincenal', 2000, 260000::bigint, 3, (select d - 3 from hoy))$$,
  'R-06: el préstamo queda con los datos corregidos');
select results_eq(
  $$select numero, vence, valor from cuotas
    where prestamo_id = '00000000-0000-4000-9000-000000003101' and ciclo = 2 order by numero$$,
  $$values (1, (select d + 12 from hoy), 86700::bigint), (2, (select d + 27 from hoy), 86700::bigint),
      (3, (select d + 42 from hoy), 86600::bigint)$$,
  'R-03: solo quedan las cuotas de la corrección');
select results_eq(
  $$select ciclo, total, abonado, entregado, desembolso from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000003101' order by ciclo$$,
  $$values (1, 330000::bigint, 160000::bigint, 300000::bigint, (select d - 20 from hoy)),
      (2, 260000::bigint, 0::bigint, 30000::bigint, (select d - 3 from hoy))$$,
  'R-14: la caja solo cuenta lo entregado en la corrección, en su fecha');
select results_eq(
  $$select tipo::text, coalesce(datos ->> 'motivo', ''),
      coalesce(datos ->> 'entregado', datos -> 'renovacion' ->> 'entregado'), registrado_por::text
    from eventos where prestamo_id = '00000000-0000-4000-9000-000000003101'
      and tipo in ('renovacion', 'anulacion') order by id$$,
  $$values ('renovacion', '', '130000', '00000000-0000-4000-a000-000000000311'),
      ('anulacion', 'Corrección de la renovación', '130000', '00000000-0000-4000-a000-000000000311'),
      ('renovacion', '', '30000', '00000000-0000-4000-a000-000000000311')$$,
  'R-06: el historial guarda la original, la anulación con su motivo y la corregida');

-- Corregir de vuelta a E-01 con la fecha más antigua que se acepta: el último abono del ciclo 1, que es
-- antes del desembolso del ciclo que se corrige.
select is(
  corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 130000, 1, 'semanal', 1000, null,
    (select d from hoy) - 5, 170000, 330000),
  '{"ciclo": 2, "capital": 300000, "total": 330000}'::jsonb,
  'R-06 (E-01): se corrige otra vez, a 130.000 → 330.000, con fecha anterior a la guardada');

-- Una corrección que falla no deshace la renovación ------------------------------------------------
insert into fotos values ('P1 corregido', pg_temp.foto('00000000-0000-4000-9000-000000003101'));
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 30000, 1, 'semanal', 1000, null,
    (select d from hoy) - 6, 170000, 220000)$$,
  'PR001', 'La renovación no puede ser antes del último abono ('
    || (select to_char(d - 5, 'DD/MM/YYYY') from hoy) || ').',
  'R-06: al corregir limita el último abono del ciclo anterior');
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 30000, 1, 'semanal', 1000, null,
    (select d from hoy) + 1, 170000, 220000)$$,
  'PR001', 'La renovación no puede ser después de hoy.', 'R-06: no se corrige a una fecha futura');
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 30000, 1, 'semanal', 1000, null,
    null, 170000, 220000)$$,
  'PR001', 'Elige la fecha de la renovación.', 'R-06: corregir sin fecha no la cambia a hoy en silencio');
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 0, 1, 'semanal', 1000, null,
    (select d from hoy), 170000, 187000)$$,
  'PR001', 'Para renovar hay que entregarle dinero nuevo.', 'R-06: no se corrige a cero dinero nuevo');
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 30000, 1, 'semanal', 1000, null,
    (select d from hoy), 170000, 999999)$$,
  'PR001', 'El cálculo no coincide con el de la pantalla. Recarga y vuelve a intentar.',
  'R-06: si el total no es el confirmado, no se corrige');
select is(pg_temp.foto('00000000-0000-4000-9000-000000003101'),
  (select foto from fotos where nombre = 'P1 corregido'),
  'R-06: una corrección que falla deja la renovación, sus cuotas y el historial como estaban');

-- Dos pantallas con la misma renovación a la vista: la primera corrección pasa y la segunda no la pisa,
-- aunque el ciclo, el saldo y su total estén bien.
insert into vistos values ('P1', pg_temp.vigente('00000000-0000-4000-9000-000000003101'));
select lives_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101',
    (select evento from vistos where nombre = 'P1'), 130000, 1, 'quincenal', 1000, null,
    (select d from hoy) - 5, 170000, 330000)$$,
  'R-06: la primera de dos pantallas corrige');
insert into fotos values ('P1 primera', pg_temp.foto('00000000-0000-4000-9000-000000003101'));
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101',
    (select evento from vistos where nombre = 'P1'), 30000, 1, 'semanal', 1000, null,
    (select d from hoy) - 5, 170000, 220000)$$,
  'PR001', 'La renovación cambió mientras la corregías. Recarga y vuelve a intentar.',
  'R-06: la segunda, con la pantalla vieja, no pisa la corrección');
select is(pg_temp.foto('00000000-0000-4000-9000-000000003101'),
  (select foto from fotos where nombre = 'P1 primera'),
  'R-06: el intento con la pantalla vieja no cambia nada');

-- Deshacer después de corregir vuelve al original --------------------------------------------------
select is(
  anular_renovacion('00000000-0000-4000-9000-000000003101', 'Era de otro cliente'),
  '{"ciclo": 1}'::jsonb, 'R-06: una renovación corregida se puede deshacer');
select is(pg_temp.datos('00000000-0000-4000-9000-000000003101'),
  (select datos from original where id = '00000000-0000-4000-9000-000000003101'),
  'R-06: deshacer tras corregir devuelve el préstamo, las cuotas y la caja originales');
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003101', pg_temp.vigente('00000000-0000-4000-9000-000000003101'), 30000, 1, 'semanal', 1000, null,
    (select d from hoy), 170000, 220000)$$,
  'PR001', 'La renovación cambió mientras la corregías. Recarga y vuelve a intentar.', 'R-06: sin renovaciones no hay qué corregir');

-- Préstamo de un trabajador: el interés arrastrado (T-24) ------------------------------------------
-- 180.000 + 120.000 = 300.000 al 20 %/10 %: del trabajador 30.000 + 15.000 arrastrados.
select lives_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003103', 120000, 1, 'semanal', 2000, 1000,
    180000, 360000, (select d from hoy) - 4)$$,
  'R-06: se renueva el préstamo del trabajador con fecha pasada');
-- Se corrige a 20.000 y 20 %/5 %: 200.000, interés 40.000, del dueño 10.000, del trabajador 30.000 + 15.000.
select is(
  corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 20000, 1, 'semanal', 2000, 500,
    (select d from hoy) - 2, 180000, 240000),
  '{"ciclo": 2, "capital": 200000, "total": 240000}'::jsonb,
  'R-15: se corrigen el monto y la tasa del dueño');
select results_eq(
  $$select trabajador_id::text, tasa_dueno, interes_dueno, interes_trabajador_arrastrado from prestamos
    where id = '00000000-0000-4000-9000-000000003103'$$,
  $$values ('00000000-0000-4000-b000-000000000311', 500, 10000::bigint, 15000::bigint)$$,
  'R-15: el arrastre sale del ciclo anterior: no se pierde ni se suma dos veces');
select results_eq(
  $$select ciclo, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000003103' order by ciclo$$,
  $$values (1, 30000::bigint), (2, 45000::bigint)$$,
  'R-15: la caja ve el interés del trabajador de cada ciclo');

-- Pagos del trabajador por aprobar (T-14b): la corrección no los deja sin poder aprobarse. Hay 230.000
-- por aprobar, el más viejo de hace 2 días (el día de la renovación).
reset role;
insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000000311', '00000000-0000-4000-9000-000000003103', 200000, (select d from hoy)),
  ('00000000-0000-4000-b000-000000000311', '00000000-0000-4000-9000-000000003103', 30000, (select d from hoy) - 2);
set local role authenticated;
insert into fotos values ('P3 cobros', pg_temp.foto('00000000-0000-4000-9000-000000003103'));
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 20000, 1, 'semanal', 2000, 500,
    (select d from hoy) - 1, 180000, 240000)$$,
  'PR001', 'Para corregirla, rechaza primero los pagos del trabajador: hay uno por aprobar del '
    || (select to_char(d - 2, 'DD/MM/YYYY') from hoy) || ', antes de la nueva fecha de la renovación.',
  'R-16: no se corrige a una fecha posterior a un pago por aprobar');
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 1000, 1, 'semanal', 2000, 500,
    (select d from hoy) - 2, 180000, 217200)$$,
  'PR001', 'Para corregirla, rechaza primero los pagos del trabajador: hay $230.000 por aprobar y con la corrección el préstamo queda en $217.200.',
  'R-16: no se corrige a un total menor que lo que está por aprobar');
select is(pg_temp.foto('00000000-0000-4000-9000-000000003103'), (select foto from fotos where nombre = 'P3 cobros'),
  'R-16: los intentos con pagos por aprobar no cambian nada');
-- 180.000 + 11.667 = 191.667 al 20 %: total 230.000 (interés 38.333), justo lo que está por aprobar.
select lives_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 11667, 1, 'semanal', 2000, 500,
    (select d from hoy) - 2, 180000, 230000)$$,
  'R-16: con la fecha del pago y un total igual a lo que está por aprobar, sí se corrige');
select lives_ok(
  $$select rechazar_cobro_trabajador(id, 'Prueba') from cobros_trabajador
    where prestamo_id = '00000000-0000-4000-9000-000000003103'$$,
  'R-16: se rechazan los pagos por aprobar');
select lives_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 20000, 1, 'semanal', 2000, 500,
    (select d from hoy) - 1, 180000, 240000)$$,
  'R-16: los pagos ya rechazados no impiden corregir');
select lives_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 20000, 1, 'semanal', 2000, 500,
    (select d from hoy) - 2, 180000, 240000)$$,
  'R-06: se devuelve la fecha de hace 2 días');

-- Con abonos ya no se corrige.
select lives_ok(
  $$select registrar_abono('00000000-0000-4000-9000-000000003103', 10000, (select d from hoy) - 1)$$,
  'R-04: se abona a la renovación corregida');
insert into fotos values ('P3', pg_temp.foto('00000000-0000-4000-9000-000000003103'));
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 30000, 1, 'semanal', 2000, 1000,
    (select d from hoy) - 2, 180000, 252000)$$,
  'PR001', 'La renovación ya tiene abonos: anúlalos primero si fueron un error.',
  'R-06: una renovación con abonos no se corrige');
select is(pg_temp.foto('00000000-0000-4000-9000-000000003103'), (select foto from fotos where nombre = 'P3'),
  'R-06: el intento con abonos no cambia nada');

-- Segunda renovación: corregirla parte del ciclo 2, no del 1. Debe 230.000 (total 240.000 − 10.000).
-- Del trabajador en el ciclo 2: 45.000; de los 10.000, del dueño floor(10.000 × 195.000 / 240.000) =
-- 8.125 y suyos 1.875: quedan 43.125.
select lives_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003103', 70000, 1, 'semanal', 2000, 1000,
    230000, 360000, (select d from hoy) - 1)$$,
  'R-06: se renueva otra vez');
select lives_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003103', pg_temp.vigente('00000000-0000-4000-9000-000000003103'), 20000, 1, 'semanal', 2000, 1000,
    (select d from hoy), 230000, 300000)$$,
  'R-06: se corrige la segunda renovación');
select results_eq(
  $$select ciclo, entregado, desembolso, interes_trabajador from ciclos_caja
    where prestamo_id = '00000000-0000-4000-9000-000000003103' order by ciclo$$,
  $$values (1, 300000::bigint, (select d - 20 from hoy), 30000::bigint),
      (2, 20000::bigint, (select d - 2 from hoy), 45000::bigint),
      (3, 20000::bigint, (select d from hoy), 68125::bigint)$$,
  'R-14, R-15: los ciclos anteriores leen la renovación corregida, no la deshecha');

-- Dos renovaciones seguidas y se deshace la segunda: la vigente es la del ciclo 2, aunque el último
-- evento de renovación sea el del ciclo 3. P2 va en el ciclo 3 (330.000 + 70.000 → 480.000; + 20.000).
select is(anular_renovacion('00000000-0000-4000-9000-000000003102', 'La segunda sobró'), '{"ciclo": 2}'::jsonb,
  'R-06: se deshace la segunda renovación de P2');
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003102', (select max(id) from eventos
      where prestamo_id = '00000000-0000-4000-9000-000000003102' and tipo = 'renovacion'), 70000, 1, 'semanal', 1000, null,
    (select d from hoy) - 20, 330000, 440000)$$,
  'PR001', 'La renovación cambió mientras la corregías. Recarga y vuelve a intentar.',
  'R-06: con el evento de la renovación deshecha no se corrige la que queda');
select is(
  corregir_renovacion('00000000-0000-4000-9000-000000003102', pg_temp.vigente('00000000-0000-4000-9000-000000003102'), 70000, 1, 'semanal', 1000, null,
    (select d from hoy) - 10, 330000, 440000),
  '{"ciclo": 2, "capital": 400000, "total": 440000}'::jsonb,
  'R-06: deshecha la segunda, la primera se puede corregir');

-- Un pago por aprobar de un ciclo anterior ya no se puede aprobar: no estorba al corregir la vigente.
reset role;
insert into prestamos (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total,
  numero_cuotas, valor_cuota, ultima_cuota, desembolso, trabajador_id, tasa_dueno)
values ('00000000-0000-4000-9000-000000003105', '00000000-0000-4000-8000-000000000311', 1, 300000, 1,
  'semanal', 2000, 60000, 360000, 4, 90000, 90000, (select d from hoy) - 20,
  '00000000-0000-4000-b000-000000000311', 1000);
insert into cuotas (prestamo_id, ciclo, numero, vence, valor)
select '00000000-0000-4000-9000-000000003105', 1, n, (select d from hoy) - 20 + 7 * n, 90000 from generate_series(1, 4) as n;
insert into cobros_trabajador (trabajador_id, prestamo_id, valor, fecha) values
  ('00000000-0000-4000-b000-000000000311', '00000000-0000-4000-9000-000000003105', 90000, (select d from hoy) - 15);
set local role authenticated;
select lives_ok(
  $$select renovar_prestamo('00000000-0000-4000-9000-000000003105', 40000, 1, 'semanal', 2000, 1000,
    360000, 480000, (select d from hoy) - 4)$$,
  'R-06: el dueño renueva con un pago por aprobar del ciclo 1');
select is((select ciclo::text || ' ' || estado from cobros_trabajador
    where prestamo_id = '00000000-0000-4000-9000-000000003105'), '1 pendiente',
  'R-16: el pago sigue pendiente en el ciclo 1');
select lives_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003105', pg_temp.vigente('00000000-0000-4000-9000-000000003105'), 40000, 1, 'semanal', 2000, 1000,
    (select d from hoy) - 2, 360000, 480000)$$,
  'R-16: ese pago viejo no impide corregir la renovación');
-- Los controles de renovar_prestamo que protegen el dinero, también al corregir.
insert into fotos values ('P5', pg_temp.foto('00000000-0000-4000-9000-000000003105'));
select throws_ok(
  $$select corregir_renovacion('00000000-0000-4000-9000-000000003105', pg_temp.vigente('00000000-0000-4000-9000-000000003105'), 40000, 1, 'semanal', 2000, 1000,
    (select d from hoy) - 2, 350000, 480000)$$,
  'PR001', 'El saldo cambió mientras renovabas (ahora es 360000). Revisa y vuelve a intentar.',
  'R-06: con un saldo anterior distinto al visto no se corrige');
select is(pg_temp.foto('00000000-0000-4000-9000-000000003105'), (select foto from fotos where nombre = 'P5'),
  'R-06: y la renovación queda como estaba');
reset role;

select * from finish();
rollback;
