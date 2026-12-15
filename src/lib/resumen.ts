/**
 * Presentación del préstamo simulado (R-02, R-03): saldo después de cada cuota y el resumen
 * en texto que el prestamista copia y envía al cliente. Funciones puras, pesos enteros.
 */

import {
  CUOTAS_POR_MES,
  formatearPesos,
  type CalculoPrestamo,
  type Cuota,
  type Frecuencia,
} from "./prestamo";

export interface CuotaConSaldo extends Cuota {
  /** Lo que queda por pagar después de pagar esta cuota. */
  saldo: number;
}

/** Agrega a cada cuota el saldo pendiente después de pagarla; la última queda en cero. */
export function conSaldo(cuotas: Cuota[]): CuotaConSaldo[] {
  let saldo = cuotas.reduce((suma, c) => suma + c.valor, 0);
  return cuotas.map((c) => {
    saldo -= c.valor;
    return { ...c, saldo };
  });
}

const NOMBRE_PAGO: Record<Frecuencia, string> = {
  semanal: "pago semanal",
  quincenal: "pago quincenal (cada 15 días)",
  mensual: "pago mensual",
};

/** Nombre de la frecuencia para botones y etiquetas ("Semanal"). */
export const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "Semanal",
  quincenal: "Quincenal",
  mensual: "Mensual",
};

const PLURAL_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "semanales",
  quincenal: "quincenales",
  mensual: "mensuales",
};

/** "4 cuotas semanales de" o, si es una sola, "1 cuota de". */
export function textoCuotas(numero: number, frecuencia: Frecuencia): string {
  return numero === 1 ? "1 cuota de" : `${numero} cuotas ${PLURAL_FRECUENCIA[frecuencia]} de`;
}

const FORMATO_FECHA_LARGA = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Formatea una fecha AAAA-MM-DD sin correrla por la zona horaria (el formato debe usar UTC). */
export function formatearFecha(iso: string, formato: Intl.DateTimeFormat): string {
  return formato.format(new Date(`${iso}T00:00:00Z`));
}

/** "2026-12-13" → "13 de diciembre de 2026". */
export function fechaLarga(iso: string): string {
  return formatearFecha(iso, FORMATO_FECHA_LARGA);
}

/** Tasa en centésimas de punto → "10 %" o "7,5 %". */
export function textoTasa(tasa: number): string {
  return `${(tasa / 100).toLocaleString("es-CO", { maximumFractionDigits: 2 })} %`;
}

/** Texto plano para copiar y enviar por WhatsApp u otro medio. */
export function resumenTexto(
  calculo: CalculoPrestamo,
  meses: number,
  frecuencia: Frecuencia,
  tasa: number,
  cuotas: Cuota[],
): string {
  const lineas = [
    "Préstamos JE · Simulación",
    `Monto: ${formatearPesos(calculo.capital)}`,
    `Plazo: ${meses} ${meses === 1 ? "mes" : "meses"}, ${NOMBRE_PAGO[frecuencia]}`,
    `Interés: ${textoTasa(tasa)} mensual (${formatearPesos(calculo.interes)})`,
    `Total a pagar: ${formatearPesos(calculo.total)}`,
    calculo.numeroCuotas === 1
      ? `1 cuota de ${formatearPesos(calculo.ultimaCuota)}`
      : calculo.ultimaCuota === calculo.valorCuota
        ? `${calculo.numeroCuotas} cuotas de ${formatearPesos(calculo.valorCuota)}`
        : `${calculo.numeroCuotas} cuotas de ${formatearPesos(calculo.valorCuota)} (la última de ${formatearPesos(calculo.ultimaCuota)})`,
  ];
  if (cuotas.length > 0) {
    lineas.push(`Primera cuota: ${fechaLarga(cuotas[0].vence)}`);
    if (cuotas.length > 1)
      lineas.push(`Última cuota: ${fechaLarga(cuotas[cuotas.length - 1].vence)}`);
  }
  return lineas.join("\n");
}

/** Cuotas por mes, en palabras, para la nota del resultado. */
export function cuotasPorMesTexto(frecuencia: Frecuencia): string {
  const n = CUOTAS_POR_MES[frecuencia];
  return n === 1 ? "1 cuota por mes" : `${n} cuotas por mes`;
}
