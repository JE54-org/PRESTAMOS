-- T-07c · Registrar y anular abonos (R-04; decisiones del 2026-12-11).
-- Los abonos solo se escriben por estas dos funciones: la app ya no inserta, cambia ni borra filas
-- de public.abonos directamente. Así el tope del saldo y el historial se cumplen siempre.
--
-- registrar_abono: bloquea el préstamo (dos abonos al mismo tiempo no pasan del saldo), exige que
-- esté activo, valor entre 1 y el saldo del ciclo vigente, fecha entre el desembolso y hoy (hora de
-- Colombia). Guarda el abono y su evento; si el saldo llega a cero, el préstamo queda "pagado".
--
-- anular_abono: solo un abono del ciclo vigente, con motivo. Guarda una copia del abono y el
-- motivo en eventos (tipo 'anulacion', objeto 'abono') y borra la fila, para que la caja, el
-- panel, los cierres y el portal se corrijan solos. Un préstamo "pagado" vuelve a "activo".
--
-- Los mensajes con código PR001 son para mostrarle al usuario tal cual.
-- Vuelta atrás: supabase/rollback/20261211120000_abonos.sql

revoke insert, update, delete on public.abonos from authenticated;

create function public.registrar_abono(p_prestamo_id uuid, p_valor bigint, p_fecha date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prestamo public.prestamos%rowtype;
  v_hoy date := (now() at time zone 'America/Bogota')::date;
  v_total bigint;
  v_abonado bigint;
  v_saldo bigint;
  v_abono uuid;
begin
  -- security definer se salta RLS: el rol se revisa aquí.
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador registra abonos' using errcode = '42501';
  end if;

  select * into v_prestamo from public.prestamos where id = p_prestamo_id for update;
  if not found then
    raise exception 'El préstamo no existe' using errcode = 'PR001';
  end if;
  if v_prestamo.estado <> 'activo' then
    raise exception 'Este préstamo ya no está activo (%).', v_prestamo.estado using errcode = 'PR001';
  end if;
  if p_valor is null or p_valor <= 0 then
    raise exception 'El abono debe ser mayor que cero.' using errcode = 'PR001';
  end if;
  if p_fecha is null or p_fecha > v_hoy then
    raise exception 'La fecha del abono no puede ser después de hoy.' using errcode = 'PR001';
  end if;
  if p_fecha < v_prestamo.desembolso then
    raise exception 'La fecha del abono no puede ser antes del desembolso (%).', v_prestamo.desembolso
      using errcode = 'PR001';
  end if;

  select coalesce(sum(valor), 0) into v_total
  from public.cuotas where prestamo_id = p_prestamo_id and ciclo = v_prestamo.ciclo;
  select coalesce(sum(valor), 0) into v_abonado
  from public.abonos where prestamo_id = p_prestamo_id and ciclo = v_prestamo.ciclo;
  v_saldo := v_total - v_abonado;

  if v_saldo <= 0 then
    raise exception 'Este préstamo ya está pagado.' using errcode = 'PR001';
  end if;
  if p_valor > v_saldo then
    raise exception 'El abono pasa del saldo del préstamo (%).', v_saldo using errcode = 'PR001';
  end if;

  insert into public.abonos (prestamo_id, ciclo, valor, fecha, registrado_por)
  values (p_prestamo_id, v_prestamo.ciclo, p_valor, p_fecha, (select auth.uid()))
  returning id into v_abono;

  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    p_prestamo_id,
    'abono',
    jsonb_build_object('abono_id', v_abono, 'ciclo', v_prestamo.ciclo, 'valor', p_valor,
      'fecha', p_fecha, 'saldo_anterior', v_saldo),
    (select auth.uid())
  );

  v_saldo := v_saldo - p_valor;
  if v_saldo = 0 then
    update public.prestamos set estado = 'pagado' where id = p_prestamo_id;
  end if;

  return jsonb_build_object('abono_id', v_abono, 'saldo', v_saldo, 'pagado', v_saldo = 0);
end;
$$;

comment on function public.registrar_abono(uuid, bigint, date) is
  'Guarda un abono del ciclo vigente sin pasar del saldo, con su evento (R-04, T-07c).';

create function public.anular_abono(p_abono_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_abono public.abonos%rowtype;
  v_prestamo public.prestamos%rowtype;
  v_motivo text := trim(coalesce(p_motivo, ''));
  v_total bigint;
  v_abonado bigint;
begin
  if not (select public.es_admin()) then
    raise exception 'Solo el administrador anula abonos' using errcode = '42501';
  end if;
  if length(v_motivo) < 3 or length(v_motivo) > 200 then
    raise exception 'Escribe el motivo de la anulación (de 3 a 200 letras).' using errcode = 'PR001';
  end if;

  select * into v_abono from public.abonos where id = p_abono_id;
  if not found then
    raise exception 'Ese abono no existe o ya se anuló.' using errcode = 'PR001';
  end if;
  -- Mismo orden de bloqueo que registrar_abono: primero el préstamo.
  select * into v_prestamo from public.prestamos where id = v_abono.prestamo_id for update;
  select * into v_abono from public.abonos where id = p_abono_id for update;
  if not found then
    raise exception 'Ese abono no existe o ya se anuló.' using errcode = 'PR001';
  end if;
  if v_prestamo.estado = 'anulado' then
    raise exception 'El préstamo está anulado: sus abonos no se cambian.' using errcode = 'PR001';
  end if;
  if v_abono.ciclo <> v_prestamo.ciclo then
    raise exception 'Solo se anulan abonos del ciclo vigente del préstamo.' using errcode = 'PR001';
  end if;

  insert into public.eventos (prestamo_id, tipo, datos, registrado_por)
  values (
    v_abono.prestamo_id,
    'anulacion',
    jsonb_build_object('objeto', 'abono', 'abono_id', v_abono.id, 'ciclo', v_abono.ciclo,
      'valor', v_abono.valor, 'fecha', v_abono.fecha, 'registrado_por', v_abono.registrado_por,
      'creado_en', v_abono.creado_en, 'motivo', v_motivo),
    (select auth.uid())
  );

  delete from public.abonos where id = v_abono.id;

  if v_prestamo.estado = 'pagado' then
    update public.prestamos set estado = 'activo' where id = v_prestamo.id;
  end if;

  select coalesce(sum(valor), 0) into v_total
  from public.cuotas where prestamo_id = v_prestamo.id and ciclo = v_prestamo.ciclo;
  select coalesce(sum(valor), 0) into v_abonado
  from public.abonos where prestamo_id = v_prestamo.id and ciclo = v_prestamo.ciclo;

  return jsonb_build_object('saldo', v_total - v_abonado);
end;
$$;

comment on function public.anular_abono(uuid, text) is
  'Anula un abono del ciclo vigente: copia y motivo en eventos, y borra la fila (T-07c).';

revoke all on function public.registrar_abono(uuid, bigint, date) from public, anon;
revoke all on function public.anular_abono(uuid, text) from public, anon;
grant execute on function public.registrar_abono(uuid, bigint, date) to authenticated;
grant execute on function public.anular_abono(uuid, text) to authenticated;
