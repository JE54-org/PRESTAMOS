-- Datos de prueba SINTÉTICOS para la base local (T-05). Nombres y cédulas inventados: no son personas
-- reales. Se cargan con `npx supabase db reset`. Nunca se cargan en producción.
-- PIN de cada cliente = últimos 4 dígitos de su cédula (lo calcula el trigger clientes_pin_al_crear).
-- Los valores de cada préstamo salen del motor (src/lib/prestamo.ts) con tasa 10 % (1000).

insert into public.clientes (id, cedula, nombre, telefono, direccion, barrio) values
  ('00000000-0000-4000-8000-000000000001', '1000000001', 'Ana Prueba', '3000000001', 'Calle 1 # 1-01', 'Centro'),
  ('00000000-0000-4000-8000-000000000002', '1000000002', 'Bruno Ejemplo', '3000000002', 'Carrera 2 # 2-02', 'La Francia'),
  ('00000000-0000-4000-8000-000000000003', '1000000003', 'Carla Demo', '3000000003', 'Calle 3 # 3-03', 'Chipre'),
  ('00000000-0000-4000-8000-000000000004', '1000000004', 'Diego Muestra', '3000000004', 'Carrera 4 # 4-04', 'Palermo');

-- Préstamos (vigentes) ---------------------------------------------------------------------------
-- A1: Ana, 1.000.000 a 3 meses semanal → 1.300.000 en 12 cuotas de 108.400 (última 107.600). Al día.
-- B1: Bruno, 500.000 a 2 meses quincenal → 600.000 en 4 cuotas de 150.000. En mora.
-- C1: Carla, 300.000 a 1 mes mensual → 330.000 en 1 cuota.
-- C2: Carla, 2.000.000 a 6 meses mensual → 3.200.000 en 6 cuotas de 533.400 (última 533.000).
-- D1: Diego, 300.000 a 1 mes semanal → 330.000 en 4 cuotas de 82.500; se renueva más abajo (ciclo 2).

insert into public.prestamos
  (id, cliente_id, ciclo, capital, meses, frecuencia, tasa, interes, total, numero_cuotas, valor_cuota, ultima_cuota, desembolso)
values
  ('00000000-0000-4000-9000-0000000000a1', '00000000-0000-4000-8000-000000000001', 1, 1000000, 3, 'semanal',   1000, 300000,  1300000, 12, 108400, 107600, '2026-11-01'),
  ('00000000-0000-4000-9000-0000000000b1', '00000000-0000-4000-8000-000000000002', 1,  500000, 2, 'quincenal', 1000, 100000,   600000,  4, 150000, 150000, '2026-10-01'),
  ('00000000-0000-4000-9000-0000000000c1', '00000000-0000-4000-8000-000000000003', 1,  300000, 1, 'mensual',   1000,  30000,   330000,  1, 330000, 330000, '2026-11-20'),
  ('00000000-0000-4000-9000-0000000000c2', '00000000-0000-4000-8000-000000000003', 1, 2000000, 6, 'mensual',   1000, 1200000, 3200000,  6, 533400, 533000, '2026-09-15'),
  ('00000000-0000-4000-9000-0000000000d1', '00000000-0000-4000-8000-000000000004', 1,  300000, 1, 'semanal',   1000,  30000,   330000,  4,  82500,  82500, '2026-10-05');

-- Cuotas del ciclo vigente, con la misma regla de fechas del motor: semanal +7 días, quincenal
-- +15 días, mensual el mismo día (Postgres ajusta al último día del mes corto).
insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
select
  p.id,
  p.ciclo,
  n,
  case p.frecuencia
    when 'semanal' then p.desembolso + 7 * n
    when 'quincenal' then p.desembolso + 15 * n
    else (p.desembolso + make_interval(months => n))::date
  end,
  case when n = p.numero_cuotas then p.ultima_cuota else p.valor_cuota end
from public.prestamos p
cross join lateral generate_series(1, p.numero_cuotas) as n;

-- Renovación de Diego el 2026-11-02: debía 170.000 (330.000 − 160.000 abonados en el ciclo 1),
-- recibe 130.000 y vuelve a quedar en 300.000 de capital. El ciclo 1 queda como historial.
insert into public.abonos (prestamo_id, ciclo, valor, fecha) values
  ('00000000-0000-4000-9000-0000000000d1', 1, 80000, '2026-10-12'),
  ('00000000-0000-4000-9000-0000000000d1', 1, 80000, '2026-10-20');

update public.prestamos set ciclo = 2, desembolso = '2026-11-02'
where id = '00000000-0000-4000-9000-0000000000d1';

insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
select p.id, p.ciclo, n, p.desembolso + 7 * n,
  case when n = p.numero_cuotas then p.ultima_cuota else p.valor_cuota end
from public.prestamos p
cross join lateral generate_series(1, p.numero_cuotas) as n
where p.id = '00000000-0000-4000-9000-0000000000d1';

-- Abonos -----------------------------------------------------------------------------------------
insert into public.abonos (prestamo_id, ciclo, valor, fecha) values
  -- Ana: 4 cuotas pagadas a tiempo
  ('00000000-0000-4000-9000-0000000000a1', 1, 108400, '2026-11-08'),
  ('00000000-0000-4000-9000-0000000000a1', 1, 108400, '2026-11-15'),
  ('00000000-0000-4000-9000-0000000000a1', 1, 108400, '2026-11-22'),
  ('00000000-0000-4000-9000-0000000000a1', 1, 108400, '2026-11-29'),
  -- Bruno: solo la primera cuota; el resto vencido
  ('00000000-0000-4000-9000-0000000000b1', 1, 150000, '2026-10-15'),
  -- Carla, préstamo grande: dos cuotas
  ('00000000-0000-4000-9000-0000000000c2', 1, 533400, '2026-10-15'),
  ('00000000-0000-4000-9000-0000000000c2', 1, 533400, '2026-11-14'),
  -- Diego, ciclo 2: tres cuotas
  ('00000000-0000-4000-9000-0000000000d1', 2, 82500, '2026-11-09'),
  ('00000000-0000-4000-9000-0000000000d1', 2, 82500, '2026-11-16'),
  ('00000000-0000-4000-9000-0000000000d1', 2, 82500, '2026-11-23');

-- Historial --------------------------------------------------------------------------------------
insert into public.eventos (prestamo_id, tipo, datos, creado_en) values
  ('00000000-0000-4000-9000-0000000000a1', 'creacion', '{"capital": 1000000, "desembolso": "2026-11-01"}', '2026-11-01'),
  ('00000000-0000-4000-9000-0000000000b1', 'creacion', '{"capital": 500000, "desembolso": "2026-10-01"}', '2026-10-01'),
  ('00000000-0000-4000-9000-0000000000c1', 'creacion', '{"capital": 300000, "desembolso": "2026-11-20"}', '2026-11-20'),
  ('00000000-0000-4000-9000-0000000000c2', 'creacion', '{"capital": 2000000, "desembolso": "2026-09-15"}', '2026-09-15'),
  ('00000000-0000-4000-9000-0000000000d1', 'creacion', '{"capital": 300000, "desembolso": "2026-10-05"}', '2026-10-05'),
  ('00000000-0000-4000-9000-0000000000d1', 'renovacion',
    '{"ciclo": 2, "saldo_anterior": 170000, "entregado": 130000, "capital_nuevo": 300000, "desembolso": "2026-11-02"}', '2026-11-02');
