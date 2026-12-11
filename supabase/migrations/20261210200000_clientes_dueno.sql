-- T-18 · Clientes por dueño (R-01, R-15).
-- Cada cliente es del dueño o de un trabajador: `clientes.trabajador_id` vacío = del dueño. Así la
-- lista de clientes se separa en "Míos" y "De trabajadores" aunque el cliente no tenga préstamo, y
-- T-14 puede limitar lo que ve cada trabajador con esta columna.
-- Los clientes que ya existían quedan con el trabajador de su préstamo más reciente (o del dueño si
-- no tienen préstamos de un trabajador). Decisión del responsable (Docs/decisiones.md, 2026-12-10).
-- Vuelta atrás: supabase/rollback/20261210200000_clientes_dueno.sql

alter table public.clientes
  add column trabajador_id uuid references public.trabajadores (id) on delete restrict;

comment on column public.clientes.trabajador_id is
  'Trabajador dueño del cliente; vacío si el cliente es del dueño (R-15, T-18).';

create index clientes_trabajador on public.clientes (trabajador_id)
  where trabajador_id is not null;

-- Clientes que ya existían: el trabajador de su préstamo más reciente.
update public.clientes c
set trabajador_id = ultimo.trabajador_id
from (
  select distinct on (p.cliente_id) p.cliente_id, p.trabajador_id
  from public.prestamos p
  order by p.cliente_id, p.creado_en desc, p.id desc
) ultimo
where ultimo.cliente_id = c.id
  and ultimo.trabajador_id is not null;

-- Un cliente nuevo solo se asigna a un trabajador activo (como los préstamos en crear_prestamo).
-- Al editar no se revisa: un cliente sigue siendo de su trabajador aunque este se desactive.
create function public.clientes_trabajador_activo()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.trabajador_id is not null and not exists (
    select 1 from public.trabajadores t where t.id = new.trabajador_id and t.activo
  ) then
    raise exception 'El trabajador no existe o no está activo'
      using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;

create trigger clientes_trabajador_activo
  before insert on public.clientes
  for each row execute function public.clientes_trabajador_activo();

-- Alta con préstamo: el cliente queda del mismo dueño que su préstamo. Misma firma que en T-13; solo
-- cambia el insert del cliente.
create or replace function public.crear_cliente_con_prestamo(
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
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb, uuid, integer
) is 'Alta de un cliente con su primer préstamo, en una transacción; el cliente queda del dueño del préstamo (R-01, R-02, R-15).';
