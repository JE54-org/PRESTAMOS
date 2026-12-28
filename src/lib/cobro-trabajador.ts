/**
 * Pagos que registra el trabajador y que el dueño aprueba (R-16, R-04; T-14b). Funciones puras: se
 * validan en el navegador y otra vez en el servidor; la base repite todo con el préstamo bloqueado
 * (supabase/migrations/20261222120000_pagos_trabajador.sql).
 *
 * Reglas (Docs/decisiones.md, 2026-12-11 y 2026-12-22):
 * - El trabajador registra el pago de un préstamo vigente suyo: valor en pesos enteros, fecha (no
 *   futura ni antes del desembolso del ciclo vigente) y nota opcional. Queda pendiente: no baja el
 *   saldo, no entra a la caja y el cliente no lo ve.
 * - No se registra más que el saldo del ciclo vigente menos los pagos pendientes de ese préstamo.
 * - Cuadre: "cobrado" es lo aprobado más lo pendiente; lo rechazado se muestra aparte y no cuenta
 *   (el trabajador lo registra de nuevo corregido, y así no se cuenta dos veces). Un pago aprobado
 *   cuyo abono se anuló después también va aparte (T-32): ese dinero ya no está en el préstamo.
 */

import { leerFechaIso } from "./fechas";
import { ErrorPrestamo, formatearPesos, leerPesos } from "./prestamo";
import { esUuid } from "./uuid";

export type EstadoCobro = "pendiente" | "aprobado" | "rechazado";

/** Largo máximo de la nota y del motivo del rechazo (la base tiene el mismo). */
export const TEXTO_COBRO_MAXIMO = 300;

// Préstamos a los que el trabajador les puede registrar un pago -----------------------------------

/** Lo que llega de la base de cada préstamo activo del trabajador (solo el ciclo vigente). */
export interface PrestamoParaCobro {
  id: string;
  cliente: string;
  barrio: string | null;
  /** Desembolso del ciclo vigente (AAAA-MM-DD): el pago no puede ser de antes. */
  desembolso: string;
  /** Suma de las cuotas del ciclo vigente. */
  total: number;
  /** Suma de los abonos guardados del ciclo vigente. */
  abonado: number;
  /** Suma de sus pagos pendientes de aprobar en el ciclo vigente. */
  pendiente: number;
}

export interface OpcionCobro {
  id: string;
  cliente: string;
  barrio: string | null;
  desembolso: string;
  /** Saldo del ciclo vigente (sin contar lo pendiente). */
  saldo: number;
  pendiente: number;
  /** Lo máximo que se puede registrar: saldo − pendiente (nunca negativo). */
  tope: number;
}

/** Lo máximo que se puede registrar en un préstamo: su saldo menos lo que ya espera aprobación. */
export function topeDelCobro(saldo: number, pendiente: number): number {
  return Math.max(0, saldo - pendiente);
}

/** Los préstamos con su saldo y su tope, por nombre del cliente. Los ya pagados no salen. */
export function opcionesDeCobro(prestamos: PrestamoParaCobro[]): OpcionCobro[] {
  return prestamos
    .map((p) => {
      const saldo = Math.max(0, p.total - p.abonado);
      return {
        id: p.id,
        cliente: p.cliente,
        barrio: p.barrio,
        desembolso: p.desembolso,
        saldo,
        pendiente: p.pendiente,
        tope: topeDelCobro(saldo, p.pendiente),
      };
    })
    .filter((o) => o.saldo > 0)
    .sort((a, b) => a.cliente.localeCompare(b.cliente, "es"));
}

// Formulario del pago ---------------------------------------------------------------------------

export interface FormularioCobro {
  prestamo: string;
  monto: string;
  fecha: string;
  nota: string;
}

export type CampoCobro = keyof FormularioCobro;
export type ErroresCobro = Partial<Record<CampoCobro, string>>;

