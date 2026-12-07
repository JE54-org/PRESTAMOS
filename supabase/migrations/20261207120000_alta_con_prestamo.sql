-- T-07b · Crear un préstamo con sus cuotas y su evento, y el alta de cliente con préstamo
-- (R-01, R-02, R-03). Todo pasa en una sola transacción: si algo falla no queda un cliente sin su
-- préstamo ni un préstamo sin cuotas.
-- Las funciones corren con los permisos de quien llama (security invoker): RLS sigue exigiendo un
-- administrador en cada tabla. Los valores del préstamo los calcula el motor (src/lib/prestamo.ts)
-- y las restricciones de public.prestamos los comprueban; aquí se comprueba además que las cuotas
-- cuadren con el préstamo, que el desembolso no sea futuro y que cada cuota venza en la fecha que
-- le toca según la frecuencia (misma regla del motor).
-- Vuelta atrás: supabase/rollback/20261207120000_alta_con_prestamo.sql
-- Nota: corregida tras el probador de T-07b antes de aplicarse en un entorno compartido (solo local).

create function public.crear_prestamo(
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
  p_cuotas jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prestamo uuid;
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

  -- Las cuotas cuadran con el préstamo: números 1..n sin saltos; la cuota n vence n periodos
  -- después del desembolso (semanal 7 días, quincenal 14, mensual el mismo día, o el último del
  -- mes si es más corto: `date + interval` de PostgreSQL ajusta igual que el motor); la suma igual
  -- al total, la última igual a ultima_cuota y las demás a valor_cuota.
  select count(*),
         sum(c.valor),
         bool_and(c.numero = c.posicion),
         bool_and(c.vence = case p_frecuencia
           when 'semanal' then p_desembolso + 7 * c.numero
           when 'quincenal' then p_desembolso + 14 * c.numero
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

  insert into public.prestamos (
    cliente_id, capital, meses, frecuencia, tasa, interes, total,
    numero_cuotas, valor_cuota, ultima_cuota, desembolso, creado_por
  ) values (
    p_cliente_id, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, (select auth.uid())
  )
  returning id into v_prestamo;

  insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
  select v_prestamo, 1, x.numero, x.vence, x.valor
  from jsonb_to_recordset(p_cuotas) as x(numero integer, vence date, valor bigint);

  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    v_prestamo,
    'creacion',
    jsonb_build_object(
      'capital', p_capital, 'meses', p_meses, 'frecuencia', p_frecuencia, 'tasa', p_tasa,
      'total', p_total, 'numero_cuotas', p_numero_cuotas, 'valor_cuota', p_valor_cuota,
      'ultima_cuota', p_ultima_cuota, 'desembolso', p_desembolso
    ),
    (select auth.uid())
  );

  return v_prestamo;
end;
$$;

comment on function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb
) is 'Crea un préstamo (ciclo 1) con sus cuotas y el evento de creación, en una transacción (R-02, R-03).';

create function public.crear_cliente_con_prestamo(
  p_cedula text,
  p_nombre text,
  p_telefono text,
  p_direccion text,
  p_barrio text,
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
  p_cuotas jsonb
)
returns table (cliente_id uuid, prestamo_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cliente uuid;
begin
  insert into public.clientes (cedula, nombre, telefono, direccion, barrio)
  values (p_cedula, p_nombre, p_telefono, p_direccion, p_barrio)
  returning id into v_cliente;

  return query select v_cliente, public.crear_prestamo(
    v_cliente, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, p_cuotas
  );
end;
$$;

comment on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb
) is 'Alta de un cliente con su primer préstamo, en una transacción (R-01, R-02).';

-- Solo un usuario con sesión puede llamarlas; RLS decide si es administrador.
revoke execute on function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb
) from public, anon;
revoke execute on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb
) from public, anon;
grant execute on function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb
) to authenticated;
grant execute on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb
) to authenticated;
