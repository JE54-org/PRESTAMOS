// Mensajes del ingreso (R-07, R-08, R-12). Un solo mensaje para cédula inexistente o PIN errado,
// para no revelar quién es cliente.

export const MENSAJE_CLIENTE_INVALIDO = "La cédula o el PIN no coinciden.";
export const MENSAJE_ADMIN_INVALIDO = "El correo o la contraseña no coinciden.";
export const MENSAJE_SIN_PERMISO = "Esta cuenta no tiene permiso de administrador.";
export const MENSAJE_FALLA = "No pudimos validar el ingreso. Intenta de nuevo en un momento.";

const HORA_COLOMBIA = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** Mensaje para el cliente según lo que respondió `ingresar_cliente`. */
export function mensajeIngresoCliente(resultado: string, bloqueadoHasta: string | null): string {
  if (resultado === "bloqueado") {
    const hasta = bloqueadoHasta ? new Date(bloqueadoHasta) : null;
    const cuando =
      hasta && !Number.isNaN(hasta.getTime())
        ? `hasta las ${HORA_COLOMBIA.format(hasta)}`
        : "por 15 minutos";
    const frase = `Por seguridad, el ingreso con esta cédula quedó bloqueado ${cuando}`;
    // La hora ya puede terminar en punto ("p. m."): no se repite.
    return frase.endsWith(".") ? frase : `${frase}.`;
  }
  if (resultado === "invalido") return MENSAJE_CLIENTE_INVALIDO;
  return MENSAJE_FALLA;
}
