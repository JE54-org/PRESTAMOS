/**
 * Motor de cálculo de préstamos (R-02, R-03).
 *
 * Funciones puras, sin base de datos ni interfaz. Todos los montos son pesos colombianos
 * enteros (COP, sin decimales). La tasa se expresa en centésimas de punto porcentual
 * (10 % mensual = 1000) para no usar decimales en los cálculos.
 *
 * Reglas del responsable (ver Docs/decisiones.md):
 * - Interés simple sobre el capital: total = capital × (1 + tasa × meses).
 * - Plazo en medios meses (1, 1,5, 2 … 12; T-29, decisión del 2026-12-22); con cuota mensual, solo
 *   meses enteros. El interés es proporcional: 1,5 meses = 1,5 veces el interés de un mes.
 * - Cuotas por mes: semanal 4, quincenal 2, mensual 1 (1,5 meses = 6 semanales o 3 quincenales).
 * - La cuota se redondea hacia arriba a la centena y la última cuota ajusta la diferencia.
 * - Primera cuota un periodo después del desembolso; quincenal = cada 15 días;
 *   mensual = mismo día del mes, ajustado al último día si el mes es más corto.
 */

import { leerFechaIso } from "./fechas";

export type Frecuencia = "semanal" | "quincenal" | "mensual";

export const FRECUENCIAS: readonly Frecuencia[] = ["semanal", "quincenal", "mensual"];

export const CUOTAS_POR_MES: Readonly<Record<Frecuencia, number>> = {
  semanal: 4,
  quincenal: 2,
  mensual: 1,
};

/** Tasa mensual por defecto: 10 % (en centésimas de punto). */
export const TASA_POR_DEFECTO = 1000;

/** Monto máximo de un préstamo en pesos (decisión del responsable). */
export const MONTO_MAXIMO = 10_000_000;

/** Plazo máximo de un préstamo en meses (decisión del responsable). */
export const PLAZO_MAXIMO = 12;

/** Las cuotas se redondean hacia arriba a este múltiplo (la centena). */
export const REDONDEO_CUOTA = 100;

/** El plazo va en pasos de medio mes (T-29); con cuota mensual, en meses enteros. */
export const PASO_PLAZO = 0.5;

export interface DatosPrestamo {
  /** Monto prestado en pesos enteros (> 0). */
  capital: number;
  /** Plazo en meses, en medios meses (1, 1,5 … 12); entero si la frecuencia es mensual. */
  meses: number;
  frecuencia: Frecuencia;
  /** Tasa mensual en centésimas de punto porcentual (10 % = 1000). Entero ≥ 0. */
  tasa: number;
}

export interface CalculoPrestamo {
  capital: number;
  interes: number;
  total: number;
  numeroCuotas: number;
  /** Valor de las cuotas 1 a n−1. */
  valorCuota: number;
  /** Valor de la última cuota (ajusta la diferencia del redondeo). */
  ultimaCuota: number;
}

export interface Cuota {
  numero: number;
  /** Fecha de vencimiento en formato AAAA-MM-DD. */
  vence: string;
  valor: number;
}

/** Error de datos de entrada del préstamo; el mensaje se puede mostrar al usuario. */
export class ErrorPrestamo extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorPrestamo";
  }
}

function validar({ capital, meses, frecuencia, tasa }: DatosPrestamo): void {
  if (!Number.isSafeInteger(capital) || capital <= 0) {
    throw new ErrorPrestamo("El monto debe ser un número entero de pesos mayor que cero.");
  }
  if (capital > MONTO_MAXIMO) {
    throw new ErrorPrestamo(`El monto máximo es ${formatearPesos(MONTO_MAXIMO)}.`);
  }
  if (!esPlazoValido(meses)) {
    throw new ErrorPrestamo(MENSAJE_PLAZO);
  }
  if (!FRECUENCIAS.includes(frecuencia)) {
    throw new ErrorPrestamo("La frecuencia debe ser semanal, quincenal o mensual.");
  }
  if (frecuencia === "mensual" && !Number.isInteger(meses)) {
    throw new ErrorPrestamo(MENSAJE_PLAZO_MENSUAL);
  }
  if (!Number.isSafeInteger(tasa) || tasa < 0) {
    throw new ErrorPrestamo("La tasa debe ser un valor válido y no negativo.");
  }
  // La tasa no tiene tope de negocio: se protege la exactitud del cálculo en pesos enteros. Se
  // cuenta en medios meses para que el producto sea entero (la base usa la misma regla).
  if (!Number.isSafeInteger(capital * tasa * mediosMeses(meses))) {
    throw new ErrorPrestamo("La tasa es demasiado alta para calcular el préstamo.");
  }
}

