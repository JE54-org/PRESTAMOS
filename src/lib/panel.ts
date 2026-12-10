/**
 * Resumen del panel principal (R-09, T-15). Función pura, pesos enteros, fechas AAAA-MM-DD.
 *
 * Reglas (ver Docs/decisiones.md, 2026-12-09):
 * - Recibe solo los préstamos activos, cada uno con las cuotas y los abonos de su ciclo vigente
 *   (mezclar ciclos haría que abonos de una renovación anterior pagaran cuotas de la nueva).
 * - Deudores: clientes con saldo (al menos un préstamo activo sin pagar), clientes en mora (al
 *   menos una cuota vencida sin cubrir) con el valor vencido de todos sus préstamos, y préstamos
 *   activos (los que recibe, igual que la caja).
 * - Próximos a vencer: las alertas de cobro de T-11 (`alertasDeCobro`) y los préstamos con saldo
 *   cuya última cuota vence entre hoy y los próximos `DIAS_POR_TERMINAR` días (para ofrecer
 *   renovación). Si la última cuota ya venció, el préstamo está en mora y sale en los atrasados.
 */

import { estadoPrestamo, diasEntre, type Abono } from "./cartera";
import { alertasDeCobro, type AlertasCobro, type ClienteCobro } from "./cobros";
import { sumarDiasIso } from "./fechas";
import { ErrorPrestamo, type Cuota } from "./prestamo";

/** Días hacia adelante para "préstamos que terminan" (criterio del agente, 2026-12-09). */
export const DIAS_POR_TERMINAR = 7;

export interface PrestamoPanel {
  id: string;
  clienteId: string;
  cliente: ClienteCobro;
  /** Cuotas del ciclo vigente. */
  cuotas: Cuota[];
  /** Abonos del ciclo vigente. */
  abonos: Abono[];
}

export interface Deudores {
  /** Personas con al menos un préstamo activo sin pagar. */
  clientesConSaldo: number;
  /** Personas con al menos una cuota vencida sin cubrir. */
  clientesEnMora: number;
  /** Lo que falta de las cuotas vencidas, de todos los préstamos. */
  valorVencido: number;
  prestamosActivos: number;
}

export interface PrestamoPorTerminar {
  prestamoId: string;
  cliente: ClienteCobro;
  /** Vencimiento de la última cuota. */
  vence: string;
  /** Días desde hoy hasta ese vencimiento (0 = hoy). */
  dias: number;
  saldo: number;
}

export interface ResumenPanel {
  deudores: Deudores;
  alertas: AlertasCobro;
  porTerminar: PrestamoPorTerminar[];
}

/** Resumen del panel a la fecha `hoy` (AAAA-MM-DD, hora de Colombia). */
export function resumenPanel(
  prestamos: PrestamoPanel[],
  hoy: string,
  diasPorTerminar = DIAS_POR_TERMINAR,
): ResumenPanel {
  if (!Number.isSafeInteger(diasPorTerminar) || diasPorTerminar < 0) {
    throw new ErrorPrestamo("Los días hacia adelante deben ser un entero desde cero.");
  }
  const limite = sumarDiasIso(hoy, diasPorTerminar);
  if (!limite) throw new ErrorPrestamo("La fecha de hoy no es válida (AAAA-MM-DD).");

  const conSaldo = new Set<string>();
  const enMora = new Set<string>();
  let valorVencido = 0;
  const porTerminar: PrestamoPorTerminar[] = [];

  for (const p of prestamos) {
    const estado = estadoPrestamo(p.cuotas, p.abonos, hoy);
    if (estado.saldo === 0) continue;
    conSaldo.add(p.clienteId);
    if (estado.cuotasVencidas > 0) {
      enMora.add(p.clienteId);
      valorVencido += estado.vencido;
    }
    const ultima = estado.cuotas.at(-1);
    if (ultima && ultima.vence >= hoy && ultima.vence <= limite) {
      porTerminar.push({
        prestamoId: p.id,
        cliente: p.cliente,
        vence: ultima.vence,
        dias: diasEntre(hoy, ultima.vence),
        saldo: estado.saldo,
      });
    }
  }

  porTerminar.sort(
    (a, b) =>
      a.vence.localeCompare(b.vence) || a.cliente.nombre.localeCompare(b.cliente.nombre, "es"),
  );

  return {
    deudores: {
      clientesConSaldo: conSaldo.size,
      clientesEnMora: enMora.size,
      valorVencido,
      prestamosActivos: prestamos.length,
    },
    alertas: alertasDeCobro(prestamos, hoy),
    porTerminar,
  };
}
