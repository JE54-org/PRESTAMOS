"use server";
// Pago de un cliente que registra el trabajador (R-16, T-14b). Lo que manda el navegador se valida
// otra vez aquí, y la capa de acceso exige un trabajador con sesión antes de tocar la base, que
// revisa el tope y la fecha con el préstamo bloqueado.
import { refresh } from "next/cache";
import { leerFormularioCobro, validarCobro, type ErroresCobro } from "@/lib/cobro-trabajador";
import { fechaEnColombia } from "@/lib/prestamo";
import { registrarCobro } from "@/lib/servidor/cobros-trabajador";
import { requerirTrabajador } from "@/lib/servidor/sesion";

export type EstadoRegistrarPago =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresCobro; mensaje?: string }
  /** `vez` distingue un envío del siguiente (el formulario se limpia con cada uno). */
  | { estado: "registrado"; vez: number };

export async function registrarPagoAccion(
  anterior: EstadoRegistrarPago,
  formulario: FormData,
): Promise<EstadoRegistrarPago> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirTrabajador();
  const r = validarCobro(leerFormularioCobro(formulario), { hoy: fechaEnColombia(new Date()) });
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = await registrarCobro(r.valor);
  if (!guardado.ok) {
    if (guardado.motivo === "prestamo-no-disponible") {
      return {
        estado: "error",
        errores: { prestamo: "Ese préstamo no está disponible. Recarga la página." },
      };
    }
    return {
      estado: "error",
      errores: {},
      mensaje: guardado.mensaje ?? "No se pudo registrar el pago. Intenta de nuevo en un momento.",
    };
  }
  refresh();
  return { estado: "registrado", vez: anterior.estado === "registrado" ? anterior.vez + 1 : 1 };
}
