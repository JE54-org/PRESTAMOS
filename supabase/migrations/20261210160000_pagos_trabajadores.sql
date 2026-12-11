-- T-17 · Cierres de caja y liquidación de trabajadores (R-18): pagos que el dueño le hace a un
-- trabajador por su parte de lo cobrado. Todo abono entra a la caja del dueño; la parte del
-- trabajador queda como deuda con él hasta que se le paga (src/lib/caja.ts y src/lib/cierres.ts).
-- Montos en pesos enteros (bigint). Solo el administrador lee y registra (RLS).
-- Los pagos no se editan ni se borran, como los movimientos de caja.
-- Que no se pague más de lo que se debe lo revisa la app al guardar (la deuda sale del reparto de
-- cada abono, que se calcula en src/lib/reparto.ts).
-- Vuelta atrás: supabase/rollback/20261210160000_pagos_trabajadores.sql

create table public.pagos_trabajadores (
  id uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  -- Mismo tope de los movimientos de caja: protege de un cero de más.
  valor bigint not null check (valor > 0 and valor <= 1000000000),
  fecha date not null,
  nota text check (nota is null or (length(trim(nota)) between 1 and 120)),
  registrado_por uuid references public.perfiles (id) on delete set null,
  creado_en timestamptz not null default now()
);

create index pagos_trabajadores_trabajador on public.pagos_trabajadores (trabajador_id, fecha);
create index pagos_trabajadores_fecha on public.pagos_trabajadores (fecha desc, creado_en desc);

comment on table public.pagos_trabajadores is 'Dinero que el dueño le paga a un trabajador por su parte de lo cobrado; sale de la caja (R-18).';

-- La fecha no puede ser futura (hora de Colombia); el autor y la hora de registro los pone la base.
create function public.preparar_pago_trabajador()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fecha > (now() at time zone 'America/Bogota')::date then
    raise exception 'La fecha del pago no puede ser después de hoy' using errcode = '23514';
  end if;
  new.registrado_por := (select auth.uid());
  new.creado_en := now();
  return new;
end;
$$;

create trigger pagos_trabajadores_preparar
before insert on public.pagos_trabajadores
for each row execute function public.preparar_pago_trabajador();

revoke execute on function public.preparar_pago_trabajador() from public, anon, authenticated;

alter table public.pagos_trabajadores enable row level security;

-- Sin políticas de update ni delete: con RLS activo, nadie los cambia por la API.
create policy "administrador lee pagos a trabajadores" on public.pagos_trabajadores
  for select to authenticated
  using ((select public.es_admin()));

create policy "administrador registra pagos a trabajadores" on public.pagos_trabajadores
  for insert to authenticated
  with check ((select public.es_admin()));

revoke all on public.pagos_trabajadores from anon;
revoke update, delete, truncate, trigger, references on public.pagos_trabajadores from authenticated;
-- Al registrar solo se mandan trabajador, valor, fecha y nota; id, autor y hora los pone la base.
revoke insert on public.pagos_trabajadores from authenticated;
grant select on public.pagos_trabajadores to authenticated;
grant insert (trabajador_id, valor, fecha, nota) on public.pagos_trabajadores to authenticated;
