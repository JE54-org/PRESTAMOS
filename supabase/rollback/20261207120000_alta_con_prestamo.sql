-- Vuelta atrás de supabase/migrations/20261207120000_alta_con_prestamo.sql (T-07b).
-- Solo quita funciones; no borra datos (los préstamos creados con ellas se quedan).
-- Después hay que borrar la fila de la migración:
--   delete from supabase_migrations.schema_migrations where version = '20261207120000';

begin;

drop function if exists public.crear_cliente_con_prestamo(
  text, text, text, text, text, bigint, integer, public.frecuencia_pago, integer, bigint, bigint,
  integer, bigint, bigint, date, jsonb
);
drop function if exists public.crear_prestamo(
  uuid, bigint, integer, public.frecuencia_pago, integer, bigint, bigint, integer, bigint, bigint,
  date, jsonb
);

commit;
