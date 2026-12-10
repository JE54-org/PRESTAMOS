-- Pruebas de las metas de capital (T-16; R-17): permisos, RLS, límites y fechas.
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(36);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000061', 'admin.metas@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000062', 'sin.rol.metas@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000061', 'Administrador de prueba', 'admin');

-- Fechas relativas a hoy en Colombia, para que las pruebas no caduquen.
create temporary table fechas_prueba as
select (now() at time zone 'America/Bogota')::date as hoy;
grant select on fechas_prueba to authenticated;

-- Permisos ---------------------------------------------------------------------------------------
select ok(not has_table_privilege('anon', 'public.metas', 'select'),
  'R-12: sin sesión no se leen las metas');
select ok(not has_table_privilege('authenticated', 'public.metas', 'delete'),
  'R-17: nadie borra una meta por la API');
select ok(not has_column_privilege('authenticated', 'public.metas', 'creada_por', 'insert'),
  'R-17: el autor de la meta no se manda desde la app');
select ok(not has_column_privilege('authenticated', 'public.metas', 'creada_por', 'update'),
  'R-17: el autor de la meta no se cambia desde la app');
select ok(has_column_privilege('authenticated', 'public.metas', 'monto', 'update'),
  'R-17: el monto de la meta se puede editar');

set local role anon;
select throws_ok('select count(*) from public.metas', '42501', null,
  'R-12: sin sesión leer las metas falla');
reset role;

-- Una meta creada por el administrador, para probar al usuario sin rol.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000061", "role": "authenticated"}';
insert into public.metas (nombre, monto, fecha_limite)
select 'Meta de prueba', 10000000, hoy + 22 from fechas_prueba;
reset role;

-- Usuario con sesión sin rol de administrador ---------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000062", "role": "authenticated"}';
select is((select count(*)::int from public.metas), 0,
  'R-12: sin rol de administrador no se ven las metas (RLS)');
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) values ('Otra', 1000, '2999-01-01')$$,
  '42501', null, 'R-12: sin rol de administrador no se crea una meta'
);
update public.metas set monto = 1 where nombre = 'Meta de prueba';
reset role;
select is((select monto from public.metas where nombre = 'Meta de prueba'), 10000000::bigint,
  'R-12: sin rol de administrador no se edita una meta (RLS no la deja ver)');

-- Administrador ----------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000061", "role": "authenticated"}';

select is((select count(*)::int from public.metas), 1, 'R-17: el administrador lee sus metas');
select is(
  (select creada_por from public.metas where nombre = 'Meta de prueba'),
  '00000000-0000-4000-a000-000000000061'::uuid,
  'R-17: el autor de la meta es quien la crea'
);
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite, creada_por)
    values ('Ajena', 1000, '2999-01-01', '00000000-0000-4000-a000-000000000062')$$,
  '42501', null, 'R-17: no se puede crear una meta a nombre de otro'
);

-- Límites del monto y del nombre.
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) values ('Cero', 0, '2999-01-01')$$,
  '23514', null, 'R-17: el monto de la meta debe ser mayor que cero'
);
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) values ('Negativa', -5, '2999-01-01')$$,
  '23514', null, 'R-17: el monto de la meta no puede ser negativo'
);
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) values ('Grande', 1000000001, '2999-01-01')$$,
  '23514', null, 'R-17: el monto de la meta tiene tope de mil millones'
);
select lives_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) values ('Tope', 1000000000, '2999-01-01')$$,
  'R-17: el tope de mil millones se acepta'
);
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) values ('   ', 1000, '2999-01-01')$$,
  '23514', null, 'R-17: el nombre de la meta no puede estar vacío'
);
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) values (repeat('a', 61), 1000, '2999-01-01')$$,
  '23514', null, 'R-17: el nombre de la meta tiene máximo 60 letras'
);

-- Fechas: hoy sí, ayer no; editar el monto de una meta vencida sí, moverla al pasado no.
select lives_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) select 'Hoy', 1000, hoy from fechas_prueba$$,
  'R-17: la fecha límite puede ser hoy'
);
select throws_ok(
  $$insert into public.metas (nombre, monto, fecha_limite) select 'Ayer', 1000, hoy - 1 from fechas_prueba$$,
  '23514', null, 'R-17: la fecha límite no puede ser antes de hoy'
);
select throws_ok(
  $$update public.metas set fecha_limite = (select hoy - 1 from fechas_prueba) where nombre = 'Meta de prueba'$$,
  '23514', null, 'R-17: al editar, la fecha límite no se puede mover al pasado'
);

