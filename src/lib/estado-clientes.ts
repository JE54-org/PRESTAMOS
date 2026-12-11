/**
 * Estado de cada cliente para la lista de clientes y sus filtros (R-01, R-09; T-20). Función
 * pura, pesos enteros, fechas AAAA-MM-DD.
 *
 * Usa las mismas reglas que "Quién te debe" del panel (`resumenPanel` en ./panel.ts), para que al
 * tocar una cifra del panel la lista muestre esa misma cantidad de clientes:
 * - Deben: al menos un préstamo activo con saldo.
 * - En mora: al menos un préstamo con saldo y una cuota vencida sin cubrir.
 * - Con préstamo: al menos un préstamo activo (el panel cuenta préstamos; aquí, sus clientes).
 * Recibe solo los préstamos activos con las cuotas y los abonos de su ciclo vigente.
 */

import { estadoPrestamo } from "./cartera";
import type { PrestamoPanel } from "./panel";

export type FiltroEstado = "todos" | "deben" | "mora" | "activos";

export const FILTROS_ESTADO: readonly FiltroEstado[] = ["todos", "deben", "mora", "activos"];

/** El filtro que llega en la dirección (`?estado=`); cualquier otra cosa es "todos". */
export function leerFiltroEstado(valor: unknown): FiltroEstado {
  return typeof valor === "string" && (FILTROS_ESTADO as readonly string[]).includes(valor)
    ? (valor as FiltroEstado)
    : "todos";
}

export interface EstadoCliente {
  /** Préstamos activos del cliente (con o sin saldo). */
  prestamosActivos: number;
  /** Saldo de todos sus préstamos activos. */
  saldo: number;
  /** Lo que falta de las cuotas vencidas, de todos sus préstamos. */
  vencido: number;
  /** Atraso de la cuota vencida más antigua entre sus préstamos; 0 si está al día. */
  diasAtraso: number;
  /** Préstamos con saldo, en el orden recibido: el botón Abonar lleva a uno de ellos. */
  prestamosConSaldo: string[];
}

/** El estado de cada cliente con préstamos activos, por id de cliente. */
export function estadoDeClientes(
  prestamos: readonly PrestamoPanel[],
  hoy: string,
): Record<string, EstadoCliente> {
  const estados: Record<string, EstadoCliente> = {};
  for (const p of prestamos) {
    const e = (estados[p.clienteId] ??= {
      prestamosActivos: 0,
      saldo: 0,
      vencido: 0,
      diasAtraso: 0,
      prestamosConSaldo: [],
    });
    e.prestamosActivos += 1;
    const estado = estadoPrestamo(p.cuotas, p.abonos, hoy);
    if (estado.saldo === 0) continue;
    e.saldo += estado.saldo;
    e.prestamosConSaldo.push(p.id);
    if (estado.cuotasVencidas > 0) {
      e.vencido += estado.vencido;
      e.diasAtraso = Math.max(e.diasAtraso, estado.diasAtraso);
    }
  }
  return estados;
}

/** Si un cliente (sin estado = sin préstamos activos) entra en el filtro. */
export function cumpleFiltro(estado: EstadoCliente | undefined, filtro: FiltroEstado): boolean {
  switch (filtro) {
    case "todos":
      return true;
    case "deben":
      return (estado?.saldo ?? 0) > 0;
    case "mora":
      return (estado?.vencido ?? 0) > 0;
    case "activos":
      return (estado?.prestamosActivos ?? 0) > 0;
  }
}

/** Cuántos de estos clientes entran en cada filtro. */
export function contarPorFiltro(
  clientes: readonly { id: string }[],
  estados: Readonly<Record<string, EstadoCliente>>,
): Record<FiltroEstado, number> {
  const cuenta: Record<FiltroEstado, number> = { todos: 0, deben: 0, mora: 0, activos: 0 };
  for (const c of clientes) {
    for (const f of FILTROS_ESTADO) if (cumpleFiltro(estados[c.id], f)) cuenta[f] += 1;
  }
  return cuenta;
}

/**
 * Adónde lleva "Abonar": al préstamo, si tiene uno solo con saldo; a la búsqueda por su cédula, si
 * tiene varios (allí elige cuál); null si no debe nada.
 */
export function enlaceAbonar(estado: EstadoCliente | undefined, cedula: string): string | null {
  const conSaldo = estado?.prestamosConSaldo ?? [];
  if (conSaldo.length === 0) return null;
  if (conSaldo.length === 1) return `/admin/abonar?prestamo=${encodeURIComponent(conSaldo[0])}`;
  return `/admin/abonar?buscar=${encodeURIComponent(cedula)}`;
}
