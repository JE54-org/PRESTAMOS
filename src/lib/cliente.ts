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

/**
 * Enlace al chat de WhatsApp del cliente (T-27): `https://wa.me/57` + el celular de 10 dígitos.
 * Quita lo que no sea dígito y acepta el celular de Colombia (10 dígitos que empiezan por 3) con o
 * sin el 57 delante. Un fijo u otro número no tiene WhatsApp seguro: null (no se muestra el botón).
 */
export function enlaceWhatsApp(t: string): string | null {
  let digitos = t.replace(/[^0-9]/g, "");
  if (digitos.length === 12 && digitos.startsWith("57")) digitos = digitos.slice(2);
  return /^3[0-9]{9}$/.test(digitos) ? `https://wa.me/57${digitos}` : null;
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

/**
 * Las pestañas de la lista de clientes: los del dueño y los de sus trabajadores (T-18), y todos
 * (T-20: al llegar desde una cifra del panel, que cuenta a todos los clientes).
 */
export type VistaClientes = "todos" | "mios" | "trabajadores";

/** Lo mínimo para separar un cliente por dueño: `trabajadorId` vacío = del dueño. */
export interface DuenoDeCliente {
  trabajadorId: string | null;
  trabajador: string | null;
}

/**
 * Los clientes de una pestaña. En "trabajadores", `trabajadorId` filtra los de uno solo; vacío,
 * todos los de trabajadores.
 */
export function clientesDeVista<T extends DuenoDeCliente>(
  clientes: readonly T[],
  vista: VistaClientes,
  trabajadorId = "",
): T[] {
  if (vista === "todos") return [...clientes];
  if (vista === "mios") return clientes.filter((c) => c.trabajadorId === null);
  return clientes.filter(
    (c) => c.trabajadorId !== null && (trabajadorId === "" || c.trabajadorId === trabajadorId),
  );
}

/** Cuántos clientes hay en cada pestaña. */
export function contarPorDueno(clientes: readonly DuenoDeCliente[]): Record<VistaClientes, number> {
  const mios = clientes.filter((c) => c.trabajadorId === null).length;
  return { todos: clientes.length, mios, trabajadores: clientes.length - mios };
}

/** Los trabajadores que tienen clientes, sin repetir y por nombre, para el filtro de la pestaña. */
export function trabajadoresConClientes(
  clientes: readonly DuenoDeCliente[],
): { id: string; nombre: string; clientes: number }[] {
  const porId = new Map<string, { id: string; nombre: string; clientes: number }>();
  for (const c of clientes) {
    if (c.trabajadorId === null) continue;
    const t = porId.get(c.trabajadorId);
    if (t) t.clientes += 1;
    else porId.set(c.trabajadorId, { id: c.trabajadorId, nombre: c.trabajador ?? "", clientes: 1 });
  }
  return [...porId.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * El PIN nuevo si al editar el cliente cambia su cédula (T-27): la base pone el PIN en los últimos 4
 * dígitos de la cédula nueva. Null si la cédula escrita es la misma o todavía no es válida.
 */
export function pinNuevoAlEditar(cedulaGuardada: string, cedulaEscrita: string): string | null {
  const nueva = limpiarCedula(cedulaEscrita);
  if (!nueva.ok || nueva.valor === cedulaGuardada) return null;
  return pinDeCedula(nueva.valor);
}

/** El aviso que se muestra antes de guardar una cédula nueva. */
export function avisoPinNuevo(pin: string): string {
  return `El PIN del cliente pasará a ser los últimos 4 dígitos de la nueva cédula: ${pin}`;
}
