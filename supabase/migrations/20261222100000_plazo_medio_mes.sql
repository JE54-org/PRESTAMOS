-- T-29 · Plazo en medios meses (R-02, R-03, R-06, R-16; decisión del responsable del 2026-12-22).
--
-- El plazo de un préstamo (y de una solicitud de crédito) se elige en medios meses: 1, 1,5, 2 … 12.
-- El interés es proporcional: total = capital × (1 + tasa × meses); 1.000.000 al 10 % por 1,5 meses
-- = 150.000 de interés, total 1.150.000. Cuotas = meses × 4 (semanal) o × 2 (quincenal): 1,5 meses
-- = 6 semanales o 3 quincenales. Con cuota mensual no hay medios meses (sigue en meses enteros). El
-- redondeo es el de siempre (cuota hacia arriba a la centena, la última ajusta, pesos enteros).
--
-- Diseño: `meses` pasa de integer a numeric (sin precisión fija) con restricciones de múltiplo de
-- 0,5 y entero si la frecuencia es mensual. Se eligió numeric y no "medios meses como entero" porque
-- así el valor guardado sigue siendo el plazo que se lee (1,5), las fórmulas que ya existen
-- (interés, cuotas por frecuencia, interés del dueño) quedan iguales y exactas, y la app solo cambia
-- en lo que valida y muestra. numeric sin precisión y no numeric(3,1): numeric(3,1) redondearía en
-- silencio 1,49 a 1,5; así se rechaza. Los préstamos que ya existen no cambian de valor: sus meses
-- enteros se convierten igual y las restricciones del cálculo se vuelven a comprobar.
--
-- El límite de exactitud (capital × tasa × meses entero seguro de JavaScript) se cuenta ahora en
-- medios meses (× 2), como el motor (src/lib/prestamo.ts): con 1,5 meses el producto sigue entero.
--
-- La aplicación usa las mismas reglas (src/lib/prestamo.ts: esPlazoValido, plazoSirve,
-- interesSimple) y los mismos mensajes donde se pueden ver.
-- Vuelta atrás: supabase/rollback/20261222100000_plazo_medio_mes.sql (falla con un mensaje claro si
-- ya hay préstamos o solicitudes de medio mes; no los trunca).

-- 1. La vista de la caja y la columna generada del dueño dependen de `meses`: PostgreSQL no deja
--    cambiarle el tipo mientras existan. Se quitan y se vuelven a crear iguales (paso 3).
drop view public.ciclos_caja;
alter table public.prestamos drop column interes_dueno;

-- 2. meses pasa a numeric (exacto, sin redondeo silencioso: 1,25 o 1,49 se rechazan, no se vuelven
--    1,5). Los préstamos y solicitudes que ya existen tienen meses enteros y no cambian de valor.
alter table public.prestamos
  drop constraint prestamos_meses_check,
  drop constraint prestamos_calculo_seguro,
  alter column meses type numeric using meses::numeric;
alter table public.prestamos
  add constraint prestamos_meses_validos check (
    meses between 1 and 12 and meses * 2 = trunc(meses * 2)
  ),
  add constraint prestamos_meses_mensual_enteros check (
    frecuencia <> 'mensual' or meses = trunc(meses)
  ),
  -- El motor cuenta capital × tasa × medios meses en enteros seguros de JavaScript (2^53 − 1).
  add constraint prestamos_calculo_seguro check (
    capital::numeric * tasa * (meses * 2) <= 9007199254740991
  );
-- prestamos_interes_del_motor (round(capital × tasa × meses / 10000)) y
-- prestamos_cuotas_por_frecuencia (numero_cuotas = meses × 4/2/1) siguen iguales: con numeric dan
-- el interés proporcional y 6 o 3 cuotas para 1,5 meses.

alter table public.solicitudes_credito
  drop constraint solicitudes_credito_meses_check,
  drop constraint solicitudes_calculo_seguro,
  alter column meses type numeric using meses::numeric;
alter table public.solicitudes_credito
  add constraint solicitudes_meses_validos check (
    meses between 1 and 12 and meses * 2 = trunc(meses * 2)
  ),
  add constraint solicitudes_meses_mensual_enteros check (
    frecuencia <> 'mensual' or meses = trunc(meses)
  ),
  add constraint solicitudes_calculo_seguro check (
    capital::numeric * tasa * (meses * 2) <= 9007199254740991
  );

