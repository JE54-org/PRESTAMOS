// Capa de acceso a los clientes (R-01). Cada función exige un administrador cerca del dato y usa su
// propia sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import type { DatosCliente, DuenoDeCliente } from "@/lib/cliente";
import type { PrestamoNuevo } from "@/lib/nuevo-prestamo";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

export interface ClienteListado extends DuenoDeCliente {
  id: string;
  cedula: string;
  nombre: string;
  telefono: string;
  barrio: string;
}

interface FilaCliente {
  id: string;
  cedula: string;
  nombre: string;
  telefono: string;
  barrio: string;
  trabajador_id: string | null;
  trabajador: { nombre: string } | null;
}

/**
 * Todos los clientes, por nombre, con su dueño (T-18): `trabajadorId` vacío = del dueño. La cartera
 * es pequeña: la búsqueda y las pestañas se hacen en la pantalla.
 */
export async function listarClientes(): Promise<ClienteListado[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select(
      "id, cedula, nombre, telefono, barrio, trabajador_id, " +
        "trabajador:trabajadores!clientes_trabajador_id_fkey(nombre)",
    )
    .order("nombre")
    .returns<FilaCliente[]>();
  if (error) throw new Error("No se pudo leer la lista de clientes", { cause: error });
  return data.map(({ trabajador_id, trabajador, ...c }) => ({
    ...c,
    trabajadorId: trabajador_id,
    trabajador: trabajador?.nombre ?? null,
  }));
}

export type ResultadoCrearCliente =
  | { ok: true; id: string }
  | { ok: false; motivo: "cedula-repetida" | "trabajador-no-disponible" | "falla" };

/** Traduce el error de la base al motivo que entiende la pantalla. */
function fallaAlGuardar(codigo: string | undefined, que: string): ResultadoCrearCliente {
  // 23505 = unique_violation (PostgreSQL, apéndice A): la única restricción única es la cédula.
  if (codigo === "23505") return { ok: false, motivo: "cedula-repetida" };
  // 23503 = foreign_key_violation: el trabajador no existe o ya no está activo (crear_prestamo y el
  // trigger clientes_trabajador_activo).
  if (codigo === "23503") return { ok: false, motivo: "trabajador-no-disponible" };
  console.error(`${que}: falla al guardar`, codigo);
  return { ok: false, motivo: "falla" };
}

/**
 * Guarda un cliente ya validado, del dueño (`trabajadorId` vacío) o de un trabajador activo (T-18).
 * La base calcula el PIN (últimos 4 dígitos) con un trigger.
 */
export async function crearCliente(
  datos: DatosCliente,
  trabajadorId: string | null = null,
): Promise<ResultadoCrearCliente> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .insert({ ...datos, trabajador_id: trabajadorId })
    .select("id")
    .single();
  if (error) return fallaAlGuardar(error.code, "Alta de cliente");
  return { ok: true, id: data.id };
}

/**
 * Guarda un cliente y su primer préstamo (con cuotas y evento de creación) en una sola transacción,
 * con la función `crear_cliente_con_prestamo` de la base. Si algo falla no queda nada a medias.
 */
export async function crearClienteConPrestamo(
  cliente: DatosCliente,
  prestamo: PrestamoNuevo,
): Promise<ResultadoCrearCliente> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { datos, calculo, desembolso, cuotas, trabajadorId, tasaDueno } = prestamo;
  const { data, error } = await supabase
    .rpc("crear_cliente_con_prestamo", {
      p_cedula: cliente.cedula,
      p_nombre: cliente.nombre,
      p_telefono: cliente.telefono,
      p_direccion: cliente.direccion,
      p_barrio: cliente.barrio,
      p_capital: calculo.capital,
      p_meses: datos.meses,
      p_frecuencia: datos.frecuencia,
      p_tasa: datos.tasa,
      p_interes: calculo.interes,
      p_total: calculo.total,
      p_numero_cuotas: calculo.numeroCuotas,
      p_valor_cuota: calculo.valorCuota,
      p_ultima_cuota: calculo.ultimaCuota,
      p_desembolso: desembolso,
      p_cuotas: cuotas,
      p_trabajador_id: trabajadorId,
      p_tasa_dueno: tasaDueno,
    })
    .single<{ cliente_id: string; prestamo_id: string }>();
  if (error) return fallaAlGuardar(error.code, "Alta de cliente con préstamo");
  return { ok: true, id: data.cliente_id };
}
