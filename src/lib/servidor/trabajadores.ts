// Capa de acceso a los trabajadores (R-15). Cada función exige un administrador cerca del dato y usa
// su propia sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import { unstable_rethrow } from "next/navigation";
import { resumenTrabajadores, type ResumenTrabajador } from "@/lib/caja";
import type { DatosTrabajador } from "@/lib/trabajador";
import { leerCiclos } from "./caja";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

export interface TrabajadorListado {
  id: string;
  nombre: string;
  telefono: string;
  activo: boolean;
}

export interface TrabajadorConResumen extends TrabajadorListado {
  resumen: ResumenTrabajador;
}

/** Sin préstamos, todo en cero. */
const SIN_PRESTAMOS: ResumenTrabajador = {
  prestamosActivos: 0,
  porCobrarClientes: 0,
  capitalEnCalle: 0,
  gananciaDueno: 0,
  gananciaDuenoCobrada: 0,
  gananciaTrabajador: 0,
  gananciaTrabajadorCobrada: 0,
  gananciaTrabajadorPorCobrar: 0,
  gananciaTrabajadorAntesDeCaja: 0,
};

/** Los trabajadores por nombre; con `soloActivos`, los que pueden recibir préstamos nuevos. */
export async function listarTrabajadores(soloActivos = false): Promise<TrabajadorListado[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  let consulta = supabase.from("trabajadores").select("id, nombre, telefono, activo");
  if (soloActivos) consulta = consulta.eq("activo", true);
  const { data, error } = await consulta.order("nombre").returns<TrabajadorListado[]>();
  if (error) throw new Error("No se pudo leer la lista de trabajadores", { cause: error });
  return data;
}

/** Cada trabajador con lo que lleva: sus préstamos, lo que le deben y la ganancia de cada uno. */
export async function listarTrabajadoresConResumen(): Promise<TrabajadorConResumen[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const [trabajadores, ciclos] = await Promise.all([listarTrabajadores(), leerCiclos(supabase)]);
  const resumenes = resumenTrabajadores(ciclos);
  return trabajadores.map((t) => ({ ...t, resumen: resumenes.get(t.id) ?? SIN_PRESTAMOS }));
}

export type ResultadoCrearTrabajador =
  { ok: true; id: string } | { ok: false; motivo: "nombre-repetido" | "falla" };

/** Guarda un trabajador ya validado. La base no deja repetir el nombre. */
export async function crearTrabajador(datos: DatosTrabajador): Promise<ResultadoCrearTrabajador> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase.from("trabajadores").insert(datos).select("id").single();
  if (error) {
    // 23505 = unique_violation: la única restricción única es el nombre.
    if (error.code === "23505") return { ok: false, motivo: "nombre-repetido" };
    console.error("Trabajadores: falla al guardar", error.code);
    return { ok: false, motivo: "falla" };
  }
  return { ok: true, id: data.id };
}

export interface OpcionTrabajador {
  id: string;
  nombre: string;
}

/**
 * Los trabajadores activos para elegir al crear un préstamo. Si no se pueden leer devuelve null y
 * el formulario sigue: el préstamo se puede crear como del dueño.
 */
export async function opcionesTrabajadores(): Promise<OpcionTrabajador[] | null> {
  try {
    return (await listarTrabajadores(true)).map(({ id, nombre }) => ({ id, nombre }));
  } catch (e) {
    // Los errores internos de Next (el redirect de requerirAdministrador, el prerender) suben.
    unstable_rethrow(e);
    console.error("Trabajadores: no se pudo leer la lista", e instanceof Error ? e.message : e);
    return null;
  }
}
