"use server";
// Lo que el trabajador pide cambiar y lo que cancela (R-16; T-32). Nada cambia hasta que el dueño
// aprueba. Lo que manda el navegador se valida otra vez aquí, y la capa de acceso exige un trabajador
// con sesión antes de tocar la base, que revisa todo con el préstamo o el cliente bloqueado.
import { refresh } from "next/cache";
import { leerFormularioAnulacion, validarAnulacion } from "@/lib/abono";
import {
  esOrigen,
  validarCorreccion,
  validarPedidoRenovacion,
  type EstadoCambio,
} from "@/lib/cambio-trabajador";
import { leerFormularioCliente } from "@/lib/cliente";
import { leerFormularioRenovacion } from "@/lib/renovacion";
import {
  cancelarSolicitud,
  leerMiCliente,
  leerMiPrestamoParaRenovar,
  pedirAnulacion,
  pedirCorreccion,
  pedirRenovacion,
  type ResultadoPedir,
} from "@/lib/servidor/solicitudes-cambio";
import { requerirTrabajador } from "@/lib/servidor/sesion";
import { esUuid } from "@/lib/uuid";

function texto(formulario: FormData, campo: string): string {
  const v = formulario.get(campo);
  return typeof v === "string" ? v : "";
}

const conMensaje = (mensaje: string): EstadoCambio => ({ estado: "error", errores: {}, mensaje });

function comoEstado(r: ResultadoPedir, noDisponible: string): EstadoCambio {
  if (!r.ok) {
    return conMensaje(
      r.motivo === "no-disponible"
        ? noDisponible
        : (r.mensaje ?? "No se pudo enviar la solicitud. Intenta de nuevo en un momento."),
    );
  }
  refresh();
  return { estado: "listo" };
}

const PRESTAMO_NO = "Ese préstamo no está disponible para renovar. Vuelve a Mis clientes.";
const CLIENTE_NO = "Ese cliente no está disponible. Vuelve a Mis clientes.";

export async function pedirRenovacionAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirTrabajador();
  const entrada = leerFormularioRenovacion(formulario);
  // El saldo y los límites salen de la base, no del navegador.
  const { hoy, prestamo } = await leerMiPrestamoParaRenovar(entrada.prestamo.trim());
  if (!prestamo) return conMensaje(PRESTAMO_NO);
  const r = validarPedidoRenovacion(entrada, texto(formulario, "nota"), {
    saldo: prestamo.saldo,
    hoy,
    limite: prestamo.limite,
  });
  if (!r.ok) return { estado: "error", errores: r.errores, mensaje: r.errores.prestamo };
  return comoEstado(await pedirRenovacion(r.valor.renovacion, r.valor.nota), PRESTAMO_NO);
}

export async function pedirCorreccionAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  await requerirTrabajador();
  const cliente = await leerMiCliente(texto(formulario, "cliente"));
  if (!cliente) return conMensaje(CLIENTE_NO);
  const r = validarCorreccion(
    leerFormularioCliente(formulario),
    texto(formulario, "nota"),
    cliente,
  );
  if (!r.ok) return { estado: "error", errores: r.errores, mensaje: r.mensaje };
  return comoEstado(await pedirCorreccion(cliente.id, r.valor.datos, r.valor.nota), CLIENTE_NO);
}

export async function pedirAnulacionAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  await requerirTrabajador();
  const r = validarAnulacion(leerFormularioAnulacion(formulario));
  if (!r.ok) return { estado: "error", errores: { motivo: r.error } };
  return comoEstado(
    await pedirAnulacion(r.abonoId, r.motivo),
    "Ese pago no está disponible. Recarga la página.",
  );
}

/** Cancela un crédito pedido, un pago registrado o un cambio que sigue pendiente. */
export async function cancelarSolicitudAccion(
  _anterior: EstadoCambio,
  formulario: FormData,
): Promise<EstadoCambio> {
  await requerirTrabajador();
  const falla = "No se pudo cancelar. Recarga la página e intenta de nuevo.";
  const origen = texto(formulario, "origen");
  const id = texto(formulario, "id");
  if (!esOrigen(origen) || !esUuid(id)) return conMensaje(falla);
  const r = await cancelarSolicitud(origen, id);
  if (!r.ok) return conMensaje(r.mensaje ?? falla);
  refresh();
  return { estado: "listo" };
}
