-- Vuelta atrás de supabase/migrations/20261210200000_clientes_dueno.sql (T-18).
-- ORDEN: si está aplicada 20261210220000_modulo_trabajador, deshacerla primero (su política
-- "trabajador ve sus clientes" usa clientes.trabajador_id).
-- Borra a quién pertenece cada cliente (los préstamos conservan su trabajador). Antes, en un entorno
-- con datos reales, sacar un respaldo de clientes (id, trabajador_id). Después hay que borrar la fila
-- de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261210200000';
-- La función de antes se copia sin cambios de supabase/migrations/20261207180000_trabajadores.sql.

begin;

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
  insert into public.clientes (cedula, nombre, telefono, direccion, barrio)
  values (p_cedula, p_nombre, p_telefono, p_direccion, p_barrio)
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
) is 'Alta de un cliente con su primer préstamo, en una transacción (R-01, R-02, R-15).';

drop trigger if exists clientes_trabajador_activo on public.clientes;
drop function if exists public.clientes_trabajador_activo();
drop index if exists public.clientes_trabajador;
alter table public.clientes drop column if exists trabajador_id;

commit;
