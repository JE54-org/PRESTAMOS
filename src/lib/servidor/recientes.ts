// Lo que el trabajador ve de lo que ha pedido o registrado (R-16; T-32): todo lo que sigue pendiente y,
// aparte, lo último que le respondieron. Con una sola consulta ordenada por estado y con límite, los
// rechazos (y su motivo) quedaban por fuera apenas había suficientes aprobados.
import "server-only";
import { leerTodas } from "./caja";

/**
 * Las pendientes (por páginas) y después las resueltas que traiga `resueltas`, ya ordenadas y con su
 * límite. Se leen en ese orden: la que se responde entre las dos lecturas sale en ambas, y se deja la
 * resuelta.
 */
export async function pendientesYResueltas<T extends { id: string }>(
  pendientes: Parameters<typeof leerTodas<T>>[0],
  resueltas: () => PromiseLike<{ data: T[] | null; error: unknown }>,
  que: string,
): Promise<T[]> {
  const sinResponder = await leerTodas<T>(pendientes, que);
  const { data, error } = await resueltas();
  if (error || !data) throw new Error(`No se pudieron leer ${que}`, { cause: error });
  const ids = new Set(data.map((f) => f.id));
  return [...sinResponder.filter((f) => !ids.has(f.id)), ...data];
}