export const CAMPOS_COBRO: readonly CampoCobro[] = ["prestamo", "monto", "fecha", "nota"];

export interface CobroNuevo {
  prestamoId: string;
  valor: number;
  fecha: string;
  nota: string | null;
}

export type ResultadoCobro = { ok: true; valor: CobroNuevo } | { ok: false; errores: ErroresCobro };

/**
 * Valida el pago antes de guardarlo. `prestamo` (su tope y su desembolso), si se conoce, da el error
 * al momento; la base lo revisa otra vez con el préstamo bloqueado.
 */
export function validarCobro(
  entrada: FormularioCobro,
  {
    hoy,
    prestamo,
  }: { hoy: string; prestamo?: Pick<OpcionCobro, "tope" | "desembolso" | "pendiente"> },
): ResultadoCobro {
  const errores: ErroresCobro = {};
  const prestamoId = entrada.prestamo.trim();
  if (!esUuid(prestamoId)) errores.prestamo = "Elige el cliente que pagó.";

  let valor = 0;
  if (entrada.monto.trim() === "") {
    errores.monto = "Escribe cuánto pagó.";
  } else {
    try {
      valor = leerPesos(entrada.monto);
      if (valor <= 0) errores.monto = "El pago debe ser mayor que cero.";
      else if (prestamo && valor > prestamo.tope) {
        errores.monto =
          prestamo.pendiente > 0
            ? `Pasa de lo que falta por cobrar (${formatearPesos(prestamo.tope)}, contando lo que está por aprobar).`
            : `Pasa del saldo (${formatearPesos(prestamo.tope)}).`;
      }
    } catch (e) {
      if (!(e instanceof ErrorPrestamo)) throw e;
      errores.monto = e.message;
    }
  }

  const fecha = entrada.fecha.trim();
  if (!leerFechaIso(fecha)) errores.fecha = "Escribe la fecha del pago.";
  else if (fecha > hoy) errores.fecha = "La fecha del pago no puede ser después de hoy.";
  else if (prestamo && fecha < prestamo.desembolso) {
    errores.fecha = "La fecha del pago no puede ser antes del desembolso.";
  }

  const nota = entrada.nota.trim();
  if (nota.length > TEXTO_COBRO_MAXIMO) {
    errores.nota = `La nota tiene máximo ${TEXTO_COBRO_MAXIMO} letras.`;
  }

  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { prestamoId, valor, fecha, nota: nota === "" ? null : nota } };
}

function texto(formulario: FormData, campo: string): string {
  const v = formulario.get(campo);
  return typeof v === "string" ? v : "";
}

export function leerFormularioCobro(formulario: FormData): FormularioCobro {
  return {
    prestamo: texto(formulario, "prestamo"),
    monto: texto(formulario, "monto"),
    fecha: texto(formulario, "fecha"),
    nota: texto(formulario, "nota"),
  };
}

/** Valida el motivo del rechazo: obligatorio y de máximo TEXTO_COBRO_MAXIMO letras. */
export function validarMotivoCobro(
  motivo: string,
): { ok: true; valor: string } | { ok: false; error: string } {
  const limpio = motivo.trim();
  if (limpio === "") return { ok: false, error: "Escribe por qué rechazas el pago." };
  if (limpio.length > TEXTO_COBRO_MAXIMO) {
    return { ok: false, error: `El motivo tiene máximo ${TEXTO_COBRO_MAXIMO} letras.` };
  }
  return { ok: true, valor: limpio };
}

// Revisión de un pago pendiente (lado del dueño) ------------------------------------------------

/** Cómo está hoy el préstamo de un pago pendiente. */
export interface EstadoPrestamoDelCobro {
  /** "activo", "pagado" o "anulado". */
  estado: string;
  ciclo: number;
  saldo: number;
}

/**
 * Por qué un pago pendiente ya no se puede aprobar (el préstamo cambió desde que se registró), o
 * null si se puede. La base hace la misma revisión al aprobar; esto solo avisa antes.
 */