export const MENSAJE_PLAZO = `El plazo es de 1 a ${PLAZO_MAXIMO} meses, en meses enteros o medios meses (p. ej. 1,5).`;

export const MENSAJE_PLAZO_MENSUAL =
  "Con cuota mensual el plazo va en meses enteros: elige otro plazo o pago semanal o quincenal.";

/** El plazo es de 1 a 12 meses en pasos de medio mes (sin mirar la frecuencia). */
export function esPlazoValido(meses: number): boolean {
  return Number.isInteger(meses * 2) && meses >= 1 && meses <= PLAZO_MAXIMO;
}

/** El plazo sirve con esa frecuencia: con cuota mensual, solo meses enteros. */
export function plazoSirve(meses: number, frecuencia: Frecuencia): boolean {
  return esPlazoValido(meses) && (frecuencia !== "mensual" || Number.isInteger(meses));
}

/** Plazos que se pueden elegir con una frecuencia: 1, 1,5 … 12 (mensual: 1, 2 … 12). */
export function plazosPara(frecuencia: Frecuencia): number[] {
  const paso = frecuencia === "mensual" ? 1 : PASO_PLAZO;
  return Array.from({ length: (PLAZO_MAXIMO - 1) / paso + 1 }, (_, i) => 1 + i * paso);
}

/** El plazo en medios meses (1,5 meses = 3): entero para todo plazo válido. */
export function mediosMeses(meses: number): number {
  return meses * 2;
}

/**
 * `round(n / d)` para enteros n ≥ 0 y d > 0, exacto (la mitad sube, como `round` de PostgreSQL con
 * numeric). La división de punto flotante sola podría fallar en el último decimal con números grandes.
 */
export function dividirRedondeando(n: number, d: number): number {
  let q = Math.floor(n / d);
  let r = n - q * d;
  if (r < 0) {
    q -= 1;
    r += d;
  } else if (r >= d) {
    q += 1;
    r -= d;
  }
  return 2 * r >= d ? q + 1 : q;
}

/**
 * Interés simple = capital × tasa × meses, redondeado al peso. Se cuenta en medios meses
 * (capital × tasa × medios / 20.000) para no usar decimales; la base hace la misma cuenta.
 */
export function interesSimple(capital: number, tasa: number, meses: number): number {
  return dividirRedondeando(capital * tasa * mediosMeses(meses), 20_000);
}

const FORMATO_MESES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

/** El plazo para leer: "1 mes", "1,5 meses", "12 meses" (coma decimal, como en Colombia). */
export function textoPlazo(meses: number): string {
  return `${FORMATO_MESES.format(meses)} ${meses === 1 ? "mes" : "meses"}`;
}

/**
 * Lee el plazo de un formulario ("3", "1.5" o "1,5") y da los meses, o NaN si no es un número de
 * meses con a lo sumo medio mes (no revisa el rango: eso lo hace `esPlazoValido`).
 */
export function leerPlazo(texto: string): number {
  const limpio = texto.trim();
  return /^[0-9]{1,2}([.,]5)?$/.test(limpio) ? Number(limpio.replace(",", ".")) : NaN;
}

/**
 * Aviso en vivo del campo de plazo: con cuota mensual, un plazo de medio mes no sirve (T-29). Así el
 * formulario lo dice apenas se cambia la frecuencia, sin esperar a guardar (y nunca se guarda mal).
 */
export function avisoPlazo(textoMeses: string, frecuencia: string): string | undefined {
  const meses = leerPlazo(textoMeses);
  return frecuencia === "mensual" && esPlazoValido(meses) && !Number.isInteger(meses)
    ? MENSAJE_PLAZO_MENSUAL
    : undefined;
}

/**
 * Las opciones del selector de plazo para la frecuencia elegida: 1, 1,5 … 12 meses (mensual: solo
 * meses enteros). Si el plazo elegido ya no sirve (era 1,5 y pasaron a mensual), se deja en la
 * lista para que el selector muestre lo que hay de verdad, marcado; el aviso de `avisoPlazo` explica.
 */
export function opcionesPlazo(
  frecuencia: string,
  textoActual: string,
): { valor: string; texto: string }[] {
  const f = FRECUENCIAS.includes(frecuencia as Frecuencia) ? (frecuencia as Frecuencia) : "semanal";
  const plazos = plazosPara(f);
  const actual = leerPlazo(textoActual);
  const fuera = esPlazoValido(actual) && !plazos.includes(actual);
  return [...plazos, ...(fuera ? [actual] : [])]
    .sort((a, b) => a - b)
    .map((m) => ({
      valor: String(m),
      texto: fuera && m === actual ? `${textoPlazo(m)} (no sirve)` : textoPlazo(m),
    }));
}

