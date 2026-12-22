-- T-27 · Límite hacia atrás del desembolso (R-02, R-03; decisión del responsable del 2026-12-21).
--
-- Un préstamo nuevo no puede tener un desembolso de hace más de 12 meses (respecto a hoy en
-- Colombia): así un año mal escrito al pasar el cuaderno no crea un préstamo con años de mora. El día
-- exacto de hace 12 meses se acepta; uno antes, no. "12 meses" es `hoy - interval '12 months'` de
-- PostgreSQL: si ese día no existe (29 de febrero) cuenta el último día del mes. La aplicación usa la
-- misma regla (`desembolsoMasAntiguo` en src/lib/nuevo-prestamo.ts) y el mismo mensaje.
--
-- Diseño: el chequeo va en un solo lugar, `crear_prestamo`, porque es el único camino con el que se
-- crea un préstamo con fecha de desembolso elegida: lo llaman crear_cliente_con_prestamo (T-18),
-- aprobar_solicitud (T-19) y crear_prestamo_de_cliente (T-25). La renovación no recibe fecha (usa
-- hoy) y anular_renovacion solo devuelve la fecha que ya tenía el préstamo. No se usa un trigger en
-- `prestamos`: también saltaría con los datos sintéticos y las pruebas que insertan préstamos
-- directo, y la regla es de "préstamo nuevo", no de la tabla. Los préstamos que ya existen no se
-- tocan. Se recrea la versión vigente (20261210180000_quincenal_15_dias.sql) con un chequeo más;
-- `create or replace` conserva los permisos y el comentario de la función.
-- Vuelta atrás: supabase/rollback/20261221120000_limite_desembolso.sql

create or replace function public.crear_prestamo(
  p_cliente_id uuid,
  p_capital bigint,
  p_meses integer,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_interes bigint,
  p_total bigint,
  p_numero_cuotas integer,
  p_valor_cuota bigint,
  p_ultima_cuota bigint,
  p_desembolso date,
  p_cuotas jsonb,
  p_trabajador_id uuid default null,
  p_tasa_dueno integer default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prestamo uuid;
  v_interes_dueno bigint;
  v_cuotas integer;
  v_suma numeric;
  v_numeros_ok boolean;
  v_fechas_ok boolean;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_ultima bigint;
begin
  if p_cuotas is null or jsonb_typeof(p_cuotas) <> 'array' then
    raise exception 'Las cuotas deben ser una lista' using errcode = '22023';
  end if;

  -- El desembolso puede ser hoy o antes (préstamos que ya estaban en el cuaderno), nunca futuro.
  if p_desembolso is null or p_desembolso > v_hoy then
    raise exception 'El desembolso no puede ser después de hoy' using errcode = '23514';
  end if;
  -- T-27: hasta 12 meses atrás (el mismo día de hace 12 meses se acepta).
  if p_desembolso < (v_hoy - interval '12 months')::date then
    raise exception 'Revisa la fecha: es de hace más de 12 meses.' using errcode = '23514';
  end if;

  -- Las cuotas cuadran con el préstamo (ver T-07b, 20261207120000_alta_con_prestamo.sql); desde
  -- T-14a la quincenal vence cada 15 días.
  select count(*),
         sum(c.valor),
         bool_and(c.numero = c.posicion),
         bool_and(c.vence = case p_frecuencia
           when 'semanal' then p_desembolso + 7 * c.numero
           when 'quincenal' then p_desembolso + 15 * c.numero
           else (p_desembolso + make_interval(months => c.numero))::date
         end),
         max(c.valor) filter (where c.numero = p_numero_cuotas)
    into v_cuotas, v_suma, v_numeros_ok, v_fechas_ok, v_ultima
  from (
    select x.numero, x.vence, x.valor,
           row_number() over (order by x.numero) as posicion
    from jsonb_to_recordset(p_cuotas) as x(numero integer, vence date, valor bigint)
  ) c;

  if v_cuotas <> p_numero_cuotas or not v_numeros_ok then
    raise exception 'Las cuotas no son las % del préstamo', p_numero_cuotas using errcode = '23514';
  end if;
  if not v_fechas_ok then
    raise exception 'Las fechas de las cuotas no siguen la frecuencia desde el desembolso'
      using errcode = '23514';
  end if;
  if v_suma <> p_total or v_ultima is distinct from p_ultima_cuota or exists (
    select 1 from jsonb_to_recordset(p_cuotas) as x(numero integer, valor bigint)
    where x.numero < p_numero_cuotas and x.valor <> p_valor_cuota
  ) then
    raise exception 'Los valores de las cuotas no cuadran con el préstamo' using errcode = '23514';
  end if;

  -- RLS (administrador) y la llave foránea del trabajador se revisan al insertar.
  insert into public.prestamos (
    cliente_id, capital, meses, frecuencia, tasa, interes, total,
    numero_cuotas, valor_cuota, ultima_cuota, desembolso, creado_por, trabajador_id, tasa_dueno
  ) values (
    p_cliente_id, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, (select auth.uid()),
    p_trabajador_id, p_tasa_dueno
  )
  returning id, interes_dueno into v_prestamo, v_interes_dueno;

  -- A un trabajador inactivo no se le asignan préstamos nuevos (23503: el mismo código de la llave
  -- foránea, para que la aplicación diga "ese trabajador no está disponible").
  if p_trabajador_id is not null and not exists (
    select 1 from public.trabajadores t where t.id = p_trabajador_id and t.activo
  ) then
    raise exception 'El trabajador no existe o no está activo' using errcode = '23503';
  end if;

  insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
  select v_prestamo, 1, x.numero, x.vence, x.valor
  from jsonb_to_recordset(p_cuotas) as x(numero integer, vence date, valor bigint);

  -- El evento guarda el reparto del ciclo: la vista ciclos_caja lo lee para ciclos anteriores
  -- cuando el préstamo se renueve.
  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    v_prestamo,
    'creacion',
    jsonb_build_object(
      'capital', p_capital, 'meses', p_meses, 'frecuencia', p_frecuencia, 'tasa', p_tasa,
      'total', p_total, 'numero_cuotas', p_numero_cuotas, 'valor_cuota', p_valor_cuota,
      'ultima_cuota', p_ultima_cuota, 'desembolso', p_desembolso,
      'trabajador_id', p_trabajador_id, 'tasa_dueno', p_tasa_dueno,
      'interes_trabajador', p_interes - v_interes_dueno
    ),
    (select auth.uid())
  );

  return v_prestamo;
end;
$$;
