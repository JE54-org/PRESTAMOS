/**
 * Trazo de guilloché: la curva ondulada de las líneas de seguridad de los billetes, usada como
 * firma visual de la marca (T-09). Una roseta es un círculo cuyo radio sube y baja en ondas:
 * ρ(t) = radio + amplitud · sen(ondas · t). Girar la misma curva varias veces da el tejido.
 * Función pura, sin dependencias.
 */

export interface OpcionesRoseta {
  /** Radio medio del anillo, en unidades del viewBox. */
  radio: number;
  /** Cuánto sube y baja el radio en cada onda; menor que el radio. */
  amplitud: number;
  /** Número entero de ondas en una vuelta. */
  ondas: number;
  /** Puntos de la vuelta (entero, al menos 3). Por defecto, 8 por onda. */
  pasos?: number;
}

/** A un decimal. Un -0 se escribe "0" al pasarlo a texto, así que no hace falta tratarlo. */
const redondear = (n: number) => Math.round(n * 10) / 10;

/** Atributo `d` de un trazo SVG cerrado con la roseta centrada en (0, 0). */
export function trazoRoseta({ radio, amplitud, ondas, pasos }: OpcionesRoseta): string {
  const puntos = pasos ?? ondas * 8;
  if (!Number.isInteger(ondas) || ondas < 1) {
    throw new RangeError("Las ondas deben ser un entero mayor que cero.");
  }
  if (!Number.isInteger(puntos) || puntos < 3) {
    throw new RangeError("Los pasos deben ser un entero de al menos 3.");
  }
  if (!Number.isFinite(radio) || !Number.isFinite(amplitud) || amplitud < 0 || amplitud >= radio) {
    throw new RangeError("La amplitud debe estar entre 0 y el radio.");
  }

  const partes: string[] = [];
  for (let i = 0; i < puntos; i++) {
    const t = (i / puntos) * 2 * Math.PI;
    const rho = radio + amplitud * Math.sin(ondas * t);
    const x = redondear(rho * Math.cos(t));
    const y = redondear(rho * Math.sin(t));
    partes.push(`${i === 0 ? "M" : "L"}${x} ${y}`);
  }
  return `${partes.join("")}Z`;
}

/** Ángulos (en grados) para girar una roseta `capas` veces dentro de una sola onda. */
export function girosRoseta(ondas: number, capas: number): number[] {
  if (!Number.isInteger(ondas) || ondas < 1) {
    throw new RangeError("Las ondas deben ser un entero mayor que cero.");
  }
  if (!Number.isInteger(capas) || capas < 1) {
    throw new RangeError("Las capas deben ser un entero mayor que cero.");
  }
  const paso = 360 / ondas / capas;
  return Array.from({ length: capas }, (_, k) => redondear(k * paso));
}
