-- T-22 · Cuentas del trabajador (R-16, R-18, R-15): lo que el trabajador ve de su ganancia y de sus
-- cierres en su área. El trabajador no puede leer la caja del dueño (movimientos, eventos ni pagos),
-- así que esta función, de solo lectura, le devuelve únicamente lo suyo:
--   - inicio_caja: el día del primer ingreso del dueño (desde ahí cuenta lo que se le debe; T-17);
--   - ciclos: sus filas de la vista ciclos_caja, sin los préstamos anulados (total, abonado,
--     entregado, su interés y la fecha de cada ciclo);
--   - abonos: los abonos de sus préstamos no anulados (préstamo, ciclo, valor y fecha);
--   - pagos: lo que el dueño le ha pagado (valor y fecha).
-- Con eso la app calcula, con las mismas funciones de la caja y los cierres (src/lib/caja.ts y
-- src/lib/cierres.ts), lo que espera ganar, lo que ya ganó, lo que se le debe y sus cierres.
-- Sin trabajador activo en la sesión (administrador, cliente, anónimo o trabajador inactivo)
-- devuelve null.
-- Vuelta atrás: supabase/rollback/20261211140000_cuentas_del_trabajador.sql

create function public.cuentas_del_trabajador()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with t as (select public.trabajador_de_la_sesion() as id)
  select case when t.id is null then null else jsonb_build_object(
    'inicio_caja', (
      select min(m.fecha) from public.movimientos_caja m where m.tipo = 'ingreso'
    ),
    'ciclos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'prestamo_id', c.prestamo_id,
        'estado', c.estado,
        'ciclo', c.ciclo,
        'total', c.total,
        'abonado', c.abonado,
        'entregado', c.entregado,
        'en_caja', c.en_caja,
        'abonado_en_caja', c.abonado_en_caja,
        'interes_trabajador', c.interes_trabajador,
        'desembolso', c.desembolso
      ) order by c.prestamo_id, c.ciclo)
      from public.ciclos_caja c
      where c.trabajador_id = t.id and c.estado <> 'anulado'
    ), '[]'::jsonb),
    'abonos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'prestamo_id', a.prestamo_id,
        'ciclo', a.ciclo,
        'valor', a.valor,
        'fecha', a.fecha
      ) order by a.fecha, a.id)
      from public.abonos a
      join public.prestamos p on p.id = a.prestamo_id
      where p.trabajador_id = t.id and p.estado <> 'anulado'
    ), '[]'::jsonb),
    'pagos', coalesce((
      select jsonb_agg(jsonb_build_object('valor', g.valor, 'fecha', g.fecha) order by g.fecha, g.id)
      from public.pagos_trabajadores g
      where g.trabajador_id = t.id
    ), '[]'::jsonb)
  ) end
  from t;
$$;

revoke execute on function public.cuentas_del_trabajador() from public, anon;
grant execute on function public.cuentas_del_trabajador() to authenticated;