comment on column public.prestamos.meses is
  'Plazo en meses: de 1 a 12 en medios meses (1,5 = mes y medio); entero si la frecuencia es mensual (T-29).';
comment on column public.solicitudes_credito.meses is
  'Plazo pedido: de 1 a 12 meses en medios meses; entero si la frecuencia es mensual (T-29).';

-- 3. Se vuelven a crear la columna del dueño (misma fórmula; con 1,5 meses da 1,5 veces su interés
--    de un mes) y la vista (copia de 20261215140000_interes_trabajador_arrastrado.sql).

alter table public.prestamos
  add column interes_dueno bigint generated always as (
    round(capital::numeric * coalesce(tasa_dueno, tasa) * meses / 10000)::bigint
  ) stored;
comment on column public.prestamos.interes_dueno is
  'Parte del interés que es del dueño; el resto (interes − interes_dueno) es del trabajador.';

create view public.ciclos_caja with (security_invoker = true) as
with inicio as (
  select min(m.fecha) as fecha from public.movimientos_caja m where m.tipo = 'ingreso'
),
ciclos as (
  select
    q.prestamo_id,
    p.estado,
    q.ciclo,
    sum(q.valor)::bigint as total,
    coalesce((
      select sum(a.valor) from public.abonos a
      where a.prestamo_id = q.prestamo_id and a.ciclo = q.ciclo
    ), 0)::bigint as abonado,
    coalesce((
      select sum(a.valor) from public.abonos a, inicio i
      where a.prestamo_id = q.prestamo_id and a.ciclo = q.ciclo and a.fecha >= i.fecha
    ), 0)::bigint as abonado_en_caja,
    case
      when q.ciclo = 1 then coalesce(
        (select (e.datos ->> 'capital')::bigint from public.eventos e
         where e.prestamo_id = q.prestamo_id and e.tipo = 'creacion'
         order by e.id limit 1),
        case when p.ciclo = 1 then p.capital end
      )
      else (
        select (e.datos ->> 'entregado')::bigint from public.eventos e
        where e.prestamo_id = q.prestamo_id and e.tipo = 'renovacion'
          and (e.datos ->> 'ciclo')::integer = q.ciclo
        order by e.id desc limit 1
      )
    end as entregado,
    case
      when q.ciclo = p.ciclo then p.desembolso
      when q.ciclo = 1 then (
        select coalesce((e.datos ->> 'desembolso')::date, (e.creado_en at time zone 'America/Bogota')::date)
        from public.eventos e
        where e.prestamo_id = q.prestamo_id and e.tipo = 'creacion'
        order by e.id limit 1
      )
      else (
        select coalesce((e.datos ->> 'desembolso')::date, (e.creado_en at time zone 'America/Bogota')::date)
        from public.eventos e
        where e.prestamo_id = q.prestamo_id and e.tipo = 'renovacion'
          and (e.datos ->> 'ciclo')::integer = q.ciclo
        order by e.id desc limit 1
      )
    end as desembolso,
    p.trabajador_id,
    case
      when q.ciclo = p.ciclo then p.interes - p.interes_dueno + p.interes_trabajador_arrastrado
      else coalesce((
        select (e.datos ->> 'interes_trabajador')::bigint from public.eventos e
        where e.prestamo_id = q.prestamo_id
          and ((q.ciclo = 1 and e.tipo = 'creacion')
            or (e.tipo = 'renovacion' and (e.datos ->> 'ciclo')::integer = q.ciclo))
        order by e.id desc limit 1
      ), 0)
    end as interes_trabajador
  from public.cuotas q
  join public.prestamos p on p.id = q.prestamo_id
  group by q.prestamo_id, p.estado, p.ciclo, p.capital, p.desembolso, p.trabajador_id, p.interes,
    p.interes_dueno, p.interes_trabajador_arrastrado, q.ciclo
)
select
  c.prestamo_id,
  c.estado,
  c.ciclo,
  c.total,
  c.abonado,
  c.entregado,
  c.desembolso,
  coalesce(c.desembolso >= i.fecha, false) as en_caja,
  c.abonado_en_caja,
  c.trabajador_id,
  c.interes_trabajador::bigint as interes_trabajador
