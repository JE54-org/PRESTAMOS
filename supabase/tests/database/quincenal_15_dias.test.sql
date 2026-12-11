-- Pruebas de la quincenal cada 15 días (T-14a; R-03). Decisión del responsable del 2026-12-10.
-- Corren con `npx supabase test db` sobre la base local; todo va en una transacción que se deshace.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(2);

insert into auth.users (id, email) values
  ('00000000-0000-4000-a000-000000000151', 'admin.quincenal@ejemplo.test');
insert into perfiles (id, nombre, rol) values
  ('00000000-0000-4000-a000-000000000151', 'Administrador quincenal', 'admin');
insert into clientes (id, cedula, nombre, telefono, direccion, barrio) values
  ('00000000-0000-4000-c000-000000000151', '7200000001', 'Cliente quincenal', '3003330001', 'Calle 1', 'Centro');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-4000-a000-000000000151", "role": "authenticated"}';

select lives_ok(
  $$select crear_prestamo('00000000-0000-4000-c000-000000000151',
    300000, 1, 'quincenal', 1000, 30000, 330000, 2, 165000, 165000, '2026-11-01',
    '[{"numero":1,"vence":"2026-11-16","valor":165000},{"numero":2,"vence":"2026-12-01","valor":165000}]')$$,
  'R-03: la quincenal vence cada 15 días desde el desembolso'
);
select throws_ok(
  $$select crear_prestamo('00000000-0000-4000-c000-000000000151',
    300000, 1, 'quincenal', 1000, 30000, 330000, 2, 165000, 165000, '2026-11-01',
    '[{"numero":1,"vence":"2026-11-15","valor":165000},{"numero":2,"vence":"2026-11-29","valor":165000}]')$$,
  '23514', null, 'R-03: la regla vieja de cada 14 días ya no se acepta'
);
reset role;

select * from finish();
rollback;
