-- Vuelta atrás de supabase/migrations/20261215120000_renovacion.sql (T-04).
-- Quita las funciones de renovar y de deshacer una renovación, y le devuelve al trigger del ciclo
-- su regla de antes (solo avanza). No toca préstamos, cuotas ni eventos ya guardados: las
-- renovaciones hechas se quedan. Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261215120000';

begin;

drop function if exists public.renovar_prestamo(uuid, bigint, integer, public.frecuencia_pago, integer, integer, bigint, bigint);
drop function if exists public.anular_renovacion(uuid, text);

create or replace function public.validar_avance_ciclo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.ciclo <> 1 then
    raise exception 'Un préstamo nuevo empieza en el ciclo 1' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.ciclo not in (old.ciclo, old.ciclo + 1) then
    raise exception 'El ciclo solo avanza de % a %', old.ciclo, old.ciclo + 1 using errcode = '23514';
  end if;
  return new;
end;
$$;

commit;
