/**
 * Renovar un préstamo (R-06, T-04). Lógica pura: valida el formulario y calcula el ciclo nuevo con
 * el motor. La base vuelve a revisar y a calcular todo con el préstamo bloqueado
 * (supabase/migrations/20261224140000_renovar_con_fecha.sql).
 *
 * Reglas del responsable (Docs/decisiones.md, 2026-12-15 y 2026-12-24):
 * - Solo se renueva un préstamo activo con saldo; uno pagado es un préstamo nuevo.
 * - Siempre se entrega dinero nuevo (> 0). Capital nuevo = saldo + entregado.
 * - Plazo, frecuencia y tasa se eligen otra vez (se proponen los de ahora).
 * - La fecha se elige (T-31): hoy o antes, pero no antes del desembolso del ciclo vigente ni de su
 *   último abono. De ella salen el desembolso, las cuotas y el día en que el dinero sale de la caja.
 * - La renovación vigente sin abonos se corrige (T-31) con las mismas reglas, contra el ciclo anterior.
 * - Un préstamo de un trabajador sigue siendo suyo, con la tasa del cliente y la del dueño. Su
 *   interés que el cliente no había pagado pasa al ciclo nuevo como suyo (T-24).
 */

import { MOTIVO_MAXIMO, MOTIVO_MINIMO } from "./abono";
import { validarPrestamo, type ErroresPrestamo, type PrestamoNuevo } from "./nuevo-prestamo";
import { leerFechaIso } from "./fechas";
import { ErrorPrestamo, formatearPesos, leerPesos, type Frecuencia } from "./prestamo";
import { fechaLarga } from "./resumen";
import { esUuid } from "./uuid";

/** ¿Tiene forma de id de préstamo? (antes de preguntarle a la base). */
export function esIdPrestamo(texto: string): boolean {
  return esUuid(texto);
}

/** El día más antiguo que se acepta para renovar un ciclo, y qué lo limita. */
export interface LimiteFecha {
  desde: string;
  motivo: "desembolso" | "abono";
}

/** El límite de un ciclo: su último abono o, si no tiene, su desembolso. */
export function limiteDeFecha(desembolso: string, fechasAbonos: readonly string[]): LimiteFecha {
  const ultimo = fechasAbonos.reduce((a, b) => (b > a ? b : a), "");
  return ultimo > desembolso
    ? { desde: ultimo, motivo: "abono" }
    : { desde: desembolso, motivo: "desembolso" };
}

/** El error de la fecha de una renovación, o null si sirve. La base repite la regla. */
export function errorFechaRenovacion(
  fecha: string,
  hoy: string,
  limite: LimiteFecha,
): string | null {
  if (!leerFechaIso(fecha)) return "Elige la fecha de la renovación.";
  if (fecha > hoy) return "La renovación no puede ser después de hoy.";
  if (fecha < limite.desde) {
    const que = limite.motivo === "abono" ? "del último abono" : "del desembolso del préstamo";
    return `La renovación no puede ser antes ${que} (${fechaLarga(limite.desde)}).`;
  }
  return null;
}

/**
 * Qué le hace a la caja una renovación con fecha pasada. Como en la vista `ciclos_caja`, el dinero sale
 * de la caja solo desde el día en que abrió (`inicio`, su primer ingreso; null si no hay ninguno). Al
 * corregir cuenta también la fecha que estaba guardada: ese día deja de tener lo entregado antes.
 */
export function efectoEnCaja({
  fecha,
  guardada,
  hoy,
  inicio,
}: {
  fecha: string;
  guardada?: string;
  hoy: string;
  inicio: string | null;
}): {
  /** Primer día pasado cuyos cierres pueden cambiar, o null si no cambia ninguno. */
  cambiaDesde: string | null;
  /** La fecha elegida es pasada y de antes de la caja: el dinero no sale de ella. */
  fueraDeCaja: boolean;
} {
  const enCaja = (dia: string) => inicio !== null && dia >= inicio;
  const cambian = [fecha, guardada ?? fecha].filter((dia) => dia < hoy && enCaja(dia)).sort();
  return { cambiaDesde: cambian[0] ?? null, fueraDeCaja: fecha < hoy && !enCaja(fecha) };
}

