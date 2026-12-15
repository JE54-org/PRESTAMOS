/**
 * Renovar un préstamo (R-06, T-04). Lógica pura: valida el formulario y calcula el ciclo nuevo con
 * el motor. La base vuelve a revisar y a calcular todo con el préstamo bloqueado
 * (supabase/migrations/20261215120000_renovacion.sql).
 *
 * Reglas del responsable (Docs/decisiones.md, 2026-12-15):
 * - Solo se renueva un préstamo activo con saldo; uno pagado es un préstamo nuevo.
 * - Siempre se entrega dinero nuevo (> 0). Capital nuevo = saldo + entregado.
 * - La renovación es de hoy; plazo, frecuencia y tasa se eligen otra vez (se proponen los de ahora).
 * - Un préstamo de un trabajador sigue siendo suyo, con la tasa del cliente y la del dueño. Su
 *   interés que el cliente no había pagado pasa al ciclo nuevo como suyo (T-24).
 */

import { MOTIVO_MAXIMO, MOTIVO_MINIMO } from "./abono";
import { validarPrestamo, type ErroresPrestamo, type PrestamoNuevo } from "./nuevo-prestamo";
import { ErrorPrestamo, formatearPesos, leerPesos, type Frecuencia } from "./prestamo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** ¿Tiene forma de id de préstamo? (antes de preguntarle a la base). */
export function esIdPrestamo(texto: string): boolean {
  return UUID.test(texto);
}

/** Lo que muestra la pantalla de renovar de un préstamo activo (su ciclo vigente). */
export interface PrestamoParaRenovar {
  id: string;
  ciclo: number;
  cliente: { nombre: string; cedula: string; barrio: string };
  /** Trabajador dueño del préstamo, o null si es del dueño. */
  trabajador: { id: string; nombre: string; activo: boolean } | null;
  /** Saldo del ciclo vigente (todo lo que falta pagar). */
  saldo: number;
  /**
   * Interés del trabajador que el cliente no ha pagado en el ciclo vigente: al renovar pasa al
   * préstamo nuevo como suyo (T-24). 0 si el préstamo es del dueño.
   */
  interesTrabajadorPendiente: number;
  meses: number;
  frecuencia: Frecuencia;
  /** Tasa del cliente, en centésimas de punto. */
  tasa: number;
  /** Tasa del dueño en un préstamo de un trabajador; null si es del dueño. */
  tasaDueno: number | null;
  desembolso: string;
  /** La renovación que se puede deshacer (la del ciclo vigente, sin abonos), o null. */
  deshacer: { fecha: string; entregado: number; saldoAnterior: number } | null;
}

export interface FormularioRenovacion {
  prestamo: string;
  entregado: string;
  meses: string;
  frecuencia: string;
  tasa: string;
  tasaDueno: string;
}

export type CampoRenovacion = Exclude<keyof FormularioRenovacion, "prestamo">;
export type ErroresRenovacion = Partial<Record<CampoRenovacion | "prestamo", string>>;

export const CAMPOS_RENOVACION: readonly CampoRenovacion[] = [
  "entregado",
  "meses",
  "frecuencia",
  "tasa",
  "tasaDueno",
];

export interface RenovacionNueva {
  prestamoId: string;
  entregado: number;
  /** Saldo que se vio al renovar: la base lo compara con el de ese momento. */
  saldo: number;
  /** Préstamo del ciclo nuevo (capital = saldo + entregado), calculado con el motor. */
  prestamo: PrestamoNuevo;
}

export type ResultadoRenovacion =
  { ok: true; valor: RenovacionNueva } | { ok: false; errores: ErroresRenovacion };

/** Tasa en centésimas a texto para el campo ("10", "7.5"). */
function textoTasa(tasa: number): string {
  return String(tasa / 100);
}

/** El formulario empieza con el plazo, la frecuencia y las tasas del préstamo de ahora. */
export function formularioInicial(p: PrestamoParaRenovar): FormularioRenovacion {
  return {
    prestamo: p.id,
    entregado: "",
    meses: String(p.meses),
    frecuencia: p.frecuencia,
    tasa: textoTasa(p.tasa),
    tasaDueno: p.tasaDueno === null ? "" : textoTasa(p.tasaDueno),
  };
}

/**
 * Valida la renovación y calcula el ciclo nuevo. `saldo` es el del ciclo vigente y `hoy` la fecha
 * de hoy en Colombia (AAAA-MM-DD), que es la del desembolso de la renovación.
 */
