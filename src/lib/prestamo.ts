/**
 * Motor de cálculo de préstamos (R-02, R-03).
 *
 * Funciones puras, sin base de datos ni interfaz. Todos los montos son pesos colombianos
 * enteros (COP, sin decimales). La tasa se expresa en centésimas de punto porcentual
 * (10 % mensual = 1000) para no usar decimales en los cálculos.
 *
 * Reglas del responsable (ver Docs/decisiones.md):
 * - Interés simple sobre el capital: total = capital × (1 + tasa × meses).
 * - Cuotas por mes: semanal 4, quincenal 2, mensual 1.
 * - La cuota se redondea hacia arriba a la centena y la última cuota ajusta la diferencia.
 * - Primera cuota un periodo después del desembolso; quincenal = cada 14 días;
 *   mensual = mismo día del mes, ajustado al último día si el mes es más corto.
 */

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

export interface DatosPrestamo {
  /** Monto prestado en pesos enteros (> 0). */
  capital: number;
  /** Plazo en meses enteros (≥ 1). */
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
  if (!Number.isSafeInteger(meses) || meses < 1 || meses > PLAZO_MAXIMO) {
    throw new ErrorPrestamo(`El plazo debe ser un número entero de meses, de 1 a ${PLAZO_MAXIMO}.`);
  }
  if (!FRECUENCIAS.includes(frecuencia)) {
    throw new ErrorPrestamo("La frecuencia debe ser semanal, quincenal o mensual.");
  }
  if (!Number.isSafeInteger(tasa) || tasa < 0) {
    throw new ErrorPrestamo("La tasa debe ser un valor válido y no negativo.");
  }
  // La tasa no tiene tope de negocio: se protege la exactitud del cálculo en pesos enteros.
  if (!Number.isSafeInteger(capital * tasa * meses)) {
    throw new ErrorPrestamo("La tasa es demasiado alta para calcular el préstamo.");
  }
}

/**
 * Calcula total, número de cuotas y valor de cuota (R-02).
 * El interés se redondea al peso más cercano si la tasa no da pesos exactos.
 */
export function calcularPrestamo(datos: DatosPrestamo): CalculoPrestamo {
  validar(datos);
  const { capital, meses, frecuencia, tasa } = datos;

  const interes = Math.round((capital * tasa * meses) / 10_000);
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

const FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Convierte AAAA-MM-DD a una fecha UTC; falla si la fecha no existe (p. ej. 2026-02-30). */
function leerFecha(texto: string): Date {
  const partes = FECHA_ISO.exec(texto);
  if (!partes) {
    throw new ErrorPrestamo("La fecha de desembolso debe tener el formato AAAA-MM-DD.");
  }
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1) {
    throw new ErrorPrestamo("La fecha de desembolso no existe.");
  }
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
      return sumarDias(desembolso, 14 * numero);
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
