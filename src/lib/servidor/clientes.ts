// Capa de acceso a los clientes (R-01). Cada función exige un administrador cerca del dato y usa su
// propia sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import type { DatosCliente } from "@/lib/cliente";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

export interface ClienteListado {
  id: string;
  cedula: string;
  nombre: string;
  telefono: string;
  barrio: string;
}

/** Todos los clientes, por nombre. La cartera es pequeña: la búsqueda se hace en la pantalla. */
export async function listarClientes(): Promise<ClienteListado[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select("id, cedula, nombre, telefono, barrio")
    .order("nombre");
  if (error) throw new Error("No se pudo leer la lista de clientes", { cause: error });
  return data;
}

export type ResultadoCrearCliente =
  { ok: true; id: string } | { ok: false; motivo: "cedula-repetida" | "falla" };

/** Guarda un cliente ya validado. La base calcula el PIN (últimos 4 dígitos) con un trigger. */
export async function crearCliente(datos: DatosCliente): Promise<ResultadoCrearCliente> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase.from("clientes").insert(datos).select("id").single();
  if (error) {
    // 23505 = unique_violation (PostgreSQL, apéndice A): la única restricción única es la cédula.
    if (error.code === "23505") return { ok: false, motivo: "cedula-repetida" };
    console.error("Alta de cliente: falla al guardar", error.code);
    return { ok: false, motivo: "falla" };
  }
  return { ok: true, id: data.id };
}
