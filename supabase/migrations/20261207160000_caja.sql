-- T-12 · Caja (R-14): ingresos y retiros de dinero del prestamista, y una vista con lo que cada
-- ciclo de cada préstamo entregó, debe y lleva abonado, para calcular el disponible, el capital en
-- la calle, la ganancia y la rentabilidad (src/lib/caja.ts).
-- Montos en pesos enteros (bigint). Solo el administrador lee y registra (RLS).
-- Los movimientos no se editan ni se borran: un error se corrige con el movimiento contrario.
-- Vuelta atrás: supabase/rollback/20261207160000_caja.sql
-- Nota: corregida tras la revisión de T-12 antes de aplicarse en un entorno compartido (solo local).

create type public.tipo_movimiento_caja as enum ('ingreso', 'retiro');

create table public.movimientos_caja (
  id uuid primary key default gen_random_uuid(),
  tipo public.tipo_movimiento_caja not null,
  -- Tope de mil millones: protege de un error de digitación (un cero de más).
  valor bigint not null check (valor > 0 and valor <= 1000000000),
  fecha date not null,
  nota text check (nota is null or (length(trim(nota)) between 1 and 120)),
  registrado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index movimientos_caja_fecha on public.movimientos_caja (fecha desc, creado_en desc);

comment on table public.movimientos_caja is 'Dinero que el prestamista mete (ingreso) o saca (retiro) de la caja (R-14).';

-- La fecha no puede ser futura (hora de Colombia); el autor y la hora de registro los pone la base.
create function public.preparar_movimiento_caja()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fecha > (now() at time zone 'America/Bogota')::date then
    raise exception 'La fecha del movimiento no puede ser después de hoy' using errcode = '23514';
  end if;
  new.registrado_por := (select auth.uid());
  new.creado_en := now();
  return new;
end;
$$;

create trigger movimientos_caja_preparar
before insert on public.movimientos_caja
for each row execute function public.preparar_movimiento_caja();

revoke execute on function public.preparar_movimiento_caja() from public, anon, authenticated;

alter table public.movimientos_caja enable row level security;

-- Sin políticas de update ni delete: con RLS activo, nadie los cambia por la API.
create policy "administrador lee movimientos de caja" on public.movimientos_caja
  for select to authenticated
  using ((select public.es_admin()));

create policy "administrador registra movimientos de caja" on public.movimientos_caja
  for insert to authenticated
  with check ((select public.es_admin()));

revoke all on public.movimientos_caja from anon;
revoke update, delete, truncate, trigger, references on public.movimientos_caja from authenticated;
-- Al registrar solo se mandan tipo, valor, fecha y nota; id, autor y hora los pone la base.
revoke insert on public.movimientos_caja from authenticated;
grant select on public.movimientos_caja to authenticated;
grant insert (tipo, valor, fecha, nota) on public.movimientos_caja to authenticated;

-- Ciclos de los préstamos para la caja ------------------------------------------------------------
-- Una fila por préstamo y ciclo: total del ciclo (suma de sus cuotas), lo abonado en ese ciclo y el
-- dinero que salió al empezarlo (ciclo 1: el capital; renovación: lo entregado, que queda en el
-- evento de renovación). security_invoker: RLS de cada tabla aplica a quien consulta.
--
-- La caja empieza el día del primer ingreso (decisión del responsable, 2026-12-07): lo prestado
-- antes es capital que ya estaba invertido y no sale de la caja, y los abonos de antes ya están
-- dentro del primer ingreso. Por eso la vista dice si el ciclo empezó con la caja abierta
-- (en_caja) y cuánto se abonó desde ese día (abonado_en_caja). Sin ingresos, nada es de la caja (un retiro solo no la abre).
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
    -- Día en que salió el dinero del ciclo: el del ciclo vigente es prestamos.desembolso; el de un
    -- ciclo anterior queda en su evento (desembolso, o el día en que se registró el evento).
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
    end as desembolso
  from public.cuotas q
  join public.prestamos p on p.id = q.prestamo_id
  group by q.prestamo_id, p.estado, p.ciclo, p.capital, p.desembolso, q.ciclo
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
  c.abonado_en_caja
from ciclos c cross join inicio i;

comment on view public.ciclos_caja is 'Por préstamo y ciclo: total, abonado, dinero entregado, desde cuándo y qué parte pasó por la caja (R-14). Respeta RLS (security_invoker).';

revoke all on public.ciclos_caja from anon;
grant select on public.ciclos_caja to authenticated;
