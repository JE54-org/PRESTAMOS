/**
 * Ficha del cliente (R-01, R-04, R-05; T-07d): sus datos, de quién es y sus préstamos con el saldo
 * del ciclo vigente, el estado y la próxima cuota. Funciones puras, pesos enteros, fechas
 * AAAA-MM-DD. Las cuentas son las de la pantalla de abonar (`prestamoParaAbonar`): el saldo cuenta
 * todos los abonos guardados y la mora se mide a la fecha de hoy en Colombia.
 */

import { estadoPrestamo, type Abono } from "./cartera";
import type { Cuota, Frecuencia } from "./prestamo";
import { esUuid } from "./uuid";

/** ¿Tiene forma de id de cliente? Si no, la ficha dice "no encontrado" sin preguntarle a la base. */
export function esIdCliente(texto: string): boolean {
  return esUuid(texto);
}

export type EstadoGuardado = "activo" | "pagado" | "anulado";

/** Un préstamo como llega de la base, ya en números y solo con su ciclo vigente. */
export interface PrestamoDelCliente {
  id: string;
  ciclo: number;
  estado: EstadoGuardado;
  capital: number;
  total: number;
  meses: number;
  frecuencia: Frecuencia;
  /** Tasa del cliente, en centésimas de punto. */
  tasa: number;
  /** Desembolso del ciclo vigente (el de la última renovación, si la hubo). */
  desembolso: string;
  /** Trabajador del préstamo, o null si es del dueño. */
  trabajador: { nombre: string; activo: boolean } | null;
  cuotas: Cuota[];
  abonos: Abono[];
}

/** Lo que muestra la ficha de cada préstamo. */
export interface PrestamoDeFicha {
  id: string;
  ciclo: number;
  estado: EstadoGuardado;
  capital: number;
  total: number;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  desembolso: string;
  trabajador: string | null;
  /** Lo que falta del ciclo vigente (0 si está pagado o anulado). */
  saldo: number;
  /** Lo que falta de las cuotas vencidas a hoy. */
  vencido: number;
  diasAtraso: number;
  /** Primera cuota sin cubrir (puede estar vencida): su vencimiento y lo que falta de ella. */
  proxima: { vence: string; falta: number } | null;
  /** Se le puede registrar un abono: activo y con saldo. */
  puedeAbonar: boolean;
  /** Se puede renovar: activo, con saldo y, si es de un trabajador, que siga activo (T-04). */
  puedeRenovar: boolean;
}

/** El estado de un préstamo a la fecha `hoy`, para la ficha. */
export function prestamoDeFicha(p: PrestamoDelCliente, hoy: string): PrestamoDeFicha {
  const base = {
    id: p.id,
    ciclo: p.ciclo,
    estado: p.estado,
    capital: p.capital,
    total: p.total,
    meses: p.meses,
    frecuencia: p.frecuencia,
    tasa: p.tasa,
    desembolso: p.desembolso,
    trabajador: p.trabajador?.nombre ?? null,
  };
  // Un préstamo anulado no se cobra: no tiene saldo ni cuotas por pagar.
  if (p.estado === "anulado") {
    return {
      ...base,
      saldo: 0,
      vencido: 0,
      diasAtraso: 0,
      proxima: null,
      puedeAbonar: false,
      puedeRenovar: false,
    };
  }
  const estado = estadoPrestamo(p.cuotas, p.abonos, "9999-12-31");
  const aHoy = estadoPrestamo(p.cuotas, p.abonos, hoy);
  const proxima = estado.cuotas.find((c) => c.pendiente > 0);
  const conSaldo = p.estado === "activo" && estado.saldo > 0;
  return {
    ...base,
    total: estado.total,
    saldo: estado.saldo,
    vencido: aHoy.vencido,
    diasAtraso: aHoy.diasAtraso,
    proxima: proxima ? { vence: proxima.vence, falta: proxima.pendiente } : null,
    puedeAbonar: conSaldo,
    puedeRenovar: conSaldo && (p.trabajador === null || p.trabajador.activo),
  };
}

const ORDEN_ESTADO: Record<EstadoGuardado, number> = { activo: 0, pagado: 1, anulado: 2 };

/** Activos primero, luego pagados y anulados; dentro de cada grupo, el desembolso más reciente primero. */
export function ordenarPrestamos(lista: readonly PrestamoDeFicha[]): PrestamoDeFicha[] {
  return [...lista].sort(
    (a, b) =>
      ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] ||
      (a.desembolso === b.desembolso ? 0 : a.desembolso < b.desembolso ? 1 : -1),
  );
}

/** Lo que el cliente debe en todos sus préstamos activos. */
export function saldoDelCliente(prestamos: readonly PrestamoDeFicha[]): number {
  return prestamos.reduce((suma, p) => suma + (p.estado === "activo" ? p.saldo : 0), 0);
}

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

/** Texto corto del estado: "Al día", "En mora · 3 días", "Pagado" o "Anulado". */
export function textoEstado(p: PrestamoDeFicha): string {
  if (p.estado === "anulado") return "Anulado";
  if (p.estado === "pagado") return "Pagado";
  if (p.saldo === 0) return "Sin saldo";
  return p.vencido > 0 ? `En mora · ${dias(p.diasAtraso)}` : "Al día";
}

/**
 * Por qué no se le da un préstamo a un cliente de un trabajador inactivo: `crear_prestamo` no deja
 * asignar préstamos a un trabajador inactivo. Desde T-25 el cliente se puede pasar a otro dueño.
 */
export function textoTrabajadorInactivo(nombre: string): string {
  return `${nombre} ya no está activo: para darle un préstamo nuevo, pasa el cliente a ti o a otro trabajador en «Cambiar dueño».`;
}

// Cambiar el dueño del cliente (T-25) --------------------------------------------------------------

/**
 * El dueño que llega del navegador: "" = el dueño (el administrador, null) o el id de un trabajador.
 * Cualquier otra cosa no sirve (null en `ok: false`).
 */
export function leerDueno(
  valor: unknown,
): { ok: true; trabajadorId: string | null } | { ok: false } {
  if (valor === "" || valor === null) return { ok: true, trabajadorId: null };
  if (typeof valor === "string" && esUuid(valor)) return { ok: true, trabajadorId: valor };
  return { ok: false };
}

/** "ti" si es el dueño; si no, el nombre del trabajador. */
function quien(nombre: string | null): string {
  return nombre ?? "ti";
}

/**
 * Lo que se confirma antes de cambiar el dueño. Los préstamos que ya tiene no cambian de trabajador:
 * lo que se le debe y lo que ya se le pagó a cada uno se queda como está (decisión del 2026-12-16).
 * `antes` y `despues` son nombres de trabajador, o null si es el dueño.
 */
export function textoConfirmarCambioDueno(
  cliente: string,
  antes: string | null,
  despues: string | null,
): { cambio: string; aviso: string } {
  return {
    cambio: `${cliente} pasa de ${quien(antes)} a ${quien(despues)}.`,
    aviso:
      "Los préstamos que ya tiene no cambian: siguen siendo de quien son hoy, con lo que se le " +
      `debe y lo que ya se le pagó a cada trabajador. Solo los préstamos nuevos serán de ${quien(despues)}.`,
  };
}
