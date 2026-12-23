/**
 * Reparto de la ganancia entre el dueño y sus trabajadores (R-15). Funciones puras, pesos enteros.
 *
 * Reglas (ver Docs/decisiones.md, T-13):
 * - El dueño le presta al trabajador a su tasa (10 % por defecto) y el trabajador le cobra al
 *   cliente a otra mayor (20 % por defecto). Las cuotas, el saldo y la mora salen de la tasa del
 *   cliente: para el cliente es un préstamo como cualquier otro.
 * - Interés del dueño = capital × tasa del dueño × meses, redondeado al peso como el del motor
 *   (la base lo calcula igual, columna `prestamos.interes_dueno`). El resto del interés es del
 *   trabajador.
 * - Cada abono se reparte en la proporción del préstamo: la parte del dueño de lo abonado es
 *   abonado × (total − interés del trabajador) / total, redondeada hacia abajo (el peso que falte
 *   lo completa el último abono). Con el préstamo pagado, el dueño tiene exactamente su total.
 * - Opción A del responsable (2026-12-07): el trabajador se queda con su parte; a la caja del dueño
 *   solo entra la suya.
 */

import { ErrorPrestamo, esPlazoValido, interesSimple, mediosMeses } from "./prestamo";

/** Tasa del dueño en los préstamos de un trabajador, por defecto (10 % = 1000). */
export const TASA_DUENO_POR_DEFECTO = 1000;

/** Tasa del cliente en los préstamos de un trabajador, por defecto (20 % = 2000). */
export const TASA_CLIENTE_TRABAJADOR_POR_DEFECTO = 2000;

/**
 * Interés del dueño, redondeado al peso con la misma regla del motor y de la base. Los meses van en
 * medios meses (1,5 meses = 1,5 veces el interés de un mes, T-29).
 */
export function interesDelDueno(capital: number, meses: number, tasaDueno: number): number {
  const enteros = [capital, tasaDueno].every((n) => Number.isSafeInteger(n) && n >= 0);
  if (!enteros || !esPlazoValido(meses)) {
    throw new ErrorPrestamo("Los datos del reparto deben ser enteros positivos.");
  }
  if (!Number.isSafeInteger(capital * tasaDueno * mediosMeses(meses))) {
    throw new ErrorPrestamo("La tasa es demasiado alta para calcular el préstamo.");
  }
  return interesSimple(capital, tasaDueno, meses);
}

/**
 * La parte del dueño de lo abonado en un ciclo de `total` pesos del que `interesTrabajador` es del
 * trabajador. Lo que se abone de más (no debería pasar) es del dueño.
 */
export function parteDelDueno(abonado: number, total: number, interesTrabajador: number): number {
  if (
    ![abonado, total, interesTrabajador].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    interesTrabajador >= total
  ) {
    throw new ErrorPrestamo("Los datos del reparto no son pesos enteros válidos.");
  }
  if (interesTrabajador === 0) return abonado;
  if (abonado >= total) return abonado - interesTrabajador;
  // BigInt: abonado × total puede pasar de 2^53 en préstamos grandes.
  return Number((BigInt(abonado) * BigInt(total - interesTrabajador)) / BigInt(total));
}

/**
 * El interés del trabajador que el cliente todavía no ha pagado en un ciclo: su interés menos su
 * parte de lo abonado (la que no es del dueño, con `parteDelDueno`). Al renovar, esto pasa al ciclo
 * nuevo como interés del trabajador (T-24, decisión del responsable del 2026-12-15); la base hace
 * la misma cuenta en `renovar_prestamo`. Con el ciclo pagado completo da 0.
 */
export function interesTrabajadorPendiente(
  abonado: number,
  total: number,
  interesTrabajador: number,
): number {
  return interesTrabajador - (abonado - parteDelDueno(abonado, total, interesTrabajador));
}
