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

/**
 * Formato de la cédula mientras se escribe (T-09): deja solo los dígitos ASCII y los agrupa de a
 * tres con puntos desde la derecha ("1053456789" → "1.053.456.789"). Conserva los ceros a la
 * izquierda; `validarCedula` acepta el resultado tal cual.
 */
export function formatearCedula(texto: string): string {
  const digitos = texto.replace(/[^0-9]/g, "");
  return digitos.replace(/\B(?=(\d{3})+$)/g, ".");
}

/**
 * Nuevo valor de la cédula tras una edición en el campo. Si la persona borró solo un punto
 * (los dígitos no cambiaron), se borra también el dígito vecino en la dirección del borrado:
 * el de antes con retroceso y el de después con Supr. Si no, el punto volvería a aparecer y no se
 * podría seguir borrando. `cursor` es la posición del cursor en `nuevo` tras la edición.
 */
export function cedulaAlEditar(
  anterior: string,
  nuevo: string,
  cursor: number,
  haciaAdelante = false,
): string {
  const digitos = (t: string) => t.replace(/[^0-9]/g, "");
  if (nuevo.length < anterior.length && digitos(nuevo) === digitos(anterior)) {
    const antes = digitos(nuevo.slice(0, cursor));
    const despues = digitos(nuevo.slice(cursor));
    return formatearCedula(haciaAdelante ? antes + despues.slice(1) : antes.slice(0, -1) + despues);
  }
  return formatearCedula(nuevo);
}