export function avisoDelCobro(
  cobro: { valor: number; ciclo: number },
  prestamo: EstadoPrestamoDelCobro,
): string | null {
  if (prestamo.estado !== "activo") {
    return "El préstamo ya no está activo: este pago no se puede aprobar. Recházalo con el motivo.";
  }
  if (prestamo.ciclo !== cobro.ciclo) {
    return "El préstamo se renovó después de este pago: recházalo y pídele al trabajador que lo registre de nuevo.";
  }
  if (cobro.valor > prestamo.saldo) {
    return `El saldo del préstamo ahora es ${formatearPesos(prestamo.saldo)}, menos que este pago: no se puede aprobar.`;
  }
  return null;
}

// Cuadre por trabajador -------------------------------------------------------------------------

/** Una fila de la vista `cuadre_cobros`. */
export interface FilaCuadre {
  trabajadorId: string;
  estado: EstadoCobro;
  cantidad: number;
  valor: number;
  /** Aprobados cuyo abono se anuló después. */
  anulado: boolean;
}

export interface CuadreCobros {
  /** Lo que el trabajador dice que cobró y sigue en pie: aprobado + pendiente. */
  cobrado: number;
  aprobado: number;
  pendiente: number;
  /** Aparte: no cuenta en lo cobrado. */
  rechazado: number;
  /** Aparte: se aprobó y después se anuló su abono. No cuenta en lo aprobado ni en lo cobrado. */
  anulado: number;
  cantidad: Record<EstadoCobro | "anulado", number>;
}

export const CUADRE_VACIO: CuadreCobros = {
  cobrado: 0,
  aprobado: 0,
  pendiente: 0,
  rechazado: 0,
  anulado: 0,
  cantidad: { pendiente: 0, aprobado: 0, rechazado: 0, anulado: 0 },
};

/** El cuadre de cada trabajador a partir de las filas de la vista (sin filas, no aparece). */
export function cuadresPorTrabajador(filas: FilaCuadre[]): Map<string, CuadreCobros> {
  const cuadres = new Map<string, CuadreCobros>();
  for (const f of filas) {
    const c = cuadres.get(f.trabajadorId) ?? {
      ...CUADRE_VACIO,
      cantidad: { ...CUADRE_VACIO.cantidad },
    };
    const grupo = f.anulado ? "anulado" : f.estado;
    c[grupo] += f.valor;
    c.cantidad[grupo] += f.cantidad;
    c.cobrado = c.aprobado + c.pendiente;
    cuadres.set(f.trabajadorId, c);
  }
  return cuadres;
}

// Aviso de pendientes en todas las pantallas del dueño -----------------------------------------

/**
 * El texto de la franja de pendientes, o null si no hay nada por aprobar. `cambios`: renovaciones,
 * datos de clientes y pagos por anular que pidieron los trabajadores (T-32).
 */
export function textoPendientes(
  solicitudes: number,
  cobros: number,
  cambios: number,
): string | null {
  const partes: string[] = [];
  if (solicitudes > 0) {
    partes.push(
      solicitudes === 1 ? "1 solicitud de crédito" : `${solicitudes} solicitudes de crédito`,
    );
  }
  // Solo lo primero que se nombra dice de quién es.
  const deQuien = () => (partes.length > 0 ? "" : " de trabajadores");
  if (cobros > 0) partes.push(`${cobros === 1 ? "1 pago" : `${cobros} pagos`}${deQuien()}`);
  if (cambios > 0) partes.push(`${cambios === 1 ? "1 cambio" : `${cambios} cambios`}${deQuien()}`);
  if (partes.length === 0) return null;
  const ultima = partes.pop();
  const lista = partes.length === 0 ? ultima : `${partes.join(", ")} y ${ultima}`;
  return `Tienes ${lista} por aprobar`;
}
