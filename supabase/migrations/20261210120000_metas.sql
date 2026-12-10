-- T-16 · Metas de capital (R-17): el administrador fija metas (nombre, monto y fecha límite) y el
-- panel muestra su avance con las cifras de la caja (src/lib/meta.ts). Una meta no mueve dinero.
-- Montos en pesos enteros (bigint). Solo el administrador lee, crea y edita (RLS); no se borran.
-- Vuelta atrás: supabase/rollback/20261210120000_metas.sql

create table public.metas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  -- Tope de mil millones, como la caja: protege de un cero de más.
  monto bigint not null check (monto > 0 and monto <= 1000000000),
  fecha_limite date not null,
  creada_por uuid references public.perfiles (id) on delete set null,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now()
);

create index metas_fecha_limite on public.metas (fecha_limite, creada_en);

comment on table public.metas is 'Metas de capital del administrador (R-17): monto a reunir y colocar antes de una fecha.';

-- La fecha límite no puede quedar antes de hoy (hora de Colombia) al crear la meta ni al cambiar su
-- fecha; una meta ya vencida se puede renombrar o cambiar de monto sin tocar la fecha. El autor y
-- las horas los pone la base. Al editar, el autor no cambia por otro, pero sí puede quedar en null:
-- así funciona el `on delete set null` cuando se borra el perfil del autor.
create function public.preparar_meta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.fecha_limite is distinct from old.fecha_limite)
     and new.fecha_limite < (now() at time zone 'America/Bogota')::date then
    raise exception 'La fecha límite de la meta no puede ser antes de hoy' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    new.creada_por := (select auth.uid());
    new.creada_en := now();
  else
    if new.creada_por is not null then
      new.creada_por := old.creada_por;
    end if;
    new.creada_en := old.creada_en;
  end if;
  new.actualizada_en := now();
  return new;
end;
$$;

create trigger metas_preparar
before insert or update on public.metas
for each row execute function public.preparar_meta();

revoke execute on function public.preparar_meta() from public, anon, authenticated;

alter table public.metas enable row level security;

-- Sin política de delete: con RLS activo, nadie borra una meta por la API.
create policy "administrador lee metas" on public.metas
  for select to authenticated
  using ((select public.es_admin()));

create policy "administrador crea metas" on public.metas
  for insert to authenticated
  with check ((select public.es_admin()));

create policy "administrador edita metas" on public.metas
  for update to authenticated
  using ((select public.es_admin()))
  with check ((select public.es_admin()));

revoke all on public.metas from anon;
revoke all on public.metas from authenticated;
grant select on public.metas to authenticated;
-- Solo se mandan nombre, monto y fecha límite; id, autor y horas los pone la base.
grant insert (nombre, monto, fecha_limite) on public.metas to authenticated;
grant update (nombre, monto, fecha_limite) on public.metas to authenticated;
