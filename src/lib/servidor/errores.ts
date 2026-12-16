// Errores de las funciones de escritura de la base (abonos, renovaciones, dueño del cliente).

/**
 * Errores de la base pensados para el usuario (código PR001); los demás se registran con `modulo`
 * y `contexto` (solo el código, nunca el mensaje) y no se muestran.
 */
export function falloDeEscritura(
  modulo: string,
  contexto: string,
  error: { code?: string; message: string },
): { ok: false; mensaje?: string } {
  if (error.code === "PR001") return { ok: false, mensaje: error.message };
  console.error(`${modulo}: falla al ${contexto}`, error.code);
  return { ok: false };
}
