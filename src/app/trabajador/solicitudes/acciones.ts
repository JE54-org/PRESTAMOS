"use server";
// Solicitud de crédito del trabajador (R-16). Lo que manda el navegador se valida otra vez aquí, y la
// capa de acceso exige un trabajador con sesión antes de tocar la base.
import { refresh } from "next/cache";
import { fechaEnColombia } from "@/lib/prestamo";
import { crearSolicitud } from "@/lib/servidor/area-trabajador";
import { requerirTrabajador } from "@/lib/servidor/sesion";
import { leerFormularioSolicitud, validarSolicitud, type ErroresSolicitud } from "@/lib/solicitud";

export type EstadoSolicitar =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresSolicitud; mensaje?: string }
  /** `vez` distingue un envío del siguiente (el formulario se limpia con cada uno). */
  | { estado: "enviada"; vez: number };

export async function solicitarCreditoAccion(
  anterior: EstadoSolicitar,
  formulario: FormData,
): Promise<EstadoSolicitar> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirTrabajador();
  const r = validarSolicitud(leerFormularioSolicitud(formulario), fechaEnColombia(new Date()));
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = await crearSolicitud(r.valor);
  if (!guardado.ok) {
    return guardado.motivo === "cliente-no-disponible"
      ? {
          estado: "error",
          errores: { cliente: "Ese cliente no está disponible. Elige otro o recarga la página." },
        }
      : {
          estado: "error",
          errores: {},
          mensaje: "No se pudo enviar la solicitud. Intenta de nuevo en un momento.",
        };
  }
  refresh();
  return { estado: "enviada", vez: anterior.estado === "enviada" ? anterior.vez + 1 : 1 };
}
