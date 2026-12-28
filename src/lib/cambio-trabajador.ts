/**
 * Cambios que pide el trabajador y que el dueño aprueba (R-16; T-32): renovar un préstamo suyo (R-06),
 * corregir los datos de un cliente suyo (R-01) y anular un pago (abono) del ciclo vigente (R-04).
 * Funciones puras: se validan en el navegador y otra vez en el servidor; la base lo repite todo con el
 * préstamo o el cliente bloqueado (supabase/migrations/20261224160000_solicitudes_de_cambio.sql).
 *
 * Reglas (Docs/decisiones.md, 2026-12-24):
 * - Nada cambia hasta que el dueño aprueba. En la renovación puede ajustar todo y pone su tasa; el
 *   trabajador no la ve ni la manda.
 * - Si lo pedido ya no se puede aplicar (el préstamo o el cliente cambió), solo se puede rechazar.
 * - Con pagos por aprobar (o por anular) del préstamo no se aprueba la renovación: primero se responden.
 */

import {
  CAMPOS_CLIENTE,
  formatearTelefono,
  validarCliente,
  type CampoCliente,
  type DatosCliente,
  type ErroresCliente,
} from "./cliente";
import { formatearCedula } from "./ingreso";
import {
  validarRenovacion,
  type ErroresRenovacion,
  type FormularioRenovacion,
  type LimiteFecha,
  type RenovacionNueva,
} from "./renovacion";
import { fechaLarga } from "./resumen";
import { TEXTO_MAXIMO } from "./solicitud";

export type TipoCambio = "renovacion" | "datos_cliente" | "anular_abono";

/** Qué cancela el trabajador: un crédito pedido, un pago registrado o un cambio. */
export type OrigenSolicitud = "credito" | "pago" | "cambio";

export function esOrigen(texto: string): texto is OrigenSolicitud {
  return texto === "credito" || texto === "pago" || texto === "cambio";
}

/**
 * El motivo que pone la base cuando el trabajador cancela (cancelar_solicitud_trabajador). No hay un
 * estado "cancelada": queda rechazada con este motivo.
 */
export const MOTIVO_CANCELADA = "Cancelada por el trabajador";

export function fueCancelada(motivoRechazo: string | null): boolean {
  return motivoRechazo === MOTIVO_CANCELADA;
}

/** Lo que devuelven las acciones de pedir y de aprobar un cambio. */
export type EstadoCambio =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresCambio; mensaje?: string }
  | { estado: "listo" };

export type ErroresCambio = ErroresRenovacion &
  ErroresCliente & {
    nota?: string;
    motivo?: string;
  };

export type AccionCambio = (anterior: EstadoCambio, formulario: FormData) => Promise<EstadoCambio>;

// Pedir --------------------------------------------------------------------------------------------

/** Nota opcional: limpia, null si queda vacía. */
export function leerNota(
  texto: string,
): { ok: true; valor: string | null } | { ok: false; error: string } {
  const limpia = texto.trim();
  if (limpia.length > TEXTO_MAXIMO) {
    return { ok: false, error: `La nota tiene máximo ${TEXTO_MAXIMO} letras.` };
  }
  return { ok: true, valor: limpia === "" ? null : limpia };
}

export type ResultadoPedidoRenovacion =
  | { ok: true; valor: { renovacion: RenovacionNueva; nota: string | null } }
  | { ok: false; errores: ErroresCambio };

/** Valida la renovación que pide el trabajador: las reglas de renovar, sin la tasa del dueño. */
export function validarPedidoRenovacion(
  entrada: FormularioRenovacion,
  textoNota: string,
  prestamo: { saldo: number; hoy: string; limite: LimiteFecha },
): ResultadoPedidoRenovacion {
  const r = validarRenovacion(entrada, { ...prestamo, trabajadorId: null });
  const nota = leerNota(textoNota);
  if (r.ok && nota.ok) return { ok: true, valor: { renovacion: r.valor, nota: nota.valor } };
  return {
    ok: false,
    errores: { ...(r.ok ? {} : r.errores), ...(nota.ok ? {} : { nota: nota.error }) },
  };
}

export type ResultadoCorreccion =
  | { ok: true; valor: { datos: DatosCliente; nota: string | null } }
  | { ok: false; errores: ErroresCambio; mensaje?: string };

/** Valida los datos corregidos (reglas del alta) y que cambie al menos uno. */
export function validarCorreccion(
  entrada: Record<CampoCliente, string>,
  textoNota: string,
  antes: DatosCliente,
): ResultadoCorreccion {
  const r = validarCliente(entrada);
  const nota = leerNota(textoNota);
  if (!r.ok || !nota.ok) {
    return {
      ok: false,
      errores: { ...(r.ok ? {} : r.errores), ...(nota.ok ? {} : { nota: nota.error }) },
    };
  }
  if (cambiosDeDatos(antes, r.valor).length === 0) {
    return { ok: false, errores: {}, mensaje: "No cambiaste ningún dato del cliente." };
  }
  return { ok: true, valor: { datos: r.valor, nota: nota.valor } };
}

