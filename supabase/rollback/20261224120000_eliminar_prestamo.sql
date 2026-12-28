-- Vuelta atrás de supabase/migrations/20261224120000_eliminar_prestamo.sql (T-33).
-- Los créditos ya eliminados NO vuelven. Si hay copias guardadas, falla sin cambiar nada: son lo único
-- que queda de esos créditos. Para seguir, primero sacar un respaldo de public.prestamos_eliminados y
-- vaciarla a mano. Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261224120000';

begin;

lock table public.prestamos_eliminados in access exclusive mode;

do $$
declare
  v_copias bigint;
begin
  select count(*) into v_copias from public.prestamos_eliminados;
  if v_copias > 0 then
    raise exception 'Hay % copias de créditos eliminados en public.prestamos_eliminados: respáldalas y vacía la tabla antes de deshacer esta migración.', v_copias;
  end if;
end;
$$;

drop function public.eliminar_prestamo(uuid, integer, bigint, bigint, bigint, text);
drop table public.prestamos_eliminados;

commit;
