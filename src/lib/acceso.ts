/**
 * Acceso del trabajador a su área (R-16, R-12): el administrador le crea un usuario con correo y
 * contraseña, y se la puede cambiar si la olvida. Se valida en el navegador y otra vez en el
 * servidor.
 */

import { validarCorreo } from "./ingreso";

/** Contraseña de un trabajador: mínimo 10 letras (criterio del agente) y máximo 72 (bcrypt). */
export const CONTRASENA_MINIMA = 10;
export const CONTRASENA_MAXIMA = 72;

export interface FormularioAcceso {
  correo: string;
  contrasena: string;
}

export type ErroresAcceso = Partial<Record<keyof FormularioAcceso, string>>;

/** Valida la contraseña nueva; devuelve el error o null. */
export function errorContrasena(texto: string): string | null {
  if (texto.length < CONTRASENA_MINIMA) {
    return `La contraseña debe tener al menos ${CONTRASENA_MINIMA} letras o números.`;
  }
  // bcrypt (Supabase Auth) mide bytes, no letras: una tilde o una ñ ocupan 2.
  if (new TextEncoder().encode(texto).length > CONTRASENA_MAXIMA) {
    return `La contraseña tiene máximo ${CONTRASENA_MAXIMA} letras o números.`;
  }
  if (texto.trim() !== texto) return "La contraseña no puede empezar ni terminar con espacios.";
  return null;
}

/**
 * Valida el correo y la contraseña del acceso. Con `soloContrasena` (cambio de contraseña de un
 * acceso que ya existe) el correo no se pide.
 */
export function validarAcceso(
  entrada: FormularioAcceso,
  soloContrasena = false,
): { ok: true; valor: FormularioAcceso } | { ok: false; errores: ErroresAcceso } {
  const errores: ErroresAcceso = {};
  let correo = "";
  if (!soloContrasena) {
    const c = validarCorreo(entrada.correo);
    if (c.ok) correo = c.valor;
    else errores.correo = c.error;
  }
  const e = errorContrasena(entrada.contrasena);
  if (e) errores.contrasena = e;
  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { correo, contrasena: entrada.contrasena } };
}