-- Una meta que ya venció (se simula como superusuario) se puede renombrar o cambiar de monto.
-- El trigger revisa la fecha al insertar; para simular una meta vieja se apaga solo aquí.
reset role;
alter table public.metas disable trigger metas_preparar;
insert into public.metas (nombre, monto, fecha_limite, creada_por)
select 'Vencida', 5000, hoy - 10, '00000000-0000-4000-a000-000000000061' from fechas_prueba;
alter table public.metas enable trigger metas_preparar;
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000061", "role": "authenticated"}';
select lives_ok(
  $$update public.metas set monto = 6000, nombre = 'Vencida editada' where nombre = 'Vencida'$$,
  'R-17: una meta vencida se puede editar sin tocar su fecha'
);
select is((select monto from public.metas where nombre = 'Vencida editada'), 6000::bigint,
  'R-17: el cambio de monto de la meta vencida se guarda');

-- Editar: se guarda, el autor y la creación no cambian y la hora de actualización sí.
update public.metas set monto = 12000000, nombre = 'Meta editada'
where nombre = 'Meta de prueba';
select is((select monto from public.metas where nombre = 'Meta editada'), 12000000::bigint,
  'R-17: el administrador edita el monto de una meta');
select is(
  (select creada_por from public.metas where nombre = 'Meta editada'),
  '00000000-0000-4000-a000-000000000061'::uuid,
  'R-17: editar no cambia el autor'
);
select throws_ok(
  $$delete from public.metas where nombre = 'Meta editada'$$,
  '42501', null, 'R-17: el administrador tampoco borra metas'
);
reset role;

-- Probador T-16 ----------------------------------------------------------------------------------
select ok(not has_any_column_privilege('anon', 'public.metas', 'insert'),
  'R-12: sin sesión no se crean metas (ni por columnas)');
select ok(not has_column_privilege('authenticated', 'public.metas', 'creada_en', 'update'),
  'R-17: la hora de creación de la meta no se cambia desde la app');

-- Sin WHERE, un UPDATE no pasa por la política de lectura: lo frena la de edición.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000062", "role": "authenticated"}';
update public.metas set monto = 1;
reset role;
select is((select count(*)::int from public.metas where monto = 1), 0,
  'R-12: sin rol de administrador un UPDATE sin filtro no cambia ninguna meta');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000061", "role": "authenticated"}';
select throws_ok(
  $$update public.metas set fecha_limite = (select hoy - 5 from fechas_prueba) where nombre = 'Vencida editada'$$,
  '23514', null, 'R-17: una meta vencida no se mueve a otra fecha pasada'
);
select lives_ok(
  $$update public.metas set fecha_limite = (select hoy + 30 from fechas_prueba) where nombre = 'Vencida editada'$$,
  'R-17: una meta vencida se puede mover a una fecha futura'
);
select throws_ok(
  $$update public.metas set monto = 0 where nombre = 'Meta editada'$$,
  '23514', null, 'R-17: al editar, el monto sigue siendo mayor que cero'
);
select throws_ok(
  $$update public.metas set nombre = '   ' where nombre = 'Meta editada'$$,
  '23514', null, 'R-17: al editar, el nombre no puede quedar vacío'
);
reset role;

-- Aunque alguien con más permisos lo intente, la base no cambia el autor por otro.
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000062', 'Otro perfil', 'admin');
update public.metas set creada_por = '00000000-0000-4000-a000-000000000062'
where nombre = 'Meta editada';
select is(
  (select creada_por from public.metas where nombre = 'Meta editada'),
  '00000000-0000-4000-a000-000000000061'::uuid,
  'R-17: la base conserva el autor de la meta al editarla'
);
select is(
  (select fecha_limite from public.metas where nombre = 'Vencida editada'),
  (select hoy + 30 from fechas_prueba),
  'R-17: la nueva fecha de la meta que estaba vencida se guarda'
);

-- Borrar el perfil del autor deja sus metas sin autor (on delete set null), sin fallar.
delete from perfiles where id = '00000000-0000-4000-a000-000000000061';
select is(
  (select count(*)::int from public.metas
   where creada_por is null and nombre in ('Meta editada', 'Vencida editada')),
  2,
  'R-17: borrar el perfil del autor deja sus metas sin autor'
);

select * from finish();
rollback;