// Lo que cambia de un cliente ----------------------------------------------------------------------

export const NOMBRE_DATO: Record<CampoCliente, string> = {
  cedula: "Cédula",
  nombre: "Nombre",
  telefono: "Teléfono",
  direccion: "Dirección",
  barrio: "Barrio",
};

export interface CambioDeDato {
  campo: CampoCliente;
  antes: string;
  despues: string;
}

function comoSeLee(campo: CampoCliente, valor: string): string {
  if (campo === "cedula") return formatearCedula(valor);
  return campo === "telefono" ? formatearTelefono(valor) : valor;
}

/** Solo los datos que cambian, como se leen en pantalla. */
export function cambiosDeDatos(antes: DatosCliente, despues: DatosCliente): CambioDeDato[] {
  return CAMPOS_CLIENTE.filter((c) => antes[c] !== despues[c]).map((campo) => ({
    campo,
    antes: comoSeLee(campo, antes[campo]),
    despues: comoSeLee(campo, despues[campo]),
  }));
}

// Avisos al dueño: por qué no se puede aprobar -------------------------------------------------------

/**
 * Por qué no se puede aprobar. `rechazar`: ya no se podrá nunca, solo queda rechazarla; si es false, se
 * puede después de responder otra cosa. La base hace la misma revisión al aprobar; esto avisa antes.
 */
export interface AvisoCambio {
  texto: string;
  rechazar: boolean;
}

const imposible = (texto: string): AvisoCambio => ({ texto, rechazar: true });

export const AVISO_SIN_PRESTAMO = imposible("No se pudo leer el préstamo de esta solicitud.");

export function avisoRenovacion(
  cicloPedido: number,
  prestamo: {
    estado: string;
    ciclo: number;
    saldo: number;
    trabajadorActivo: boolean;
    pagosPorAprobar: number;
    anulacionesPorResponder: number;
  },
): AvisoCambio | null {
  if (prestamo.estado !== "activo" || prestamo.saldo <= 0) {
    return imposible("El préstamo ya no está activo: no se puede renovar. Rechaza la solicitud.");
  }
  if (prestamo.ciclo !== cicloPedido) {
    return imposible("El préstamo ya se renovó después de esta solicitud: recházala.");
  }
  if (!prestamo.trabajadorActivo) {
    return imposible("El trabajador no está activo: no se le renuevan préstamos.");
  }
  if (prestamo.pagosPorAprobar > 0) {
    return {
      texto:
        "Este préstamo tiene pagos por aprobar. Apruébalos o recházalos primero: así no se cuenta como deuda algo que ya pagó.",
      rechazar: false,
    };
  }
  if (prestamo.anulacionesPorResponder > 0) {
    return {
      texto: "También te pidieron anular un pago de este préstamo. Responde eso primero.",
      rechazar: false,
    };
  }
  return null;
}

export function avisoDatos(estado: {
  /** ¿El cliente sigue siendo del trabajador que pidió el cambio? */
  esSuyo: boolean;
  /** Los datos que había al pedirlo y los de ahora. */
  antes: DatosCliente;
  ahora: DatosCliente;
  /** ¿Otro cliente ya tiene la cédula pedida? */
  cedulaRepetida: boolean;
}): AvisoCambio | null {
  if (!estado.esSuyo) {
    return imposible("Este cliente ya no es de ese trabajador: rechaza la solicitud.");
  }
  if (cambiosDeDatos(estado.antes, estado.ahora).length > 0) {
    return imposible(
      "Los datos del cliente cambiaron después de esta solicitud: recházala y pídele al trabajador que la haga de nuevo.",
    );
  }
  if (estado.cedulaRepetida) {
    return imposible("Ya hay otro cliente con esa cédula: rechaza la solicitud.");
  }
  return null;
}

export function avisoAnulacion(
  cicloPedido: number,
  estado: { existe: boolean; estadoPrestamo: string; ciclo: number },
): AvisoCambio | null {
  if (!estado.existe) return imposible("Ese pago ya se anuló: rechaza la solicitud.");
  if (estado.estadoPrestamo === "anulado") {
    return imposible("El préstamo está anulado: sus pagos no se cambian. Rechaza la solicitud.");
  }
  if (estado.ciclo !== cicloPedido) {
    return imposible(
      "El préstamo se renovó después de esta solicitud: ese pago ya no se puede anular. Recházala.",
    );
  }
  return null;
}

/**
 * Qué le pasa a la caja al anular un pago, o null si no se pudo leer. Un pago de antes de que abriera la
 * caja nunca contó en ella.
 */
export function textoAnularEnCaja(
  caja: { inicio: string | null } | null,
  fechaPago: string,
): string | null {
  if (caja === null) return null;
  if (caja.inicio === null) return "La caja no cambia: todavía no tiene ingresos.";
  if (fechaPago < caja.inicio) {
    return `La caja no cambia: empezó el ${fechaLarga(caja.inicio)}, después de ese pago.`;
  }
  return "Ese dinero sale de la caja.";
}
