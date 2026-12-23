/**
 * Datos del préstamo que se crea junto con el cliente (R-02, R-03). Se validan aquí, en el navegador
 * y otra vez en el servidor; el cálculo es el del motor (`calcularPrestamo`, `calendarioCuotas`) y la
 * base lo vuelve a comprobar con sus restricciones.
 */

import { leerFechaIso, restarMesesIso } from "./fechas";
import { interesDelDueno } from "./reparto";
import { esIdTrabajador } from "./trabajador";
import {
  calcularPrestamo,
  calendarioCuotas,
  ErrorPrestamo,
  FRECUENCIAS,
  leerPesos,
  esPlazoValido,
  leerPlazo,
  leerTasa,
  MENSAJE_PLAZO,
  MENSAJE_PLAZO_MENSUAL,
  type CalculoPrestamo,
  type Cuota,
  type DatosPrestamo,
  type Frecuencia,
} from "./prestamo";

/** Nombre de la casilla "Crear el préstamo ahora" del alta de clientes (vale "si" si está marcada). */
export const CAMPO_CON_PRESTAMO = "con_prestamo";

export interface FormularioPrestamo {
  monto: string;
  meses: string;
  frecuencia: string;
  tasa: string;
  desembolso: string;
  /** Id del trabajador al que se asigna; vacío (o sin el campo) si el préstamo es del dueño. */
  trabajador?: string;
  /** Tasa mensual del dueño en un préstamo de un trabajador (R-15). */
  tasaDueno?: string;
}

export type CampoPrestamo = keyof FormularioPrestamo;

export type ErroresPrestamo = Partial<Record<CampoPrestamo, string>>;

export const CAMPOS_PRESTAMO: readonly CampoPrestamo[] = [
  "monto",
  "meses",
  "frecuencia",
  "tasa",
  "desembolso",
  "trabajador",
  "tasaDueno",
];

export interface PrestamoNuevo {
  datos: DatosPrestamo;
  /** Fecha de desembolso AAAA-MM-DD. */
  desembolso: string;
  calculo: CalculoPrestamo;
  cuotas: Cuota[];
  /** Trabajador del préstamo; null si es del dueño. */
  trabajadorId: string | null;
  /** Tasa del dueño (centésimas de punto); null si el préstamo es del dueño. */
  tasaDueno: number | null;
  /** Parte del interés que es del dueño (todo el interés si el préstamo es suyo). */
  interesDueno: number;
}

/**
 * Hasta cuántos meses atrás puede ser el desembolso de un préstamo nuevo (decisión del responsable
 * del 2026-12-21, T-27): evita cargar del cuaderno una fecha mal escrita (p. ej. un año de más).
 * La base repite la regla en `crear_prestamo` (20261221120000_limite_desembolso.sql).
 */
export const MESES_ATRAS_DESEMBOLSO = 12;

export const MENSAJE_DESEMBOLSO_VIEJO = `Revisa la fecha: es de hace más de ${MESES_ATRAS_DESEMBOLSO} meses.`;

/**
 * El desembolso más antiguo que se acepta: el mismo día de hace 12 meses (ese día sí; uno antes, no).
 * Si ese día no existe (29 de febrero) es el último día del mes, como en PostgreSQL.
 */
export function desembolsoMasAntiguo(hoy: string): string {
  return restarMesesIso(hoy, MESES_ATRAS_DESEMBOLSO) ?? "";
}

export type ResultadoPrestamo =
  { ok: true; valor: PrestamoNuevo } | { ok: false; errores: ErroresPrestamo };

function mensaje(e: unknown): string {
  if (e instanceof ErrorPrestamo) return e.message;
  throw e;
}

/**
 * Valida el préstamo y lo calcula. `hoy` es la fecha de hoy en Colombia (AAAA-MM-DD): el desembolso
 * puede ser de antes (préstamos que ya estaban en el cuaderno), hasta 12 meses atrás, pero no de un
 * día que no ha llegado.
 */