from ciclos c cross join inicio i;

comment on view public.ciclos_caja is 'Por préstamo y ciclo: total, abonado, dinero entregado, desde cuándo y qué parte pasó por la caja, trabajador e interés del trabajador, con lo arrastrado al renovar (R-14, R-15, T-24). Respeta RLS (security_invoker).';
revoke all on public.ciclos_caja from anon;
grant select on public.ciclos_caja to authenticated;

-- 4. Funciones: p_meses pasa a numeric. PostgreSQL no cambia el tipo de un argumento con `create or
--    replace`, así que se borran y se crean con el mismo cuerpo (copias de las versiones vigentes:
--    crear_prestamo de 20261221120000_limite_desembolso.sql, crear_cliente_con_prestamo de
--    20261210200000_clientes_dueno.sql, crear_prestamo_de_cliente de
--    20261216120000_cambiar_dueno_cliente.sql, aprobar_solicitud de
--    20261210220000_modulo_trabajador.sql y renovar_prestamo de
--    20261215140000_interes_trabajador_arrastrado.sql). Cambios: crear_prestamo y renovar_prestamo
--    revisan el plazo con un mensaje claro; renovar_prestamo cuenta las cuotas y el límite de la
--    tasa en medios meses; anular_renovacion lee el plazo anterior como numeric. Comentarios y
--    permisos se vuelven a dar (los mismos de antes).

drop function public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, uuid, integer
);

drop function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
);

drop function public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
);

drop function public.aprobar_solicitud(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
);

drop function public.renovar_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, integer, bigint, bigint
);


create function public.crear_prestamo(
  p_cliente_id uuid,
  p_capital bigint,
  p_meses numeric,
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

  -- T-29: plazo en medios meses (1 a 12); con cuota mensual, meses enteros. Las restricciones de
  -- public.prestamos lo repiten; aquí va primero para dar un mensaje claro.
  if p_meses is null or p_meses not between 1 and 12 or p_meses * 2 <> trunc(p_meses * 2) then
    raise exception 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).'
      using errcode = '23514';
  end if;
  if p_frecuencia = 'mensual' and p_meses <> trunc(p_meses) then
    raise exception 'Con cuota mensual el plazo va en meses enteros.' using errcode = '23514';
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


comment on function public.crear_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, uuid, integer
) is
  'Crea un préstamo (ciclo 1) con sus cuotas y el evento de creación, en una transacción; con trabajador y tasa del dueño si es de un trabajador (R-02, R-03, R-15).';

revoke all on function public.crear_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, uuid, integer
) from public, anon;
grant execute on function public.crear_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, uuid, integer
) to authenticated;


create function public.crear_cliente_con_prestamo(
  p_cedula text,
  p_nombre text,
  p_telefono text,
  p_direccion text,
  p_barrio text,
  p_capital bigint,
  p_meses numeric,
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
returns table (cliente_id uuid, prestamo_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cliente uuid;
begin
  insert into public.clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id)
  values (p_cedula, p_nombre, p_telefono, p_direccion, p_barrio, p_trabajador_id)
  returning id into v_cliente;

  return query select v_cliente, public.crear_prestamo(
    v_cliente, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, p_cuotas,
    p_trabajador_id, p_tasa_dueno
  );
end;
$$;


comment on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
) is
  'Alta de un cliente con su primer préstamo, en una transacción; el cliente queda del dueño del préstamo (R-01, R-02, R-15).';

revoke all on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
) from public, anon;
grant execute on function public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
) to authenticated;


create function public.crear_prestamo_de_cliente(
  p_cliente_id uuid,
  p_dueno_visto uuid,
  p_capital bigint,
  p_meses numeric,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_interes bigint,
  p_total bigint,
  p_numero_cuotas integer,
  p_valor_cuota bigint,
  p_ultima_cuota bigint,
  p_desembolso date,
  p_cuotas jsonb,
  p_tasa_dueno integer default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_dueno uuid;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador crea préstamos' using errcode = '42501';
  end if;

  -- FOR SHARE: un cambio de dueño simultáneo espera a que el préstamo quede guardado (o al revés).
  select c.trabajador_id into v_dueno from public.clientes c where c.id = p_cliente_id for share;
  if not found then
    raise exception 'El cliente no existe.' using errcode = 'PR001';
  end if;
  if v_dueno is distinct from p_dueno_visto then
    raise exception 'El dueño de este cliente cambió mientras revisabas el préstamo. Vuelve a la ficha y revísalo otra vez.'
      using errcode = 'PR001';
  end if;

  -- El préstamo es del dueño del cliente (T-18). crear_prestamo revisa las cuotas, la fecha, que el
  -- trabajador esté activo (23503) y RLS.
  return public.crear_prestamo(
    p_cliente_id, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, p_cuotas,
    v_dueno, p_tasa_dueno
  );
end;
$$;


comment on function public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
) is
  'Préstamo nuevo para un cliente que ya existe, a nombre de su dueño; falla si el dueño no es el que vio la pantalla (R-02, R-15, T-25).';

