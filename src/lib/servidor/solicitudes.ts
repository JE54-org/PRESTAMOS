// Capa de acceso a las solicitudes de crédito, del lado del administrador (R-16). Cada función exige
// un administrador cerca del dato y usa su propia sesión de Supabase, así que RLS también lo exige.
import "server-only";
import { cache } from "react";
import type { PrestamoNuevo } from "@/lib/nuevo-prestamo";
import { fechaEnColombia, type Frecuencia } from "@/lib/prestamo";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

export interface SolicitudPendiente {
  id: string;
  trabajadorId: string;
  trabajador: string;
  /** Cliente que ya existe; null si es nuevo. */
  clienteId: string | null;
  cliente: { nombre: string; cedula: string; telefono: string | null; barrio: string | null };
  capital: number;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  nota: string | null;
  /** Fecha (AAAA-MM-DD, Colombia) en que se pidió: la transferencia no puede ser de antes. */
  fecha: string;
}

interface FilaPendiente {
  id: string;
  trabajador_id: string;
  trabajador: { nombre: string } | null;
  cliente_id: string | null;
  cliente: { nombre: string; cedula: string } | null;
  cedula: string | null;
  nombre: string | null;
  telefono: string | null;
  barrio: string | null;
  capital: number | string;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  nota: string | null;
  creado_en: string;
}

/** Las solicitudes pendientes, de la más antigua a la más nueva. */
export async function listarSolicitudesPendientes(): Promise<SolicitudPendiente[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("solicitudes_credito")
    .select(
      "id, trabajador_id, trabajador:trabajadores(nombre), cliente_id, cliente:clientes(nombre, cedula), cedula, nombre, telefono, barrio, capital, meses, frecuencia, tasa, nota, creado_en",
    )
    .eq("estado", "pendiente")
    .order("creado_en")
    .returns<FilaPendiente[]>();
  if (error) throw new Error("No se pudieron leer las solicitudes pendientes", { cause: error });
  return data.map((f) => ({
    id: f.id,
    trabajadorId: f.trabajador_id,
    trabajador: f.trabajador?.nombre ?? "Trabajador",
    clienteId: f.cliente_id,
    cliente: f.cliente
      ? { nombre: f.cliente.nombre, cedula: f.cliente.cedula, telefono: null, barrio: null }
      : {
          nombre: f.nombre ?? "",
          cedula: f.cedula ?? "",
          telefono: f.telefono,
          barrio: f.barrio,
        },
    capital: Number(f.capital),
    meses: Number(f.meses),
    frecuencia: f.frecuencia,
    tasa: f.tasa,
    nota: f.nota,
    fecha: fechaEnColombia(new Date(f.creado_en)),
  }));
}

/**
 * Cuántas solicitudes esperan respuesta (para el aviso de todas las pantallas). Una vez por
 * petición.
 */
export const contarSolicitudesPendientes = cache(async (): Promise<number> => {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { count, error } = await supabase
    .from("solicitudes_credito")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente");
  if (error || count === null) {
    throw new Error("No se pudieron contar las solicitudes pendientes", { cause: error });
  }
  return count;
});

/** La fecha de la solicitud pendiente (para validar la transferencia), o null si ya no lo está. */
export async function fechaDeSolicitudPendiente(id: string): Promise<string | null> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("solicitudes_credito")
    .select("creado_en, estado")
    .eq("id", id)
    .maybeSingle<{ creado_en: string; estado: string }>();
  if (error) throw new Error("No se pudo leer la solicitud", { cause: error });
  if (!data || data.estado !== "pendiente") return null;
  return fechaEnColombia(new Date(data.creado_en));
}

export type MotivoFallaSolicitud =
  | "ya-resuelta"
  | "cedula-repetida"
  | "trabajador-no-disponible"
  | "fecha-invalida"
  | "cliente-de-otro"
  | "falla";

export type ResultadoResolver = { ok: true } | { ok: false; motivo: MotivoFallaSolicitud };

/** Traduce el error de la base al motivo que entiende la pantalla. */
function fallaAlResolver(codigo: string | undefined, que: string): ResultadoResolver {
  // 55000 = ya resuelta; P0002 = no existe (o RLS no la deja ver): para la pantalla es lo mismo.
  if (codigo === "55000" || codigo === "P0002") return { ok: false, motivo: "ya-resuelta" };
  // 23505: la cédula del cliente nuevo ya está registrada.
  if (codigo === "23505") return { ok: false, motivo: "cedula-repetida" };
  // 23503: el trabajador no existe o ya no está activo.
  if (codigo === "23503") return { ok: false, motivo: "trabajador-no-disponible" };
  // PR001 al aprobar: el cliente ya no es de ese trabajador (le cambiaron el dueño, T-25). Hoy es el
  // único PR001 en este camino (lo lanza el trigger `solicitud_de_cliente_del_trabajador`); si
  // `aprobar_solicitud` o `crear_prestamo` llegan a usar PR001 para otra cosa, distinguirlo aquí.
  if (codigo === "PR001") return { ok: false, motivo: "cliente-de-otro" };
  // 23514: la fecha no es válida (futura o antes de la solicitud) o algo no cuadra con el motor.
  if (codigo === "23514") return { ok: false, motivo: "fecha-invalida" };
  console.error(`${que}: falla al guardar`, codigo);
  return { ok: false, motivo: "falla" };
}

/**
 * Aprueba la solicitud: crea el cliente si es nuevo y el préstamo del trabajador con la fecha de la
 * transferencia, en una transacción (`aprobar_solicitud`).
 */
export async function aprobarSolicitud(
  id: string,
  prestamo: PrestamoNuevo,
): Promise<ResultadoResolver> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { datos, calculo, desembolso, cuotas, tasaDueno } = prestamo;
  const { error } = await supabase.rpc("aprobar_solicitud", {
    p_solicitud_id: id,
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
    p_tasa_dueno: tasaDueno,
  });
  if (error) return fallaAlResolver(error.code, "Aprobar solicitud");
  return { ok: true };
}

/** Rechaza la solicitud con su motivo (`rechazar_solicitud`). */
export async function rechazarSolicitud(id: string, motivo: string): Promise<ResultadoResolver> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.rpc("rechazar_solicitud", {
    p_solicitud_id: id,
    p_motivo: motivo,
  });
  if (error) return fallaAlResolver(error.code, "Rechazar solicitud");
  return { ok: true };
}