export function validarPrestamo(entrada: FormularioPrestamo, hoy: string): ResultadoPrestamo {
  const errores: ErroresPrestamo = {};

  let capital = 0;
  try {
    capital = leerPesos(entrada.monto);
    if (capital <= 0) errores.monto = "El monto debe ser mayor que cero.";
  } catch (e) {
    errores.monto = entrada.monto.trim() === "" ? "Escribe el monto a prestar." : mensaje(e);
  }

  // En medios meses (T-29); con cuota mensual, solo meses enteros.
  const meses = leerPlazo(entrada.meses);
  const frecuencia = entrada.frecuencia as Frecuencia;
  if (!esPlazoValido(meses)) errores.meses = MENSAJE_PLAZO;
  if (!FRECUENCIAS.includes(frecuencia)) errores.frecuencia = "Elige la frecuencia de pago.";
  else if (frecuencia === "mensual" && !errores.meses && !Number.isInteger(meses)) {
    errores.meses = MENSAJE_PLAZO_MENSUAL;
  }

  let tasa = 0;
  try {
    tasa = leerTasa(entrada.tasa);
  } catch (e) {
    errores.tasa = entrada.tasa.trim() === "" ? "Escribe el interés mensual." : mensaje(e);
  }

  const desembolso = entrada.desembolso.trim();
  if (!leerFechaIso(desembolso)) errores.desembolso = "Elige la fecha de desembolso.";
  else if (desembolso > hoy) errores.desembolso = "El desembolso no puede ser después de hoy.";
  else if (desembolso < desembolsoMasAntiguo(hoy)) errores.desembolso = MENSAJE_DESEMBOLSO_VIEJO;

  // Préstamo de un trabajador (R-15): el cliente paga la tasa de arriba y el dueño gana la suya.
  const trabajador = (entrada.trabajador ?? "").trim();
  let trabajadorId: string | null = null;
  let tasaDueno: number | null = null;
  if (trabajador !== "") {
    if (!esIdTrabajador(trabajador)) errores.trabajador = "Elige de quién es el préstamo.";
    else trabajadorId = trabajador;
    const textoTasaDueno = entrada.tasaDueno ?? "";
    try {
      tasaDueno = leerTasa(textoTasaDueno);
      if (!errores.tasa && tasaDueno > tasa) {
        errores.tasaDueno = "Tu interés no puede ser mayor que el que paga el cliente.";
      }
    } catch (e) {
      errores.tasaDueno = textoTasaDueno.trim() === "" ? "Escribe tu interés mensual." : mensaje(e);
    }
  }

  if (Object.keys(errores).length > 0) return { ok: false, errores };

  const datos: DatosPrestamo = { capital, meses, frecuencia, tasa };
  try {
    const calculo = calcularPrestamo(datos);
    return {
      ok: true,
      valor: {
        datos,
        desembolso,
        calculo,
        cuotas: calendarioCuotas(datos, desembolso),
        trabajadorId,
        tasaDueno,
        interesDueno:
          tasaDueno === null ? calculo.interes : interesDelDueno(capital, meses, tasaDueno),
      },
    };
  } catch (e) {
    // Lo que queda por revisar en el motor: monto máximo, monto muy pequeño para tantas cuotas y una
    // tasa tan alta que el cálculo pierde exactitud.
    const texto = mensaje(e);
    return { ok: false, errores: texto.startsWith("La tasa") ? { tasa: texto } : { monto: texto } };
  }
}

/** Lo que se muestra de un préstamo recién creado (alta de cliente y préstamo de un cliente). */
export interface ResumenPrestamoCreado {
  total: number;
  numeroCuotas: number;
  valorCuota: number;
  ultimaCuota: number;
  frecuencia: Frecuencia;
  /** Fecha AAAA-MM-DD de la primera cuota. */
  primeraCuota: string;
  /** Si es de un trabajador: tu parte del interés y la de él (R-15). */
  reparto?: { interesDueno: number; interesTrabajador: number };
}

/** El resumen de un préstamo ya validado, para el aviso de "registrado". */
export function resumenDelPrestamo(p: PrestamoNuevo): ResumenPrestamoCreado {
  const { calculo, datos, cuotas, trabajadorId, interesDueno } = p;
  const resumen: ResumenPrestamoCreado = {
    total: calculo.total,
    numeroCuotas: calculo.numeroCuotas,
    valorCuota: calculo.valorCuota,
    ultimaCuota: calculo.ultimaCuota,
    frecuencia: datos.frecuencia,
    primeraCuota: cuotas[0].vence,
  };
  if (trabajadorId !== null) {
    resumen.reparto = { interesDueno, interesTrabajador: calculo.interes - interesDueno };
  }
  return resumen;
}

/** Lee los campos del préstamo de un formulario; lo que no sea texto (o falte) cuenta como vacío. */
export function leerFormularioPrestamo(formulario: FormData): FormularioPrestamo {
  const leido = {} as Required<FormularioPrestamo>;
  for (const campo of CAMPOS_PRESTAMO) {
    const v = formulario.get(campo);
    leido[campo] = typeof v === "string" ? v : "";
  }
  return leido;
}

const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

/**
 * El monto con puntos de miles al salir del campo ("1500000" → "1.500.000"), o null si se deja
 * como está (ya formateado, vacío, en cero o que no se puede leer). Formatear solo cambia cómo se
 * ve: no es una corrección, así que el error del monto (p. ej. sobre el máximo) se conserva.
 */
export function montoAlSalir(texto: string): string | null {
  let pesos: number;
  try {
    pesos = leerPesos(texto);
  } catch {
    // Se deja como está: al enviar, el error explica qué corregir.
    return null;
  }
  const formateado = MILES.format(pesos);
  return pesos > 0 && formateado !== texto ? formateado : null;
}
