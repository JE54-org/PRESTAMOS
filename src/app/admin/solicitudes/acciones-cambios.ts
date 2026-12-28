"use server";
// Aprobar o rechazar los cambios que piden los trabajadores (R-16; T-32): renovar, corregir los datos de
// un cliente y anular un pago. Lo que manda el navegador se valida otra vez aquí, y la capa de acceso
// exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import type { EstadoCambio } from "@/lib/cambio-trabajador";
import { leerFormularioRenovacion, leerSaldoVisto, validarRenovacion } from "@/lib/renovacion";
import { leerPrestamoParaRenovar } from "@/lib/servidor/renovaciones";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import {
  aprobarAnulacion,
  aprobarCorreccion,
  aprobarRenovacionPedida,
  rechazarCambio,
  type ResultadoResolverCambio,
} from "@/lib/servidor/solicitudes-cambio";
import { validarMotivo } from "@/lib/solicitud";
import { esUuid } from "@/lib/uuid";

const FALLA = "No se pudo guardar. Intenta de nuevo en un momento.";

const conMensaje = (mensaje: string): EstadoCambio => ({ estado: "error", errores: {}, mensaje });

function leerId(formulario: FormData): string | null {
  const id = formulario.get("solicitud");
  return typeof id === "string" && esUuid(id) ? id : null;
}

function comoEstado(r: ResultadoResolverCambio): EstadoCambio {
  if (!r.ok) {
    return conMensaje(
      r.motivo === "ya-resuelta"
        ? "Esta solicitud ya fue resuelta o la cancelaron. Recarga la página."
        : (r.mensaje ?? FALLA),
    );
  }
  // Vuelve a leer esta pantalla, el aviso de pendientes y el contador del menú.
  refresh();
  return { estado: "listo" };
}

export async function aprobarRenovacionAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const id = leerId(formulario);
  if (!id) return conMensaje(FALLA);
  const entrada = leerFormularioRenovacion(formulario);
  // El trabajador y los límites salen de la base. El préstamo que se renueva es el de la solicitud (lo
  // pone la función de la base); el saldo es el que se vio, y la base lo compara con el de ahora.
  const { hoy, prestamo } = await leerPrestamoParaRenovar(entrada.prestamo.trim());
  if (!prestamo) return conMensaje("El préstamo ya no está activo. Recarga la página.");
  const r = validarRenovacion(entrada, {
    saldo: leerSaldoVisto(formulario),
    hoy,
    limite: prestamo.limite,
    trabajadorId: prestamo.trabajador?.id ?? null,
  });
  if (!r.ok) return { estado: "error", errores: r.errores, mensaje: r.errores.prestamo };
  return comoEstado(await aprobarRenovacionPedida(id, r.valor));
}

export async function aprobarCorreccionAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  await requerirAdministrador();
  const id = leerId(formulario);
  return id ? comoEstado(await aprobarCorreccion(id)) : conMensaje(FALLA);
}

export async function aprobarAnulacionAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  await requerirAdministrador();
  const id = leerId(formulario);
  return id ? comoEstado(await aprobarAnulacion(id)) : conMensaje(FALLA);
}

export async function rechazarCambioAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  await requerirAdministrador();
  const id = leerId(formulario);
  if (!id) return conMensaje(FALLA);
  const motivo = formulario.get("motivo");
  const m = validarMotivo(typeof motivo === "string" ? motivo : "");
  if (!m.ok) return { estado: "error", errores: { motivo: m.error } };
  return comoEstado(await rechazarCambio(id, m.valor));
}
