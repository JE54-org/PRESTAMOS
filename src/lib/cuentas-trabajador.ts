/**
 * Cuentas del trabajador en su área (R-16, R-18, R-15; T-22). Funciones puras, pesos enteros.
 *
 * Recibe solo lo del trabajador (función `cuentas_del_trabajador` de la base: sus ciclos, los
 * abonos de sus préstamos, los pagos que le hicieron y el día en que abrió la caja) y usa las mismas
 * reglas de la caja y de los cierres del dueño (src/lib/caja.ts y src/lib/cierres.ts), para que las
 * cifras que ve el trabajador sean las mismas que ve el dueño:
 * - Ya ganó: su parte de todo lo que han pagado sus clientes (T-23).
 * - Le falta ganar: su interés que falta cobrar en sus préstamos activos.
 * - Te deben: su parte de lo cobrado en caja − lo que le pagaron (T-23: se le paga a medida que sus
 *   clientes pagan, aunque el préstamo siga abierto o se haya renovado).
 * - Cierres: su cuenta de cada semana, quincena o mes (sin la caja del dueño).
 */

import { deudasConTrabajadores, resumenTrabajadores } from "./caja";
import {
  calculadoraDeCierres,
  type AbonoCierre,
  type CicloCierre,
  type CierreTrabajador,
  type Periodo,
} from "./cierres";

/** Lo que devuelve la base para el trabajador de la sesión. */
export interface DatosTrabajador {
  inicioCaja: string | null;
  /** Sus ciclos (sin préstamos anulados); `trabajadorId` no hace falta: todos son suyos. */
  ciclos: Omit<CicloCierre, "trabajadorId">[];
  abonos: AbonoCierre[];
  pagos: { valor: number; fecha: string }[];
}

export interface CuentasTrabajador {
  /** Su interés que falta cobrar en sus préstamos activos. */
  porGanar: number;
  /** Su parte de lo que han pagado sus clientes. */
  yaGano: number;
  /**
   * Su parte de lo que sus clientes pagaron antes de abrir la caja: está en `yaGano` pero no en la
   * deuda (se saldó por fuera). yaGano = antesDeLaCaja + pagado + deuda.
   */
  antesDeLaCaja: number;
  /** Lo que le han pagado, en total. */
  pagado: number;
  /** Lo que se le debe hoy (negativo si se le pagó de más). */
  deuda: number;
  prestamosActivos: number;
}

/** Clave interna del trabajador: todos los datos son suyos. */
const YO = "yo";

function conDueno(d: DatosTrabajador) {
  return {
    inicioCaja: d.inicioCaja,
    ciclos: d.ciclos.map((c): CicloCierre => ({ ...c, trabajadorId: YO })),
    abonos: d.abonos,
    movimientos: [],
    pagos: d.pagos.map((p) => ({ ...p, trabajadorId: YO })),
  };
}

/** Lo que le falta ganar, lo que ya ganó, lo que le pagaron y lo que se le debe. */
export function cuentasTrabajador(d: DatosTrabajador): CuentasTrabajador {
  const { ciclos, pagos } = conDueno(d);
  const resumen = resumenTrabajadores(ciclos).get(YO);
  return {
    porGanar: resumen?.gananciaTrabajadorPorCobrar ?? 0,
    yaGano: resumen?.gananciaTrabajadorCobrada ?? 0,
    antesDeLaCaja: resumen?.gananciaTrabajadorAntesDeCaja ?? 0,
    pagado: pagos.reduce((s, p) => s + p.valor, 0),
    deuda: deudasConTrabajadores(ciclos, pagos).get(YO) ?? 0,
    prestamosActivos: resumen?.prestamosActivos ?? 0,
  };
}

export type CierreDelTrabajador = Omit<CierreTrabajador, "trabajadorId">;

/** Calcula sus cierres de los periodos que se pidan sobre los mismos datos. */
export function calculadoraDelTrabajador(
  d: DatosTrabajador,
): (periodo: Periodo) => CierreDelTrabajador {
  const calcular = calculadoraDeCierres(conDueno(d));
  return (periodo) => {
    const suyo = calcular(periodo).trabajadores.find((t) => t.trabajadorId === YO);
    if (suyo) {
      const resto: Partial<CierreTrabajador> = { ...suyo };
      delete resto.trabajadorId;
      return resto as CierreDelTrabajador;
    }
    // Sin préstamos ni pagos: todo en cero.
    return {
      prestado: 0,
      desembolsos: 0,
      cobrado: 0,
      capital: 0,
      gananciaDueno: 0,
      parteTrabajador: 0,
      pagado: 0,
      deudaAlInicio: 0,
      deudaAlCierre: 0,
    };
  };
}