/**
 * El aviso (sin bloquear) de lo que una fecha pasada le hace a la caja, o null si no hay nada que
 * avisar. Si la caja no se pudo leer (`caja` null) no se sabe si ya estaba abierta, y el texto lo dice.
 */
export function avisoFechaCaja({
  caja,
  ...fechas
}: {
  caja: { inicio: string | null } | null;
  fecha: string;
  guardada?: string;
  hoy: string;
}): string | null {
  // Sin leer la caja se toma como abierta desde siempre ("").
  const inicio = caja ? caja.inicio : "";
  const { cambiaDesde, fueraDeCaja } = efectoEnCaja({ ...fechas, inicio });
  const partes = [
    fueraDeCaja &&
      (inicio === null
        ? "La caja todavía no tiene ingresos: este dinero no sale de ella."
        : `La caja empezó el ${fechaLarga(inicio)}, después de esta fecha: este dinero no sale de ella.`),
    cambiaDesde &&
      `${caja ? "Pueden" : "Si la caja ya estaba abierta, pueden"} cambiar los cierres de caja que ya viste desde el ${fechaLarga(cambiaDesde)}.`,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(" ") : null;
}

/** La renovación del ciclo vigente, con lo guardado y los límites del ciclo anterior para corregirla. */
export interface UltimaRenovacion {
  /** Id de su evento: dice cuál versión se vio (cada corrección crea otro). */
  eventoId: number;
  fecha: string;
  entregado: number;
  saldoAnterior: number;
  /** Límite de la fecha al corregirla: el del ciclo anterior. */
  limite: LimiteFecha;
  /** Interés del trabajador que pasó del ciclo anterior a este (T-24). */
  interesTrabajadorArrastrado: number;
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
  /** El día más antiguo en que se puede renovar el ciclo vigente. */
  limite: LimiteFecha;
  /** La renovación que se puede deshacer o corregir (la del ciclo vigente, sin abonos), o null. */
  deshacer: UltimaRenovacion | null;
}

export interface FormularioRenovacion {
  prestamo: string;
  entregado: string;
  /** Día de la renovación, AAAA-MM-DD. */
  fecha: string;
  meses: string;
  frecuencia: string;
  tasa: string;
  tasaDueno: string;
}

export type CampoRenovacion = Exclude<keyof FormularioRenovacion, "prestamo">;
export type ErroresRenovacion = Partial<Record<CampoRenovacion | "prestamo", string>>;

export const CAMPOS_RENOVACION: readonly CampoRenovacion[] = [
  "entregado",
  "fecha",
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

/** Para renovar: el plazo, la frecuencia y las tasas del préstamo de ahora, con fecha de hoy. */
export function formularioInicial(p: PrestamoParaRenovar, hoy: string): FormularioRenovacion {
  return {
    prestamo: p.id,
    entregado: "",
    fecha: hoy,
    meses: String(p.meses),
    frecuencia: p.frecuencia,
    tasa: textoTasa(p.tasa),
    tasaDueno: p.tasaDueno === null ? "" : textoTasa(p.tasaDueno),
  };
}

/** Para corregir: lo que quedó guardado (el ciclo vigente ya es el de la renovación). */
export function formularioCorreccion(
  p: PrestamoParaRenovar,
  ultima: UltimaRenovacion,
): FormularioRenovacion {
  return {
    ...formularioInicial(p, ultima.fecha),
    entregado: new Intl.NumberFormat("es-CO").format(ultima.entregado),
  };
}

/**
 * Valida la renovación y calcula el ciclo nuevo desde la fecha elegida. `saldo` y `limite` son los
 * del ciclo que se renueva (al corregir, el anterior) y `hoy` es la fecha de hoy en Colombia
 * (AAAA-MM-DD).
 */
export function validarRenovacion(
  entrada: FormularioRenovacion,
  {
    saldo,
    hoy,
    limite,
    trabajadorId,
  }: { saldo: number; hoy: string; limite: LimiteFecha; trabajadorId: string | null },
): ResultadoRenovacion {
  const errores: ErroresRenovacion = {};
  const prestamoId = entrada.prestamo.trim();
  if (!esUuid(prestamoId)) errores.prestamo = "No se encontró el préstamo.";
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

  const fecha = entrada.fecha.trim();
  const errorFecha = errorFechaRenovacion(fecha, hoy, limite);
  if (errorFecha) errores.fecha = errorFecha;

  // El ciclo nuevo es un préstamo de `saldo + entregado` desde la fecha elegida: se valida y calcula
  // como uno. La fecha ya se revisó con los límites del ciclo; va también como "hoy" para que no se
  // le aplique el tope de 12 meses atrás, que es solo de los préstamos nuevos.
  const desembolso = errorFecha ? hoy : fecha;
  const capital = saldo + entregado;
  const r = validarPrestamo(
    {
      // Con lo entregado mal escrito se valida igual el resto, con un monto cualquiera.
      monto: errores.entregado || errores.prestamo ? "1000000" : String(capital),
      meses: entrada.meses,
      frecuencia: entrada.frecuencia,
      tasa: entrada.tasa,
      desembolso,
      trabajador: trabajadorId ?? "",
      tasaDueno: entrada.tasaDueno,
    },
    desembolso,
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
    fecha: texto(formulario, "fecha"),
    meses: texto(formulario, "meses"),
    frecuencia: texto(formulario, "frecuencia"),
    tasa: texto(formulario, "tasa"),
    tasaDueno: texto(formulario, "tasaDueno"),
  };
}

function enteroVisto(formulario: FormData, campo: string): number {
  const v = texto(formulario, campo).trim();
  return /^\d{1,15}$/.test(v) ? Number(v) : 0;
}

/** Lo del préstamo con lo que se hizo la cuenta que se confirma. */
export interface BaseDeRenovacion {
  saldo: number;
  ciclo: number;
  limite: LimiteFecha;
}

/**
 * ¿Cambió el préstamo desde que se revisó la renovación? La página se puede volver a leer sola con la
 * confirmación abierta: lo que se confirma tiene que ser lo que se guarda.
 */
export function cambioDesdeLaRevision(visto: BaseDeRenovacion, ahora: BaseDeRenovacion): boolean {
  return (
    visto.saldo !== ahora.saldo ||
    visto.ciclo !== ahora.ciclo ||
    visto.limite.desde !== ahora.limite.desde ||
    visto.limite.motivo !== ahora.limite.motivo
  );
}

export const AVISO_REVISAR_OTRA_VEZ =
  "El préstamo cambió mientras lo revisabas. Mira las cifras de ahora y revísalo otra vez.";

/** El saldo que vio la pantalla (campo oculto); 0 si no es un entero de pesos. */
export function leerSaldoVisto(formulario: FormData): number {
  return enteroVisto(formulario, "saldo");
}

/** El evento de la renovación que se corrige, como lo vio la pantalla (campo oculto); 0 si no sirve. */
export function leerEventoVisto(formulario: FormData): number {
  return enteroVisto(formulario, "evento");
}

/** Valida deshacer una renovación: el préstamo y un motivo de 3 a 200 letras (como anular un abono). */
export function validarDeshacer(entrada: {
  prestamo: string;
  motivo: string;
}): { ok: true; prestamoId: string; motivo: string } | { ok: false; error: string } {
  const prestamoId = entrada.prestamo.trim();
  if (!esUuid(prestamoId)) return { ok: false, error: "No se encontró el préstamo." };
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
