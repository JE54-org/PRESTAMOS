/**
 * Créditos de EJEMPLO para ver las alertas de cobro en local mientras no existan el ingreso real
 * (T-06) y el registro de créditos (T-07). Datos sintéticos: nombres, teléfonos y barrios
 * inventados, sin relación con clientes reales. Las fechas se arman alrededor de `hoy` para que
 * siempre haya atrasados, cobros de hoy y próximos.
 */

import type { CreditoCobro } from "./cobros";
import { sumarDiasIso } from "./fechas";
import { calendarioCuotas, TASA_POR_DEFECTO, type Frecuencia } from "./prestamo";

interface Semilla {
  nombre: string;
  barrio: string;
  capital: number;
  frecuencia: Frecuencia;
  /** Días antes de hoy en que se desembolsó. */
  hace: number;
  /** Abonos: valor y días antes de hoy. */
  abonos?: [valor: number, hace: number][];
}

const SEMILLAS: Semilla[] = [
  {
    nombre: "Rosa Benítez",
    barrio: "La Esperanza",
    capital: 1_000_000,
    frecuencia: "semanal",
    hace: 16,
  },
  {
    nombre: "Jorge Salcedo",
    barrio: "San José",
    capital: 500_000,
    frecuencia: "semanal",
    hace: 10,
    abonos: [[30_000, 2]],
  },
  {
    nombre: "Luz Marina Ortiz",
    barrio: "Las Américas",
    capital: 800_000,
    frecuencia: "quincenal",
    hace: 19,
  },
  {
    nombre: "Camilo Restrepo",
    barrio: "El Centro",
    capital: 300_000,
    frecuencia: "semanal",
    hace: 7,
  },
  {
    nombre: "Diana Quintero",
    barrio: "Villa del Río",
    capital: 1_000_000,
    frecuencia: "semanal",
    hace: 14,
    abonos: [[108_400, 7]],
  },
  {
    nombre: "Héctor Mosquera",
    barrio: "La Esperanza",
    capital: 2_000_000,
    frecuencia: "semanal",
    hace: 7,
    abonos: [[100_000, 0]],
  },
  {
    nombre: "Paola Cárdenas",
    barrio: "San José",
    capital: 600_000,
    frecuencia: "semanal",
    hace: 6,
  },
  {
    nombre: "Andrés Villa",
    barrio: "Las Américas",
    capital: 1_500_000,
    frecuencia: "quincenal",
    hace: 12,
  },
  {
    nombre: "Marta Giraldo",
    barrio: "El Centro",
    capital: 400_000,
    frecuencia: "semanal",
    hace: 4,
  },
  {
    nombre: "Óscar Pineda",
    barrio: "Villa del Río",
    capital: 700_000,
    frecuencia: "semanal",
    hace: 1,
  },
];

/** Créditos sintéticos con fechas relativas a `hoy` (AAAA-MM-DD). */
export function creditosDeEjemplo(hoy: string): CreditoCobro[] {
  const antes = (dias: number) => sumarDiasIso(hoy, -dias) ?? hoy;
  return SEMILLAS.map((s, i) => ({
    id: `ejemplo-${i + 1}`,
    cliente: {
      nombre: s.nombre,
      barrio: s.barrio,
      telefono: `30000000${String(i + 1).padStart(2, "0")}`,
    },
    cuotas: calendarioCuotas(
      { capital: s.capital, meses: 3, frecuencia: s.frecuencia, tasa: TASA_POR_DEFECTO },
      antes(s.hace),
    ),
    abonos: (s.abonos ?? []).map(([valor, hace]) => ({ valor, fecha: antes(hace) })),
  }));
}
