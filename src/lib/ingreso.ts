/**
 * Validación de los datos de ingreso al portal (R-07, R-08). Solo revisa la forma de lo que se
 * escribe; comprobar contra la base de datos llega con T-06.
 */

export type ResultadoValidacion<T> = { ok: true; valor: T } | { ok: false; error: string };

/** Cédula: solo dígitos; se aceptan puntos y espacios al escribirla ("1.053.456.789"). */
export function validarCedula(texto: string): ResultadoValidacion<string> {
  const limpia = texto.replace(/[.\s]/g, "");
  if (limpia === "") return { ok: false, error: "Escribe tu número de cédula." };
  if (!/^\d+$/.test(limpia)) {
    return { ok: false, error: "La cédula solo lleva números." };
  }
  return { ok: true, valor: limpia };
}

/** PIN del cliente: exactamente 4 dígitos (decisión del responsable). */
export function validarPin(texto: string): ResultadoValidacion<string> {
  if (!/^\d{4}$/.test(texto)) {
    return { ok: false, error: "El PIN tiene 4 números." };
  }
  return { ok: true, valor: texto };
}

/** Correo del administrador: forma básica nombre@dominio.algo. */
export function validarCorreo(texto: string): ResultadoValidacion<string> {
  const limpio = texto.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpio)) {
    return { ok: false, error: "Escribe un correo válido." };
  }
  return { ok: true, valor: limpio };
}

/** Contraseña: no vacía; las reglas de longitud las pone el sistema de usuarios en T-06. */
export function validarContrasena(texto: string): ResultadoValidacion<string> {
  if (texto.length === 0) return { ok: false, error: "Escribe tu contraseña." };
  return { ok: true, valor: texto };
}
