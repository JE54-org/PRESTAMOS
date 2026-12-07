/** Fechas AAAA-MM-DD como días UTC, sin depender de la zona horaria del equipo. */

const FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Fecha UTC de un texto AAAA-MM-DD; null si no tiene el formato o no existe (2026-02-30). */
export function leerFechaIso(texto: string): Date | null {
  const partes = FECHA_ISO.exec(texto);
  if (!partes) return null;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1) return null;
  return fecha;
}

/** Suma días a una fecha AAAA-MM-DD; null si la fecha no es válida. */
export function sumarDiasIso(texto: string, dias: number): string | null {
  const fecha = leerFechaIso(texto);
  if (!fecha) return null;
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}
