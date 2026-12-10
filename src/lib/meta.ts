/**
 * Metas de capital (R-17). Funciones puras, pesos enteros. Ver Docs/decisiones.md (2026-12-09).
 *
 * - Meta vigente: la de fecha límite más próxima que no haya pasado (hoy cuenta); si todas
 *   pasaron, la última que venció. Si dos vencen el mismo día, la primera de la lista.
 * - Capital reunido = total sin ganancia de la caja (disponible + capital en la calle).
 * - Capital colocado = capital en la calle.
 * - Las dos barras van frente al monto de la meta, entre 0 % y 100 %.
 * - Días que quedan = de hoy a la fecha límite (0 si vence hoy). Por día = lo que falta reunir
 *   repartido en los días que quedan, redondeado hacia arriba; si vence hoy, todo lo que falta.
 * - Una meta no mueve dinero: no toca la caja.
 */

import { leerFechaIso } from "./fechas";
import { ErrorPrestamo, formatearPesos, leerPesos } from "./prestamo";

export interface Meta {
  id: string;
  nombre: string;
  monto: number;
  /** AAAA-MM-DD. */
  fechaLimite: string;
}

/** Las cifras de la caja que mueven una meta (de `ResumenCaja`). */
export interface CapitalActual {
  disponible: number;
  capitalEnCalle: number;
}

export interface AvanceMeta {
  meta: Meta;
  reunido: number;
  colocado: number;
  /** Porcentajes enteros entre 0 y 100, hacia abajo (99,9 % se muestra 99 %). */
  porcentajeReunido: number;
  porcentajeColocado: number;
  faltaReunir: number;
  faltaColocar: number;
  /** Días de hoy a la fecha límite; null si ya venció. */
  diasQuedan: number | null;
  /** Lo que hay que reunir por día para llegar; null si ya se reunió o ya venció. */
  porDia: number | null;
  cumplida: boolean;
  vencida: boolean;
}

const MS_DIA = 86_400_000;

function diasEntre(desde: string, hasta: string): number {
  const a = leerFechaIso(desde);
  const b = leerFechaIso(hasta);
  if (!a || !b) throw new Error(`Fecha inválida: ${!a ? desde : hasta}`);
  return Math.round((b.getTime() - a.getTime()) / MS_DIA);
}

/** La meta que muestra el panel (ver reglas arriba); null si no hay metas. */
export function metaVigente(metas: readonly Meta[], hoy: string): Meta | null {
  let proxima: Meta | null = null;
  let ultima: Meta | null = null;
  for (const m of metas) {
    if (m.fechaLimite >= hoy) {
      if (!proxima || m.fechaLimite < proxima.fechaLimite) proxima = m;
    } else if (!ultima || m.fechaLimite > ultima.fechaLimite) {
      ultima = m;
    }
  }
  return proxima ?? ultima;
}

function porcentaje(parte: number, total: number): number {
  if (parte <= 0) return 0;
  return Math.min(100, Math.floor((parte * 100) / total));
}

/** El avance de una meta con el capital de hoy. */
export function avanceMeta(meta: Meta, capital: CapitalActual, hoy: string): AvanceMeta {
  const reunido = capital.disponible + capital.capitalEnCalle;
  const colocado = capital.capitalEnCalle;
  const faltaReunir = Math.max(0, meta.monto - reunido);
  const faltaColocar = Math.max(0, meta.monto - colocado);
  const dias = diasEntre(hoy, meta.fechaLimite);
  const vencida = dias < 0;
  return {
    meta,
    reunido,
    colocado,
    porcentajeReunido: porcentaje(reunido, meta.monto),
    porcentajeColocado: porcentaje(colocado, meta.monto),
    faltaReunir,
    faltaColocar,
    diasQuedan: vencida ? null : dias,
    porDia: vencida || faltaReunir === 0 ? null : Math.ceil(faltaReunir / Math.max(dias, 1)),
    cumplida: faltaReunir === 0 && faltaColocar === 0,
    vencida,
  };
}

// Formulario ------------------------------------------------------------------------------------

export interface FormularioMeta {
  nombre: string;
  monto: string;
  fechaLimite: string;
}

export type CampoMeta = keyof FormularioMeta;

export type ErroresMeta = Partial<Record<CampoMeta, string>>;

export const CAMPOS_META: readonly CampoMeta[] = ["nombre", "monto", "fechaLimite"];

/** Largo máximo del nombre (la base tiene el mismo límite). */
export const NOMBRE_META_MAXIMO = 60;

/** Tope del monto: protege de un cero de más (la base tiene el mismo límite). */
export const META_MAXIMA = 1_000_000_000;

export type DatosMeta = Omit<Meta, "id">;

export type ResultadoMeta = { ok: true; valor: DatosMeta } | { ok: false; errores: ErroresMeta };

/**
 * Valida una meta. `hoy` es la fecha de hoy en Colombia (AAAA-MM-DD). La fecha límite no puede ser
 * antes de hoy, salvo que sea la misma que ya tenía la meta (`fechaAnterior`, al editar una meta
 * vencida sin cambiarle la fecha), como en la base.
 */
export function validarMeta(
  entrada: FormularioMeta,
  hoy: string,
  fechaAnterior?: string,
): ResultadoMeta {
  const errores: ErroresMeta = {};

  const nombre = entrada.nombre.trim().replace(/\s+/g, " ");
  if (nombre === "") errores.nombre = "Escribe el nombre de la meta.";
  else if (nombre.length > NOMBRE_META_MAXIMO) {
    errores.nombre = `El nombre tiene máximo ${NOMBRE_META_MAXIMO} letras.`;
  }

  let monto = 0;
  if (entrada.monto.trim() === "") {
    errores.monto = "Escribe el monto de la meta.";
  } else {
    try {
      monto = leerPesos(entrada.monto);
      if (monto <= 0) errores.monto = "El monto debe ser mayor que cero.";
      else if (monto > META_MAXIMA) {
        errores.monto = `El monto máximo es ${formatearPesos(META_MAXIMA)}.`;
      }
    } catch (e) {
      if (!(e instanceof ErrorPrestamo)) throw e;
      errores.monto = e.message;
    }
  }

  const fechaLimite = entrada.fechaLimite.trim();
  if (!leerFechaIso(fechaLimite)) errores.fechaLimite = "Elige la fecha límite.";
  else if (fechaLimite < hoy && fechaLimite !== fechaAnterior) {
    errores.fechaLimite = "La fecha límite no puede ser antes de hoy.";
  }

  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { nombre, monto, fechaLimite } };
}

/** Lee el formulario de una meta; lo que no sea texto (o falte) cuenta como vacío. */
export function leerFormularioMeta(formulario: FormData): FormularioMeta {
  const leer = (campo: CampoMeta) => {
    const v = formulario.get(campo);
    return typeof v === "string" ? v : "";
  };
  return { nombre: leer("nombre"), monto: leer("monto"), fechaLimite: leer("fechaLimite") };
}
