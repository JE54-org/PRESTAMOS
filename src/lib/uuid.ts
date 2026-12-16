/** Forma de un id (UUID) como lo guarda la base: hexadecimal en minúsculas. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** ¿Tiene forma de id? Así no se le pregunta a la base por un id mal formado. */
export function esUuid(texto: string): boolean {
  return UUID.test(texto);
}
