-- T-06 · Ingreso del cliente con cédula + PIN y consulta de su cuenta (R-07, R-08).
-- Solo el servidor de la aplicación (clave secreta, rol service_role) ejecuta estas funciones:
-- ni el navegador ni un usuario con sesión pueden llamarlas por la API.
-- Vuelta atrás: supabase/rollback/20261206140000_ingreso_cliente.sql

-- Intentos: 5 fallos seguidos bloquean la cédula 15 minutos. Mientras está bloqueada no se
-- revisa el PIN (ni siquiera el correcto entra). Una cédula que no existe responde igual que un
-- PIN errado, y gasta el mismo tiempo de bcrypt, para no revelar quién es cliente.
create function public.ingresar_cliente(p_cedula text, p_pin text)
returns table (resultado text, cliente_id uuid, bloqueado_hasta timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cliente uuid;
  v_cred public.credenciales_clientes%rowtype;
begin
  select c.id into v_cliente from public.clientes c where c.cedula = p_cedula;

  if v_cliente is null then
    perform extensions.crypt(coalesce(p_pin, ''), extensions.gen_salt('bf'));
    return query select 'invalido'::text, null::uuid, null::timestamptz;
    return;
  end if;

  -- Bloquea la fila: dos intentos al mismo tiempo cuentan los dos.
  select * into v_cred from public.credenciales_clientes cc
  where cc.cliente_id = v_cliente
  for update;

  if v_cred.bloqueado_hasta is not null and v_cred.bloqueado_hasta > now() then
    return query select 'bloqueado'::text, null::uuid, v_cred.bloqueado_hasta;
    return;
  end if;

  if coalesce(p_pin, '') ~ '^[0-9]{4}$'
     and extensions.crypt(p_pin, v_cred.pin_hash) = v_cred.pin_hash then
    update public.credenciales_clientes
    set intentos_fallidos = 0, bloqueado_hasta = null
    where credenciales_clientes.cliente_id = v_cliente;
    return query select 'ok'::text, v_cliente, null::timestamptz;
    return;
  end if;

  if v_cred.intentos_fallidos + 1 >= 5 then
    update public.credenciales_clientes
    set intentos_fallidos = 0, bloqueado_hasta = now() + interval '15 minutes'
    where credenciales_clientes.cliente_id = v_cliente
    returning credenciales_clientes.bloqueado_hasta into v_cred.bloqueado_hasta;
    return query select 'bloqueado'::text, null::uuid, v_cred.bloqueado_hasta;
    return;
  end if;

  update public.credenciales_clientes
  set intentos_fallidos = v_cred.intentos_fallidos + 1, bloqueado_hasta = null
  where credenciales_clientes.cliente_id = v_cliente;
  return query select 'invalido'::text, null::uuid, null::timestamptz;
end;
$$;

comment on function public.ingresar_cliente(text, text) is
  'R-08: valida cédula + PIN con límite de intentos (5 fallos → 15 min). Solo service_role.';

-- Cuenta de un cliente: sus datos de contacto básicos y sus préstamos no anulados, con el ciclo
-- vigente (cuotas y lo abonado). El servidor solo la llama con el cliente de la sesión firmada.
create function public.cuenta_cliente(p_cliente_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'nombre', c.nombre,
    'prestamos', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id,
          'ciclo', p.ciclo,
          'capital', p.capital,
          'meses', p.meses,
          'frecuencia', p.frecuencia,
          'tasa', p.tasa,
          'total', p.total,
          'numero_cuotas', p.numero_cuotas,
          'valor_cuota', p.valor_cuota,
          'ultima_cuota', p.ultima_cuota,
          'desembolso', p.desembolso,
          'estado', p.estado,
          'abonado', (select coalesce(sum(a.valor), 0) from public.abonos a
                      where a.prestamo_id = p.id and a.ciclo = p.ciclo),
          'cuotas', (select coalesce(jsonb_agg(jsonb_build_object(
                         'numero', q.numero, 'vence', q.vence, 'valor', q.valor)
                       order by q.numero), '[]'::jsonb)
                     from public.cuotas q
                     where q.prestamo_id = p.id and q.ciclo = p.ciclo),
          'abonos', (select coalesce(jsonb_agg(jsonb_build_object(
                         'valor', a.valor, 'fecha', a.fecha)
                       order by a.fecha, a.creado_en), '[]'::jsonb)
                     from public.abonos a
                     where a.prestamo_id = p.id and a.ciclo = p.ciclo)
        ) order by p.desembolso, p.id)
      from public.prestamos p
      where p.cliente_id = c.id and p.estado <> 'anulado'
    ), '[]'::jsonb)
  )
  from public.clientes c
  where c.id = p_cliente_id;
$$;

comment on function public.cuenta_cliente(uuid) is
  'R-07: estado de cuenta de un cliente (solo lectura). Solo service_role.';

revoke execute on function public.ingresar_cliente(text, text) from public, anon, authenticated;
revoke execute on function public.cuenta_cliente(uuid) from public, anon, authenticated;
grant execute on function public.ingresar_cliente(text, text) to service_role;
grant execute on function public.cuenta_cliente(uuid) to service_role;
