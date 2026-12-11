/**
 * Solicitudes de crédito de un trabajador y su aprobación (R-16). Funciones puras: se validan en el
 * navegador y otra vez en el servidor; la base repite los límites.
 *
 * Reglas (ver Docs/decisiones.md, T-14a):
 * - El trabajador pide para un cliente suyo o para uno nuevo (con sus datos completos); el cliente
 *   nuevo solo se crea si el dueño aprueba.
 * - Pide monto, plazo, frecuencia y la tasa del cliente (20 % por defecto). No elige fecha: el
 *   préstamo nace el día en que el dueño aprueba y transfiere, y de ahí salen las cuotas.
 * - Al aprobar, el dueño puede ajustar lo pedido, pone su tasa (10 % por defecto, no mayor que la del
 *   cliente) y la fecha de la transferencia: hoy por defecto, nunca futura ni anterior al día de la
 *   solicitud.
 */

import { validarCliente, type CampoCliente, type DatosCliente } from "./cliente";
import { leerFechaIso } from "./fechas";
import {
  validarPrestamo,
  type ErroresPrestamo,
  type FormularioPrestamo,
  type PrestamoNuevo,
} from "./nuevo-prestamo";
import type { CalculoPrestamo, DatosPrestamo } from "./prestamo";
import { esIdTrabajador } from "./trabajador";

/** Valor del selector de cliente cuando la solicitud es para un cliente nuevo. */
export const CLIENTE_NUEVO = "nuevo";

/** Largo máximo de la nota de la solicitud y del motivo del rechazo (la base tiene el mismo). */
export const TEXTO_MAXIMO = 300;

export interface FormularioSolicitud extends Record<CampoCliente, string> {
  /** Id de un cliente del trabajador, o CLIENTE_NUEVO. */
  cliente: string;
  monto: string;
  meses: string;
  frecuencia: string;
  tasa: string;
  nota: string;
}

export type CampoSolicitud = keyof FormularioSolicitud;

export type ErroresSolicitud = Partial<Record<CampoSolicitud, string>>;

export const CAMPOS_SOLICITUD: readonly CampoSolicitud[] = [
  "cliente",
  "cedula",
  "nombre",
  "telefono",
  "direccion",
  "barrio",
  "monto",
  "meses",
  "frecuencia",
  "tasa",
  "nota",
];

export interface SolicitudNueva {
  /** Cliente del trabajador; null si es nuevo. */
  clienteId: string | null;
  /** Datos del cliente nuevo; null si ya existe. */
  clienteNuevo: DatosCliente | null;
  datos: DatosPrestamo;
  calculo: CalculoPrestamo;
  nota: string | null;
}

export type ResultadoSolicitud =
  { ok: true; valor: SolicitudNueva } | { ok: false; errores: ErroresSolicitud };

/** Texto opcional limpio (espacios repetidos fuera); null si queda vacío. */
function textoOpcional(texto: string): string | null {
  const limpio = texto.trim().replace(/\s+/g, " ");
  return limpio === "" ? null : limpio;
}

/**
 * Valida la solicitud y calcula el préstamo pedido. `hoy` (AAAA-MM-DD, Colombia) solo sirve para
 * reutilizar la validación del préstamo: la fecha real la pone el dueño al aprobar.
 */
export function validarSolicitud(entrada: FormularioSolicitud, hoy: string): ResultadoSolicitud {
  const errores: ErroresSolicitud = {};

  const cliente = entrada.cliente.trim();
  let clienteId: string | null = null;
  let clienteNuevo: DatosCliente | null = null;
  if (cliente === CLIENTE_NUEVO) {
    const r = validarCliente(entrada);
    if (r.ok) clienteNuevo = r.valor;
    else Object.assign(errores, r.errores);
  } else if (esIdTrabajador(cliente)) {
    // Mismo formato (uuid); que el cliente sea del trabajador lo revisa la base.
    clienteId = cliente;
  } else {
    errores.cliente = "Elige el cliente o marca que es nuevo.";
  }

  const prestamo = validarPrestamo(
    {
      monto: entrada.monto,
      meses: entrada.meses,
      frecuencia: entrada.frecuencia,
      tasa: entrada.tasa,
      desembolso: hoy,
    },
    hoy,
  );
  if (!prestamo.ok) {
    const { monto, meses, frecuencia, tasa } = prestamo.errores;
    Object.assign(
      errores,
      Object.fromEntries(Object.entries({ monto, meses, frecuencia, tasa }).filter(([, v]) => v)),
    );
  }

  const nota = textoOpcional(entrada.nota);
  if (nota && nota.length > TEXTO_MAXIMO)
    errores.nota = `La nota tiene máximo ${TEXTO_MAXIMO} letras.`;

  if (!prestamo.ok || Object.keys(errores).length > 0) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      clienteId,
      clienteNuevo,
      datos: prestamo.valor.datos,
      calculo: prestamo.valor.calculo,
      nota,
    },
  };
}

/** Lee el formulario de la solicitud; lo que no sea texto (o falte) cuenta como vacío. */
export function leerFormularioSolicitud(formulario: FormData): FormularioSolicitud {
  const leido = {} as FormularioSolicitud;
  for (const campo of CAMPOS_SOLICITUD) {
    const v = formulario.get(campo);
    leido[campo] = typeof v === "string" ? v : "";
  }
  return leido;
}

/**
 * Valida la aprobación: el préstamo (con el trabajador de la solicitud y la tasa del dueño) y que la
 * fecha de la transferencia no sea anterior al día de la solicitud (`fechaSolicitud`, AAAA-MM-DD).
 */
export function validarAprobacion(
  entrada: FormularioPrestamo,
  hoy: string,
  fechaSolicitud: string,
): { ok: true; valor: PrestamoNuevo } | { ok: false; errores: ErroresPrestamo } {
  const r = validarPrestamo(entrada, hoy);
  const desembolso = entrada.desembolso.trim();
  if (leerFechaIso(desembolso) && leerFechaIso(fechaSolicitud) && desembolso < fechaSolicitud) {
    const errores = r.ok ? {} : r.errores;
    return {
      ok: false,
      errores: {
        ...errores,
        desembolso: "La transferencia no puede ser antes del día de la solicitud.",
      },
    };
  }
  if (r.ok && r.valor.trabajadorId === null) {
    // Una solicitud siempre es de un trabajador: sin él, el préstamo quedaría como del dueño.
    return { ok: false, errores: { trabajador: "Falta el trabajador de la solicitud." } };
  }
  return r;
}

/** Valida el motivo del rechazo: obligatorio y de máximo TEXTO_MAXIMO letras. */
export function validarMotivo(
  texto: string,
): { ok: true; valor: string } | { ok: false; error: string } {
  const motivo = textoOpcional(texto);
  if (!motivo) return { ok: false, error: "Escribe por qué rechazas la solicitud." };
  if (motivo.length > TEXTO_MAXIMO)
    return { ok: false, error: `El motivo tiene máximo ${TEXTO_MAXIMO} letras.` };
  return { ok: true, valor: motivo };
}
