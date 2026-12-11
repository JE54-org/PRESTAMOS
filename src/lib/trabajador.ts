/**
 * Datos de un trabajador (R-15): nombre y teléfono. Se validan en el navegador y otra vez en el
 * servidor; la base repite los límites y no deja repetir el nombre.
 */

import { limpiarTelefono } from "./cliente";
import type { ResultadoValidacion } from "./ingreso";

export interface DatosTrabajador {
  nombre: string;
  /** 10 dígitos, como el de los clientes. */
  telefono: string;
}

export type CampoTrabajador = keyof DatosTrabajador;

export type ErroresTrabajador = Partial<Record<CampoTrabajador, string>>;

export const CAMPOS_TRABAJADOR: readonly CampoTrabajador[] = ["nombre", "telefono"];

/** Largo máximo del nombre (la base tiene el mismo límite). */
export const NOMBRE_TRABAJADOR_MAXIMO = 80;

export type ResultadoTrabajador =
  { ok: true; valor: DatosTrabajador } | { ok: false; errores: ErroresTrabajador };

/** Valida los dos campos y devuelve todos los errores a la vez. */
export function validarTrabajador(entrada: Record<CampoTrabajador, string>): ResultadoTrabajador {
  const errores: ErroresTrabajador = {};

  const nombre = entrada.nombre.trim().replace(/\s+/g, " ");
  if (nombre === "") errores.nombre = "Escribe el nombre del trabajador.";
  else if (nombre.length > NOMBRE_TRABAJADOR_MAXIMO) {
    errores.nombre = `El nombre tiene máximo ${NOMBRE_TRABAJADOR_MAXIMO} letras.`;
  }

  const telefono = limpiarTelefono(entrada.telefono);
  if (!telefono.ok) errores.telefono = telefono.error;

  if (!telefono.ok || Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { nombre, telefono: telefono.valor } };
}

/** Lee el formulario del trabajador; lo que no sea texto (o falte) cuenta como vacío. */
export function leerFormularioTrabajador(formulario: FormData): Record<CampoTrabajador, string> {
  const leer = (campo: CampoTrabajador) => {
    const v = formulario.get(campo);
    return typeof v === "string" ? v : "";
  };
  return { nombre: leer("nombre"), telefono: leer("telefono") };
}

/** Un id de trabajador bien formado (uuid); que exista y esté activo lo revisa la base. */
export function esIdTrabajador(texto: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(texto);
}

/**
 * De quién es un cliente o un préstamo (R-15, T-18): vacío = del dueño (`null`); si no, un id de
 * trabajador bien formado. Que exista y esté activo lo revisa la base.
 */
export function validarDueno(texto: string): ResultadoValidacion<string | null> {
  const limpio = texto.trim();
  if (limpio === "") return { ok: true, valor: null };
  if (!esIdTrabajador(limpio)) return { ok: false, error: "Elige de quién es el cliente." };
  return { ok: true, valor: limpio };
}
