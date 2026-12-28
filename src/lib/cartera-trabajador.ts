/**
 * Cartera del trabajador en su área (R-16). Función pura, pesos enteros, fechas AAAA-MM-DD.
 *
 * Reglas (ver Docs/decisiones.md, T-14a):
 * - Recibe solo los préstamos activos del trabajador, cada uno con las cuotas y los abonos de su
 *   ciclo vigente (la base ya filtra lo que no es suyo).
 * - De cada préstamo: saldo, lo vencido, los días de atraso y la próxima cuota sin cubrir.
 * - Su ganancia es el interés del trabajador de esos préstamos; la ya cobrada es la parte de lo
 *   abonado que no es del dueño (misma proporción de la caja, `parteDelDueno`).
 */

import { estadoPrestamo, type Abono } from "./cartera";
import type { Cuota } from "./prestamo";
import { parteDelDueno } from "./reparto";

export interface PrestamoTrabajador {
  id: string;
  cliente: { nombre: string; telefono: string; barrio: string };
  /** Id del cliente si hoy es suyo (puede pedir corregir sus datos); null si pasó a otro dueño. */
  clienteId: string | null;
  /** Interés del préstamo que es del trabajador. */
  interesTrabajador: number;
  /** Cuotas del ciclo vigente. */
  cuotas: Cuota[];
  /** Abonos del ciclo vigente. */
  abonos: Abono[];
}

export interface FilaCarteraTrabajador {
  prestamoId: string;
  cliente: PrestamoTrabajador["cliente"];
  clienteId: string | null;
  total: number;
  saldo: number;
  vencido: number;
  diasAtraso: number;
  /** La primera cuota con algo pendiente; null si el préstamo está pagado. */
  proximaCuota: { numero: number; vence: string; pendiente: number } | null;
}

export interface CarteraTrabajador {
  filas: FilaCarteraTrabajador[];
  /** Lo que le deben sus clientes (cuotas completas). */
  porCobrar: number;
  /** Lo vencido sin cubrir de todos sus préstamos. */
  vencido: number;
  /** Su interés en los préstamos activos. */
  ganancia: number;
  /** La parte de su interés que ya está en lo abonado. */
  gananciaCobrada: number;
}

/**
 * La cartera a la fecha `hoy`: los préstamos en mora primero (más atraso arriba), después por la
 * fecha de la próxima cuota.
 */
export function carteraTrabajador(prestamos: PrestamoTrabajador[], hoy: string): CarteraTrabajador {
  let porCobrar = 0;
  let vencido = 0;
  let ganancia = 0;
  let gananciaCobrada = 0;

  const filas = prestamos.map((p): FilaCarteraTrabajador => {
    const e = estadoPrestamo(p.cuotas, p.abonos, hoy);
    porCobrar += e.saldo;
    vencido += e.vencido;
    ganancia += p.interesTrabajador;
    gananciaCobrada += e.pagado - parteDelDueno(e.pagado, e.total, p.interesTrabajador);
    const proxima = e.cuotas.find((c) => c.pendiente > 0);
    return {
      prestamoId: p.id,
      cliente: p.cliente,
      clienteId: p.clienteId,
      total: e.total,
      saldo: e.saldo,
      vencido: e.vencido,
      diasAtraso: e.diasAtraso,
      proximaCuota: proxima
        ? { numero: proxima.numero, vence: proxima.vence, pendiente: proxima.pendiente }
        : null,
    };
  });

  filas.sort((a, b) => {
    if (a.diasAtraso !== b.diasAtraso) return b.diasAtraso - a.diasAtraso;
    const va = a.proximaCuota?.vence ?? "9999-12-31";
    const vb = b.proximaCuota?.vence ?? "9999-12-31";
    return va < vb ? -1 : va > vb ? 1 : a.cliente.nombre.localeCompare(b.cliente.nombre, "es");
  });

  return { filas, porCobrar, vencido, ganancia, gananciaCobrada };
}