export function validarRenovacion(
  entrada: FormularioRenovacion,
  { saldo, hoy, trabajadorId }: { saldo: number; hoy: string; trabajadorId: string | null },
): ResultadoRenovacion {
  const errores: ErroresRenovacion = {};
  const prestamoId = entrada.prestamo.trim();
  if (!UUID.test(prestamoId)) errores.prestamo = "No se encontró el préstamo.";
  if (!(Number.isSafeInteger(saldo) && saldo > 0)) {
    errores.prestamo = "Este préstamo ya está pagado: hazle un préstamo nuevo.";
  }

  let entregado = 0;
  if (entrada.entregado.trim() === "") {
    errores.entregado = "Escribe cuánto dinero nuevo le entregas.";
  } else {
    try {
      entregado = leerPesos(entrada.entregado);
      if (entregado <= 0) errores.entregado = "Para renovar hay que entregarle dinero nuevo.";
    } catch (e) {
      if (!(e instanceof ErrorPrestamo)) throw e;
      errores.entregado = e.message;
    }
  }

  // El ciclo nuevo es un préstamo de `saldo + entregado` desde hoy: se valida y calcula como uno.
  const capital = saldo + entregado;
  const r = validarPrestamo(
    {
      // Con lo entregado mal escrito se valida igual el resto, con un monto cualquiera.
      monto: errores.entregado || errores.prestamo ? "1000000" : String(capital),
      meses: entrada.meses,
      frecuencia: entrada.frecuencia,
      tasa: entrada.tasa,
      desembolso: hoy,
      trabajador: trabajadorId ?? "",
      tasaDueno: entrada.tasaDueno,
    },
    hoy,
  );
  // Si lo entregado ya tiene error, el monto de prueba no cuenta: se dejan los demás campos.
  if (!r.ok) {
    for (const [campo, error] of Object.entries(erroresDelPrestamo(r.errores, capital))) {
      const c = campo as keyof ErroresRenovacion;
      errores[c] ??= error;
    }
  }

  if (Object.keys(errores).length > 0 || !r.ok) return { ok: false, errores };
  return { ok: true, valor: { prestamoId, entregado, saldo, prestamo: r.valor } };
}

/** Los errores del préstamo nuevo, en los campos de la renovación (el monto es lo entregado). */
function erroresDelPrestamo(e: ErroresPrestamo, capital: number): ErroresRenovacion {
  const errores: ErroresRenovacion = {};
  if (e.monto) {
    errores.entregado = e.monto.startsWith("El monto máximo")
      ? `Con lo que debe, el préstamo quedaría en ${formatearPesos(capital)}: ${e.monto.charAt(0).toLowerCase()}${e.monto.slice(1)}`
      : e.monto;
  }
  if (e.meses) errores.meses = e.meses;
  if (e.frecuencia) errores.frecuencia = e.frecuencia;
  if (e.tasa) errores.tasa = e.tasa;
  if (e.tasaDueno) errores.tasaDueno = e.tasaDueno;
  if (e.trabajador || e.desembolso) errores.prestamo = "No se pudo leer el préstamo.";
  return errores;
}

function texto(formulario: FormData, campo: string): string {
  const v = formulario.get(campo);
  return typeof v === "string" ? v : "";
}

export function leerFormularioRenovacion(formulario: FormData): FormularioRenovacion {
  return {
    prestamo: texto(formulario, "prestamo"),
    entregado: texto(formulario, "entregado"),
    meses: texto(formulario, "meses"),
    frecuencia: texto(formulario, "frecuencia"),
    tasa: texto(formulario, "tasa"),
    tasaDueno: texto(formulario, "tasaDueno"),
  };
}

/** El saldo que vio la pantalla (campo oculto); 0 si no es un entero de pesos. */
export function leerSaldoVisto(formulario: FormData): number {
  const v = texto(formulario, "saldo").trim();
  return /^\d{1,15}$/.test(v) ? Number(v) : 0;
}

/** Valida deshacer una renovación: el préstamo y un motivo de 3 a 200 letras (como anular un abono). */
export function validarDeshacer(entrada: {
  prestamo: string;
  motivo: string;
}): { ok: true; prestamoId: string; motivo: string } | { ok: false; error: string } {
  const prestamoId = entrada.prestamo.trim();
  if (!UUID.test(prestamoId)) return { ok: false, error: "No se encontró el préstamo." };
  const motivo = entrada.motivo.trim();
  if (motivo.length < MOTIVO_MINIMO || motivo.length > MOTIVO_MAXIMO) {
    return {
      ok: false,
      error: `Escribe por qué la deshaces (de ${MOTIVO_MINIMO} a ${MOTIVO_MAXIMO} letras).`,
    };
  }
  return { ok: true, prestamoId, motivo };
}

export function leerFormularioDeshacer(formulario: FormData): { prestamo: string; motivo: string } {
  return { prestamo: texto(formulario, "prestamo"), motivo: texto(formulario, "motivo") };
}
