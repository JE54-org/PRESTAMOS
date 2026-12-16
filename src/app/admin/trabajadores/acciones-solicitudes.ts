"use server";
// Aprobar o rechazar las solicitudes de crédito de los trabajadores (R-16). Lo que manda el navegador
// se valida otra vez aquí, y la capa de acceso exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import { leerFormularioPrestamo, type ErroresPrestamo } from "@/lib/nuevo-prestamo";
import { fechaEnColombia } from "@/lib/prestamo";
import {
  aprobarSolicitud,
  fechaDeSolicitudPendiente,
  rechazarSolicitud,
  type MotivoFallaSolicitud,
} from "@/lib/servidor/solicitudes";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import { validarAprobacion, validarMotivo } from "@/lib/solicitud";
import { esIdTrabajador } from "@/lib/trabajador";

export type EstadoResolver =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresPrestamo & { motivo?: string }; mensaje?: string }
  | { estado: "resuelta"; aprobada: boolean };

const MENSAJES: Record<MotivoFallaSolicitud, string> = {
  "ya-resuelta": "Esta solicitud ya fue resuelta. Recarga la página.",
  "cedula-repetida":
    "La cédula del cliente nuevo ya está registrada. Recházala y pídele al trabajador que la pida para ese cliente.",
  "trabajador-no-disponible": "El trabajador ya no está activo: no se le pueden dar préstamos.",
  "fecha-invalida":
    "La fecha de la transferencia no es válida: no puede ser futura ni antes de la solicitud.",
  "cliente-de-otro":
    "Este cliente ya no es de ese trabajador (le cambiaron el dueño): rechaza la solicitud.",
  falla: "No se pudo guardar. Intenta de nuevo en un momento.",
};

function leerId(formulario: FormData): string | null {
  const id = formulario.get("solicitud");
  // Mismo formato (uuid) que los trabajadores.
  return typeof id === "string" && esIdTrabajador(id) ? id : null;
}

export async function aprobarSolicitudAccion(
  _anterior: EstadoResolver,
  formulario: FormData,
): Promise<EstadoResolver> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const id = leerId(formulario);
  if (!id) return { estado: "error", errores: {}, mensaje: MENSAJES.falla };
  const fechaSolicitud = await fechaDeSolicitudPendiente(id);
  if (!fechaSolicitud) return { estado: "error", errores: {}, mensaje: MENSAJES["ya-resuelta"] };

  const r = validarAprobacion(
    leerFormularioPrestamo(formulario),
    fechaEnColombia(new Date()),
    fechaSolicitud,
  );
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = await aprobarSolicitud(id, r.valor);
  if (!guardado.ok) return { estado: "error", errores: {}, mensaje: MENSAJES[guardado.motivo] };
  // Vuelve a leer esta pantalla, el aviso de pendientes y la caja.
  refresh();
  return { estado: "resuelta", aprobada: true };
}

export async function rechazarSolicitudAccion(
  _anterior: EstadoResolver,
  formulario: FormData,
): Promise<EstadoResolver> {
  await requerirAdministrador();
  const id = leerId(formulario);
  if (!id) return { estado: "error", errores: {}, mensaje: MENSAJES.falla };
  const textoMotivo = formulario.get("motivo");
  const m = validarMotivo(typeof textoMotivo === "string" ? textoMotivo : "");
  if (!m.ok) return { estado: "error", errores: { motivo: m.error } };

  const guardado = await rechazarSolicitud(id, m.valor);
  if (!guardado.ok) return { estado: "error", errores: {}, mensaje: MENSAJES[guardado.motivo] };
  refresh();
  return { estado: "resuelta", aprobada: false };
}
