"use server";
// Eliminar un crédito desde la ficha del cliente (R-02, R-14; T-33). Lo que manda el navegador se
// valida aquí y la capa de acceso exige un administrador antes de tocar la base, que compara lo que se
// vio (ciclo, abonado, pagos por aprobar y último evento) con lo que hay antes de borrar.
import { refresh } from "next/cache";
import { validarEliminar } from "@/lib/eliminar-prestamo";
import { eliminarPrestamo } from "@/lib/servidor/eliminar-prestamo";
import { requerirAdministrador } from "@/lib/servidor/sesion";

export type EstadoEliminar =
  | { estado: "inicial" }
  /** `prestamoId`: en qué crédito de la ficha se muestra el error. */
  | { estado: "error"; prestamoId: string; mensaje: string }
  | { estado: "eliminado" };

export async function eliminarPrestamoAccion(
  _anterior: EstadoEliminar,
  formulario: FormData,
): Promise<EstadoEliminar> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const campo = formulario.get("prestamo");
  const prestamoId = typeof campo === "string" ? campo : "";
  const r = validarEliminar(formulario);
  if (!r.ok) return { estado: "error", prestamoId, mensaje: r.error };

  const eliminado = await eliminarPrestamo(r.valor);
  if (!eliminado.ok) {
    return {
      estado: "error",
      prestamoId,
      mensaje:
        eliminado.mensaje ?? "No se pudo eliminar el crédito. Intenta de nuevo en un momento.",
    };
  }
  // Vuelve a calcular la ficha: el crédito ya no sale y cambia lo que debe el cliente.
  refresh();
  return { estado: "eliminado" };
}