/**
 * Calcula total, número de cuotas y valor de cuota (R-02).
 * El interés se redondea al peso más cercano si la tasa no da pesos exactos.
 */
export function calcularPrestamo(datos: DatosPrestamo): CalculoPrestamo {
  validar(datos);
  const { capital, meses, frecuencia, tasa } = datos;

  const interes = interesSimple(capital, tasa, meses);
  const total = capital + interes;
  const numeroCuotas = meses * CUOTAS_POR_MES[frecuencia];

  const valorCuota = Math.ceil(total / numeroCuotas / REDONDEO_CUOTA) * REDONDEO_CUOTA;
  const ultimaCuota = total - valorCuota * (numeroCuotas - 1);

  if (ultimaCuota <= 0) {
    throw new ErrorPrestamo(
      "El monto es demasiado pequeño para ese número de cuotas: con el redondeo a la centena " +
        "la última cuota quedaría en cero o negativa. Use menos cuotas o un monto mayor.",
    );
  }

  return { capital, interes, total, numeroCuotas, valorCuota, ultimaCuota };
}

/** Convierte AAAA-MM-DD a una fecha UTC; falla si la fecha no existe (p. ej. 2026-02-30). */
function leerFecha(texto: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    throw new ErrorPrestamo("La fecha de desembolso debe tener el formato AAAA-MM-DD.");
  }
  const fecha = leerFechaIso(texto);
  if (!fecha) throw new ErrorPrestamo("La fecha de desembolso no existe.");
  return fecha;
}

function escribirFecha(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

function sumarDias(fecha: Date, dias: number): Date {
  return new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate() + dias));
}

/** Mismo día del mes `meses` después; si el mes es más corto, su último día. */
function sumarMeses(fecha: Date, meses: number): Date {
  const anio = fecha.getUTCFullYear();
  const mes = fecha.getUTCMonth() + meses;
  const ultimoDia = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(fecha.getUTCDate(), ultimoDia)));
}

function vencimiento(desembolso: Date, frecuencia: Frecuencia, numero: number): Date {
  switch (frecuencia) {
    case "semanal":
      return sumarDias(desembolso, 7 * numero);
    case "quincenal":
      return sumarDias(desembolso, 15 * numero);
    case "mensual":
      return sumarMeses(desembolso, numero);
  }
}

/**
 * Genera el calendario de cuotas desde la fecha de desembolso (R-03).
 * La cuota 1 vence un periodo después del desembolso.
 */
export function calendarioCuotas(datos: DatosPrestamo, desembolso: string): Cuota[] {
  const { numeroCuotas, valorCuota, ultimaCuota } = calcularPrestamo(datos);
  const inicio = leerFecha(desembolso);

  return Array.from({ length: numeroCuotas }, (_, i) => {
    const numero = i + 1;
    return {
      numero,
      vence: escribirFecha(vencimiento(inicio, datos.frecuencia, numero)),
      valor: numero === numeroCuotas ? ultimaCuota : valorCuota,
    };
  });
}

/** Convierte un porcentaje escrito por el usuario ("10", "7,5") a centésimas de punto. */
export function leerTasa(texto: string): number {
  const limpio = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) {
    throw new ErrorPrestamo(
      "La tasa debe ser un porcentaje con máximo dos decimales, p. ej. 10 o 7,5.",
    );
  }
  return Math.round(Number(limpio) * 100);
}

const FORMATO_PESOS = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

/** Formatea pesos enteros como "$ 1.300.000". */
export function formatearPesos(valor: number): string {
  return FORMATO_PESOS.format(valor);
}

/**
 * Convierte un monto escrito por el usuario ("1.000.000", "$ 300000") a pesos enteros.
 * El punto solo se acepta como separador de miles (grupos de 3 cifras), como en es-CO:
 * "1000.50" se rechaza en vez de leerse como 100.050.
 */
export function leerPesos(texto: string): number {
  const limpio = texto.replace(/^\s*\$?\s*/, "").trim();
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(limpio)) {
    throw new ErrorPrestamo("El monto debe ser un número entero de pesos, sin centavos.");
  }
  return Number(limpio.replaceAll(".", ""));
}

/** Fecha AAAA-MM-DD en hora de Colombia (America/Bogota) para el instante dado. */
export function fechaEnColombia(instante: Date): string {
  // Se arma por partes para no depender del formato regional de cada navegador.
  const partes = FORMATO_DIA_COLOMBIA.formatToParts(instante);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) =>
    partes.find((p) => p.type === tipo)?.value ?? "";
  return `${parte("year")}-${parte("month")}-${parte("day")}`;
}

const FORMATO_DIA_COLOMBIA = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
