/**
 * Datos de un cliente nuevo (R-01): se validan aquí, en el navegador y otra vez en el servidor.
 * La base repite las reglas duras (cédula única y de dígitos, campos no vacíos).
 */

import type { ResultadoValidacion } from "./ingreso";

export interface DatosCliente {
  cedula: string;
  nombre: string;
  telefono: string;
  direccion: string;
  barrio: string;
}

export type CampoCliente = keyof DatosCliente;

export type ErroresCliente = Partial<Record<CampoCliente, string>>;

export type ResultadoCliente =
  { ok: true; valor: DatosCliente } | { ok: false; errores: ErroresCliente };

export const CAMPOS_CLIENTE: readonly CampoCliente[] = [
  "cedula",
  "nombre",
  "telefono",
  "direccion",
  "barrio",
];

/** Largo máximo de cada texto libre, para que un error de digitación no llene la pantalla. */
export const LARGO_MAXIMO = { nombre: 80, direccion: 120, barrio: 60 } as const;

/** Mínimo 4 dígitos (el PIN son los últimos 4) y máximo 12 (cédulas y documentos de extranjería). */
export const CEDULA_MINIMA = 4;
export const CEDULA_MAXIMA = 12;

const espacios = (t: string) => t.trim().replace(/\s+/g, " ");

/** Cédula: se aceptan puntos y espacios al escribirla ("1.053.456.789"); se guardan solo dígitos. */
export function limpiarCedula(texto: string): ResultadoValidacion<string> {
  const limpia = texto.replace(/[.\s]/g, "");
  if (limpia === "") return { ok: false, error: "Escribe el número de cédula." };
  if (!/^[0-9]+$/.test(limpia)) return { ok: false, error: "La cédula solo lleva números." };
  if (limpia.length < CEDULA_MINIMA || limpia.length > CEDULA_MAXIMA) {
    return {
      ok: false,
      error: `La cédula tiene entre ${CEDULA_MINIMA} y ${CEDULA_MAXIMA} números.`,
    };
  }
  return { ok: true, valor: limpia };
}

/**
 * Teléfono de Colombia: 10 dígitos (celular o fijo con indicativo 60X). Se aceptan espacios,
 * guiones, paréntesis y el prefijo +57; se guardan los 10 dígitos (las alertas llaman a +57…).
 */
export function limpiarTelefono(texto: string): ResultadoValidacion<string> {
  let limpio = texto.replace(/[\s\-()]/g, "");
  if (limpio === "") return { ok: false, error: "Escribe el teléfono." };
  if (limpio.startsWith("+57")) limpio = limpio.slice(3);
  else if (limpio.length === 12 && limpio.startsWith("57")) limpio = limpio.slice(2);
  if (!/^[0-9]{10}$/.test(limpio)) {
    return { ok: false, error: "El teléfono tiene 10 números, como 300 123 4567." };
  }
  return { ok: true, valor: limpio };
}

function texto(
  valor: string,
  maximo: number,
  vacio: string,
  largo: string,
): ResultadoValidacion<string> {
  const limpio = espacios(valor);
  if (limpio === "") return { ok: false, error: vacio };
  if (limpio.length > maximo) return { ok: false, error: largo };
  return { ok: true, valor: limpio };
}

/** Valida todos los campos y devuelve todos los errores a la vez (uno por campo). */
export function validarCliente(entrada: Record<CampoCliente, string>): ResultadoCliente {
  const resultados = {
    cedula: limpiarCedula(entrada.cedula),
    nombre: texto(
      entrada.nombre,
      LARGO_MAXIMO.nombre,
      "Escribe el nombre completo.",
      `El nombre tiene máximo ${LARGO_MAXIMO.nombre} letras.`,
    ),
    telefono: limpiarTelefono(entrada.telefono),
    direccion: texto(
      entrada.direccion,
      LARGO_MAXIMO.direccion,
      "Escribe la dirección.",
      `La dirección tiene máximo ${LARGO_MAXIMO.direccion} letras.`,
    ),
    barrio: texto(
      entrada.barrio,
      LARGO_MAXIMO.barrio,
      "Escribe el barrio.",
      `El barrio tiene máximo ${LARGO_MAXIMO.barrio} letras.`,
    ),
  };

  const errores: ErroresCliente = {};
  for (const campo of CAMPOS_CLIENTE) {
    const r = resultados[campo];
    if (!r.ok) errores[campo] = r.error;
  }
  if (Object.keys(errores).length > 0) return { ok: false, errores };

  const valor = {} as DatosCliente;
  for (const campo of CAMPOS_CLIENTE) {
    const r = resultados[campo];
    if (r.ok) valor[campo] = r.valor;
  }
  return { ok: true, valor };
}

/** Lee los campos de un formulario; lo que no sea texto (o falte) cuenta como vacío. */
export function leerFormularioCliente(formulario: FormData): Record<CampoCliente, string> {
  const leido = {} as Record<CampoCliente, string>;
  for (const campo of CAMPOS_CLIENTE) {
    const v = formulario.get(campo);
    leido[campo] = typeof v === "string" ? v : "";
  }
  return leido;
}

/** Teléfono de 10 dígitos como "300 123 4567"; otro formato (datos viejos o cargados a mano) se deja igual. */
export function formatearTelefono(t: string): string {
  return /^[0-9]{10}$/.test(t) ? `${t.slice(0, 3)} ${t.slice(3, 6)} ${t.slice(6)}` : t;
}

/** Enlace para llamar: +57 a los 10 dígitos de Colombia; otro formato se marca tal cual. */
export function enlaceTelefono(t: string): string {
  return /^[0-9]{10}$/.test(t) ? `tel:+57${t}` : `tel:${t.replace(/[^0-9+]/g, "")}`;
}

/** Búsqueda en la lista: sin tildes ni mayúsculas, por nombre, barrio o dígitos de la cédula. */
export function coincideCliente(
  cliente: Pick<DatosCliente, "cedula" | "nombre" | "barrio">,
  busqueda: string,
): boolean {
  const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const q = normal(busqueda);
  if (q === "") return true;
  const digitos = q.replace(/[.\s]/g, "");
  if (/^[0-9]+$/.test(digitos)) return cliente.cedula.includes(digitos);
  return normal(cliente.nombre).includes(q) || normal(cliente.barrio).includes(q);
}

/** El PIN inicial del cliente: los últimos 4 dígitos de la cédula (decisión del responsable). */
export function pinDeCedula(cedula: string): string {
  return cedula.slice(-4);
}