revoke all on function public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
) from public, anon;
grant execute on function public.crear_prestamo_de_cliente(
  uuid, uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint,
  bigint, date, jsonb, integer
) to authenticated;


create function public.aprobar_solicitud(
  p_solicitud_id uuid,
  p_capital bigint,
  p_meses numeric,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_interes bigint,
  p_total bigint,
  p_numero_cuotas integer,
  p_valor_cuota bigint,
  p_ultima_cuota bigint,
  p_desembolso date,
  p_cuotas jsonb,
  p_tasa_dueno integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_solicitud public.solicitudes_credito;
  v_cliente uuid;
  v_prestamo uuid;
begin
  -- FOR UPDATE: dos aprobaciones a la vez no crean dos préstamos. RLS solo deja al administrador.
  select * into v_solicitud
  from public.solicitudes_credito s
  where s.id = p_solicitud_id
  for update;
  if not found then
    raise exception 'La solicitud no existe' using errcode = 'P0002';
  end if;
  if v_solicitud.estado <> 'pendiente' then
    raise exception 'La solicitud ya fue resuelta' using errcode = '55000';
  end if;
  if p_tasa_dueno is null then
    raise exception 'Falta la tasa del dueño' using errcode = '23502';
  end if;
  if p_desembolso < (v_solicitud.creado_en at time zone 'America/Bogota')::date then
    raise exception 'El desembolso no puede ser antes de la solicitud' using errcode = '23514';
  end if;

  v_cliente := v_solicitud.cliente_id;
  if v_cliente is null then
    insert into public.clientes (cedula, nombre, telefono, direccion, barrio, trabajador_id)
    values (v_solicitud.cedula, v_solicitud.nombre, v_solicitud.telefono,
            v_solicitud.direccion, v_solicitud.barrio, v_solicitud.trabajador_id)
    returning id into v_cliente;
  end if;

  v_prestamo := public.crear_prestamo(
    v_cliente, p_capital, p_meses, p_frecuencia, p_tasa, p_interes, p_total,
    p_numero_cuotas, p_valor_cuota, p_ultima_cuota, p_desembolso, p_cuotas,
    v_solicitud.trabajador_id, p_tasa_dueno
  );

  -- El historial del préstamo dice de qué solicitud salió.
  update public.eventos e
  set datos = e.datos || jsonb_build_object('solicitud_id', p_solicitud_id)
  where e.prestamo_id = v_prestamo and e.tipo = 'creacion';

  update public.solicitudes_credito s
  set estado = 'aprobada',
      prestamo_id = v_prestamo,
      resuelto_por = (select auth.uid()),
      resuelto_en = now()
  where s.id = p_solicitud_id;

  return v_prestamo;
end;
$$;


comment on function public.aprobar_solicitud(
  uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
) is
  'Aprueba una solicitud pendiente: crea el cliente si es nuevo y el préstamo del trabajador desde la fecha de la transferencia, en una transacción (R-16).';

revoke all on function public.aprobar_solicitud(
  uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
) from public, anon;
grant execute on function public.aprobar_solicitud(
  uuid, bigint, numeric, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb, integer
) to authenticated;


create function public.renovar_prestamo(
  p_prestamo_id uuid,
  p_entregado bigint,
  p_meses numeric,
  p_frecuencia public.frecuencia_pago,
  p_tasa integer,
  p_tasa_dueno integer,
  p_saldo_visto bigint,
  p_total_visto bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_total_viejo bigint;
  v_abonado bigint;
  v_saldo bigint;
  v_interes_trabajador_viejo bigint;
  v_arrastrado bigint := 0;
  v_capital bigint;
  v_interes bigint;
  v_total bigint;
  v_cuotas integer;
  v_valor_cuota bigint;
  v_ultima bigint;
  v_ciclo integer;
  v_interes_dueno bigint;
begin
  -- security definer se salta RLS: el rol se revisa aquí.
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador renueva préstamos' using errcode = '42501';
  end if;

  select * into v_prestamo from public.prestamos where id = p_prestamo_id for update;
  if not found then
    raise exception 'El préstamo no existe' using errcode = 'PR001';
  end if;
  if v_prestamo.estado <> 'activo' then
    raise exception 'Solo se renuevan préstamos activos (este está %).', v_prestamo.estado
      using errcode = 'PR001';
  end if;

  -- Total y abonado del ciclo vigente (como la vista ciclos_caja).
  select coalesce(sum(q.valor), 0) into v_total_viejo
  from public.cuotas q
  where q.prestamo_id = p_prestamo_id and q.ciclo = v_prestamo.ciclo;
  select coalesce(sum(a.valor), 0) into v_abonado
  from public.abonos a
  where a.prestamo_id = p_prestamo_id and a.ciclo = v_prestamo.ciclo;
  v_saldo := v_total_viejo - v_abonado;

  if v_saldo <= 0 then
    raise exception 'Este préstamo ya está pagado: hazle un préstamo nuevo.' using errcode = 'PR001';
  end if;
  if p_saldo_visto is distinct from v_saldo then
    raise exception 'El saldo cambió mientras renovabas (ahora es %). Revisa y vuelve a intentar.',
      v_saldo using errcode = 'PR001';
  end if;
  if p_entregado is null or p_entregado <= 0 then
    raise exception 'Para renovar hay que entregarle dinero nuevo.' using errcode = 'PR001';
  end if;
  -- T-29: plazo en medios meses; con cuota mensual, meses enteros (como src/lib/prestamo.ts).
  if p_meses is null or p_meses not between 1 and 12 or p_meses * 2 <> trunc(p_meses * 2) then
    raise exception 'El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).'
      using errcode = 'PR001';
  end if;
  if p_frecuencia is null then
    raise exception 'Elige la frecuencia de pago.' using errcode = 'PR001';
  end if;
  if p_frecuencia = 'mensual' and p_meses <> trunc(p_meses) then
    raise exception 'Con cuota mensual el plazo va en meses enteros: elige otro plazo o pago semanal o quincenal.'
      using errcode = 'PR001';
  end if;
  if p_tasa is null or p_tasa < 0 then
    raise exception 'Escribe el interés mensual.' using errcode = 'PR001';
  end if;

  v_capital := v_saldo + p_entregado;
  if v_capital > 10000000 then
    raise exception 'Con lo entregado, el préstamo queda en % y el máximo es 10.000.000.', v_capital
      using errcode = 'PR001';
  end if;
  -- En medios meses, como el motor y la restricción prestamos_calculo_seguro (T-29).
  if v_capital::numeric * p_tasa * (p_meses * 2) > 9007199254740991 then
    raise exception 'La tasa es demasiado alta para calcular el préstamo.' using errcode = 'PR001';
  end if;

  if v_prestamo.trabajador_id is null then
    if p_tasa_dueno is not null then
      raise exception 'Este préstamo es tuyo: no lleva interés de trabajador.' using errcode = 'PR001';
    end if;
  else
    if p_tasa_dueno is null or p_tasa_dueno < 0 or p_tasa_dueno > p_tasa then
      raise exception 'Tu interés no puede ser mayor que el que paga el cliente.' using errcode = 'PR001';
    end if;
    if not exists (
      select 1 from public.trabajadores t where t.id = v_prestamo.trabajador_id and t.activo
    ) then
      raise exception 'El trabajador de este préstamo no está activo: no se le renuevan préstamos.'
        using errcode = 'PR001';
    end if;

    -- T-24: el interés del trabajador que el cliente no ha pagado pasa al ciclo nuevo. Su parte de
    -- lo abonado sale con el reparto de src/lib/reparto.ts (la del dueño, hacia abajo).
    v_interes_trabajador_viejo :=
      v_prestamo.interes - v_prestamo.interes_dueno + v_prestamo.interes_trabajador_arrastrado;
    if v_interes_trabajador_viejo > 0 and v_abonado < v_total_viejo then
      v_arrastrado := v_interes_trabajador_viejo - (
        v_abonado
        - floor(v_abonado::numeric * (v_total_viejo - v_interes_trabajador_viejo) / v_total_viejo)::bigint
      );
    end if;
  end if;

  -- Mismas reglas del motor (calcularPrestamo) y de las restricciones de public.prestamos.
  v_interes := round(v_capital::numeric * p_tasa * p_meses / 10000);
  v_total := v_capital + v_interes;
  -- Entero: 1,5 meses = 6 semanales o 3 quincenales; la mensual ya se validó entera arriba.
  v_cuotas := (p_meses * case p_frecuencia when 'semanal' then 4 when 'quincenal' then 2 else 1 end)::integer;
  v_valor_cuota := ceil(v_total::numeric / v_cuotas / 100) * 100;
  v_ultima := v_total - v_valor_cuota * (v_cuotas - 1);
  if v_ultima <= 0 then
    raise exception 'El monto es demasiado pequeño para tantas cuotas: usa menos cuotas.'
      using errcode = 'PR001';
  end if;
  if p_total_visto is distinct from v_total then
    raise exception 'El cálculo no coincide con el de la pantalla. Recarga y vuelve a intentar.'
      using errcode = 'PR001';
  end if;

  v_ciclo := v_prestamo.ciclo + 1;
  update public.prestamos set
    ciclo = v_ciclo, capital = v_capital, meses = p_meses, frecuencia = p_frecuencia,
    tasa = p_tasa, interes = v_interes, total = v_total, numero_cuotas = v_cuotas,
    valor_cuota = v_valor_cuota, ultima_cuota = v_ultima, desembolso = v_hoy,
    tasa_dueno = p_tasa_dueno, interes_trabajador_arrastrado = v_arrastrado
  where id = p_prestamo_id
  returning interes_dueno into v_interes_dueno;

  insert into public.cuotas (prestamo_id, ciclo, numero, vence, valor)
  select p_prestamo_id, v_ciclo, n,
    case p_frecuencia
      when 'semanal' then v_hoy + 7 * n
      when 'quincenal' then v_hoy + 15 * n
      else (v_hoy + make_interval(months => n))::date
    end,
    case when n = v_cuotas then v_ultima else v_valor_cuota end
  from generate_series(1, v_cuotas) as n;

  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    p_prestamo_id,
    'renovacion',
    jsonb_build_object(
      'ciclo', v_ciclo, 'saldo_anterior', v_saldo, 'entregado', p_entregado,
      'capital_nuevo', v_capital, 'desembolso', v_hoy,
      'meses', p_meses, 'frecuencia', p_frecuencia, 'tasa', p_tasa, 'total', v_total,
      'numero_cuotas', v_cuotas, 'valor_cuota', v_valor_cuota, 'ultima_cuota', v_ultima,
      'trabajador_id', v_prestamo.trabajador_id, 'tasa_dueno', p_tasa_dueno,
      'interes_trabajador', v_interes - v_interes_dueno + v_arrastrado,
      'interes_trabajador_arrastrado', v_arrastrado,
      'anterior', jsonb_build_object(
        'ciclo', v_prestamo.ciclo, 'capital', v_prestamo.capital, 'meses', v_prestamo.meses,
        'frecuencia', v_prestamo.frecuencia, 'tasa', v_prestamo.tasa,
        'interes', v_prestamo.interes, 'total', v_prestamo.total,
        'numero_cuotas', v_prestamo.numero_cuotas, 'valor_cuota', v_prestamo.valor_cuota,
        'ultima_cuota', v_prestamo.ultima_cuota, 'desembolso', v_prestamo.desembolso,
        'tasa_dueno', v_prestamo.tasa_dueno,
        'interes_trabajador_arrastrado', v_prestamo.interes_trabajador_arrastrado
      )
    ),
    (select auth.uid())
  );

  return jsonb_build_object('ciclo', v_ciclo, 'capital', v_capital, 'total', v_total);
end;
$$;


comment on function public.renovar_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint
) is
  'Renueva un préstamo activo con dinero nuevo: capital = saldo + entregado, ciclo nuevo de hoy; el interés pendiente del trabajador pasa al ciclo nuevo (R-06, T-04, T-24).';

revoke all on function public.renovar_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint
) from public, anon;
grant execute on function public.renovar_prestamo(
  uuid, bigint, numeric, public.frecuencia_pago, integer, integer, bigint, bigint
) to authenticated;


create or replace function public.anular_renovacion(p_prestamo_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_evento public.eventos%rowtype;
  v_anterior jsonb;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador deshace renovaciones' using errcode = '42501';
  end if;
  if length(v_motivo) < 3 or length(v_motivo) > 200 then
    raise exception 'Escribe por qué la deshaces (de 3 a 200 letras).' using errcode = 'PR001';
  end if;

  select * into v_prestamo from public.prestamos where id = p_prestamo_id for update;
  if not found then
    raise exception 'El préstamo no existe' using errcode = 'PR001';
  end if;
  if v_prestamo.estado <> 'activo' then
    raise exception 'Solo se deshace la renovación de un préstamo activo (este está %).',
      v_prestamo.estado using errcode = 'PR001';
  end if;
  if v_prestamo.ciclo = 1 then
    raise exception 'Este préstamo no tiene renovaciones.' using errcode = 'PR001';
  end if;
  if exists (
    select 1 from public.abonos a
    where a.prestamo_id = p_prestamo_id and a.ciclo = v_prestamo.ciclo
  ) then
    raise exception 'La renovación ya tiene abonos: anúlalos primero si fueron un error.'
      using errcode = 'PR001';
  end if;

  -- La renovación vigente es el último evento 'renovacion' de este ciclo (como en ciclos_caja).
  select * into v_evento from public.eventos e
  where e.prestamo_id = p_prestamo_id and e.tipo = 'renovacion'
    and (e.datos ->> 'ciclo')::integer = v_prestamo.ciclo
  order by e.id desc limit 1;
  v_anterior := v_evento.datos -> 'anterior';
  if v_anterior is null or (v_anterior ->> 'ciclo')::integer <> v_prestamo.ciclo - 1 then
    raise exception 'Esta renovación se cargó sin los datos para deshacerla.' using errcode = 'PR001';
  end if;

  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    p_prestamo_id,
    'anulacion',
    jsonb_build_object('objeto', 'renovacion', 'evento_id', v_evento.id,
      'ciclo', v_prestamo.ciclo, 'renovacion', v_evento.datos,
      'registrado_por', v_evento.registrado_por, 'creado_en', v_evento.creado_en,
      'motivo', v_motivo),
    (select auth.uid())
  );

  delete from public.cuotas where prestamo_id = p_prestamo_id and ciclo = v_prestamo.ciclo;

  perform set_config('prestamos.deshacer_renovacion', 'si', true);
  update public.prestamos set
    ciclo = v_prestamo.ciclo - 1,
    capital = (v_anterior ->> 'capital')::bigint,
    -- numeric desde T-29: el ciclo anterior pudo ser de medio mes (1,5).
    meses = (v_anterior ->> 'meses')::numeric,
    frecuencia = (v_anterior ->> 'frecuencia')::public.frecuencia_pago,
    tasa = (v_anterior ->> 'tasa')::integer,
    interes = (v_anterior ->> 'interes')::bigint,
    total = (v_anterior ->> 'total')::bigint,
    numero_cuotas = (v_anterior ->> 'numero_cuotas')::integer,
    valor_cuota = (v_anterior ->> 'valor_cuota')::bigint,
    ultima_cuota = (v_anterior ->> 'ultima_cuota')::bigint,
    desembolso = (v_anterior ->> 'desembolso')::date,
    tasa_dueno = (v_anterior ->> 'tasa_dueno')::integer,
    -- Las renovaciones de antes de T-24 no lo guardaron: su ciclo anterior no tenía arrastre.
    interes_trabajador_arrastrado =
      coalesce((v_anterior ->> 'interes_trabajador_arrastrado')::bigint, 0)
  where id = p_prestamo_id;
  perform set_config('prestamos.deshacer_renovacion', '', true);

  return jsonb_build_object('ciclo', v_prestamo.ciclo - 1);
end;
$$;


comment on function public.anular_renovacion(uuid, text) is
  'Deshace la renovación del ciclo vigente si no tiene abonos: copia y motivo en eventos (T-04, T-24).';

