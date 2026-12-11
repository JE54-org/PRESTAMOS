/**
 * Cierres de caja por semana, quincena o mes y liquidación de trabajadores (R-18, T-17).
 * Funciones puras, pesos enteros, fechas AAAA-MM-DD (días de Colombia).
 *
 * Reglas (ver Docs/decisiones.md, 2026-12-10, y el encabezado de src/lib/caja.ts):
 * - Semana de lunes a domingo; quincena del 1 al 15 y del 16 al fin de mes; mes del calendario.
 * - Solo cuenta lo que pasó por la caja: lo prestado en ciclos que empezaron con la caja abierta
 *   (`en_caja`) y lo abonado desde el día del primer ingreso. Lo de antes ya está en ese ingreso.
 * - Todo abono entra completo a la caja. Se reparte en capital, ganancia del dueño y parte del
 *   trabajador con las reglas de la caja (src/lib/caja.ts y src/lib/reparto.ts). Lo de un periodo
 *   es lo acumulado al final menos lo acumulado al empezar: así la suma de los cierres da el total y
 *   los redondeos no se pierden ni se duplican.
 * - Caja al cierre = caja al inicio + ingresos − retiros − prestado + cobrado − pagado a
 *   trabajadores. Es el efectivo: incluye lo que se les debe a los trabajadores.
 * - Deuda con un trabajador al cierre = su parte de lo cobrado en caja en los ciclos que se cerraron
 *   hasta ese día − lo que se le pagó hasta ese día (T-21: se le paga solo lo de préstamos cerrados).
 *   Un ciclo se cierra el día de su último abono, si el préstamo quedó pagado, o el día en que salió
 *   el dinero del ciclo siguiente, si se renovó. "Parte del trabajador" de un cierre sigue siendo su
 *   parte de lo cobrado en el periodo, cerrado o no.
 * - La pérdida de un préstamo cerrado con faltante no entra a ningún cierre (no se sabe su fecha);
 *   los préstamos anulados no cuentan.
 */

import { ErrorCaja, type CicloCaja, type MovimientoCaja, type PagoTrabajador } from "./caja";
import { leerFechaIso, sumarDiasIso } from "./fechas";
import { parteDelDueno } from "./reparto";

export type TipoPeriodo = "semana" | "quincena" | "mes";

export const TIPOS_PERIODO: readonly TipoPeriodo[] = ["semana", "quincena", "mes"];

export interface Periodo {
  tipo: TipoPeriodo;
  /** Primer día del periodo (AAAA-MM-DD). */
  desde: string;
  /** Último día del periodo, incluido. */
  hasta: string;
}

/** Un ciclo de la vista `ciclos_caja` con el día en que salió su dinero. */
export interface CicloCierre extends CicloCaja {
  /** Día en que salió el dinero del ciclo; null si no quedó registrado. */
  desembolso: string | null;
}

export interface AbonoCierre {
  prestamoId: string;
  ciclo: number;
  valor: number;
  fecha: string;
}

export interface MovimientoCierre extends MovimientoCaja {
  fecha: string;
}

export interface PagoCierre extends PagoTrabajador {
  fecha: string;
}

export interface DatosCierre {
  /** Día del primer ingreso (apertura de la caja); null si no hay ingresos. */
  inicioCaja: string | null;
  ciclos: CicloCierre[];
  abonos: AbonoCierre[];
  movimientos: MovimientoCierre[];
  pagos: PagoCierre[];
}

/** Lo de un grupo de préstamos (los del dueño o los de un trabajador) en un periodo. */
export interface CuentaCierre {
  /** Dinero que salió de la caja en préstamos nuevos y renovaciones. */
  prestado: number;
  /** Préstamos nuevos y renovaciones que salieron de la caja. */
  desembolsos: number;
  /** Todo lo abonado (entró completo a la caja). */
  cobrado: number;
  /** De lo cobrado, el capital que volvió. */
  capital: number;
  /** De lo cobrado, la ganancia del dueño. */
  gananciaDueno: number;
  /** De lo cobrado, la parte del trabajador (0 en los préstamos del dueño). */
  parteTrabajador: number;
}

export interface CierreTrabajador extends CuentaCierre {
  trabajadorId: string;
  /** Lo que se le empezó a deber en el periodo: su parte de los préstamos que se cerraron (T-21). */
  debido: number;
  /** Lo que se le pagó en el periodo. */
  pagado: number;
  /** Lo que se le debía al empezar el periodo y al cerrarlo. */
  deudaAlInicio: number;
  deudaAlCierre: number;
}

export interface Cierre extends CuentaCierre {
  periodo: Periodo;
  /** Efectivo en caja al empezar el periodo (al final del día anterior) y al cerrarlo. */
  cajaAlInicio: number;
  cajaAlCierre: number;
  ingresos: number;
  retiros: number;
  /** Lo pagado a todos los trabajadores en el periodo. */
  pagadoTrabajadores: number;
  /** Lo que se les empezó a deber en el periodo por préstamos que se cerraron (T-21). */
  debidoTrabajadores: number;
  /** Lo que se les debía a todos los trabajadores al empezar y al cerrar. */
  deudaAlInicio: number;
  deudaAlCierre: number;
  /** Lo de los préstamos del dueño. */
  dueno: CuentaCierre;
  /** Lo de cada trabajador con préstamos o pagos (en el orden en que aparecen por primera vez). */
  trabajadores: CierreTrabajador[];
}

// Periodos ---------------------------------------------------------------------------------------

function exigirFecha(fecha: string): Date {
  const d = leerFechaIso(fecha);
  if (!d) throw new ErrorCaja(`La fecha "${fecha}" no es válida.`);
  return d;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const mas = (fecha: string, dias: number) => sumarDiasIso(fecha, dias) as string;

/** El periodo de un tipo que contiene la fecha. */
export function periodoDe(tipo: TipoPeriodo, fecha: string): Periodo {
  const d = exigirFecha(fecha);
  const anio = d.getUTCFullYear();
  const mes = d.getUTCMonth();
  const ultimoDelMes = iso(new Date(Date.UTC(anio, mes + 1, 0)));
  if (tipo === "semana") {
    // getUTCDay: domingo = 0. Días desde el lunes: lunes 0 … domingo 6.
    const desde = mas(fecha, -((d.getUTCDay() + 6) % 7));
    return { tipo, desde, hasta: mas(desde, 6) };
  }
  if (tipo === "quincena") {
    return d.getUTCDate() <= 15
      ? {
          tipo,
          desde: iso(new Date(Date.UTC(anio, mes, 1))),
          hasta: iso(new Date(Date.UTC(anio, mes, 15))),
        }
      : { tipo, desde: iso(new Date(Date.UTC(anio, mes, 16))), hasta: ultimoDelMes };
  }
  if (tipo === "mes")
    return { tipo, desde: iso(new Date(Date.UTC(anio, mes, 1))), hasta: ultimoDelMes };
  throw new ErrorCaja("El periodo debe ser semana, quincena o mes.");
}

/** El periodo anterior (−1) o el siguiente (+1) del mismo tipo. */
export function periodoVecino(p: Periodo, paso: -1 | 1): Periodo {
  return periodoDe(p.tipo, paso === -1 ? mas(p.desde, -1) : mas(p.hasta, 1));
}

/** Lee el tipo de periodo de la dirección; si no es válido, la semana. */
export function leerTipoPeriodo(valor: unknown): TipoPeriodo {
  return TIPOS_PERIODO.includes(valor as TipoPeriodo) ? (valor as TipoPeriodo) : "semana";
}

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** "7 de diciembre de 2026" sin el año si `conAnio` es falso. */
function dia(fecha: string, conAnio: boolean): string {
  const d = exigirFecha(fecha);
  const texto = `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
  return conAnio ? `${texto} de ${d.getUTCFullYear()}` : texto;
}

/** Nombre del periodo: "Del 7 al 13 de diciembre de 2026", "1.ª quincena de diciembre de 2026", "Diciembre de 2026". */
export function nombrePeriodo(p: Periodo): string {
  const d = exigirFecha(p.desde);
  const mesAnio = `${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
  if (p.tipo === "mes") return mesAnio[0].toUpperCase() + mesAnio.slice(1);
  if (p.tipo === "quincena")
    return `${d.getUTCDate() === 1 ? "1.ª" : "2.ª"} quincena de ${mesAnio}`;
  const h = exigirFecha(p.hasta);
  if (d.getUTCFullYear() !== h.getUTCFullYear())
    return `Del ${dia(p.desde, true)} al ${dia(p.hasta, true)}`;
  if (d.getUTCMonth() !== h.getUTCMonth())
    return `Del ${dia(p.desde, false)} al ${dia(p.hasta, true)}`;
  return `Del ${d.getUTCDate()} al ${dia(p.hasta, true)}`;
}

// Acumulados -------------------------------------------------------------------------------------

const esPesos = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Un préstamo no anulado con sus ciclos en orden y lo abonado a cada ciclo, con su fecha. */
interface PrestamoCierre {
  trabajadorId: string | null;
  /** El préstamo quedó pagado (su último ciclo está cerrado). */
  pagado: boolean;
  ciclos: CicloCierre[];
  /** Abonos de cada ciclo (mismo orden que `ciclos`). */
  abonos: AbonoCierre[][];
}

/** Acumulado de un grupo hasta un día. */
interface Acumulado {
  prestado: number;
  desembolsos: number;
  cobrado: number;
  capital: number;
  dueno: number;
}

function vacio(): Acumulado {
  return { prestado: 0, desembolsos: 0, cobrado: 0, capital: 0, dueno: 0 };
}

/**
 * Lo abonado a cada ciclo hasta un día, su parte del dueño y el capital recuperado, con las reglas
 * de `resumenCaja` (capital real que pasa de un ciclo al siguiente).
 */
function repartoHasta(
  p: PrestamoCierre,
  fecha: string,
): { abonado: number; dueno: number; capital: number } {
  let abonado = 0;
  let dueno = 0;
  let capital = 0;
  let real = 0;
  p.ciclos.forEach((c, i) => {
    const ab = p.abonos[i].reduce((s, a) => (a.fecha <= fecha ? s + a.valor : s), 0);
    const suyo = parteDelDueno(ab, c.total, c.interesTrabajador);
    const totalDueno = c.total - c.interesTrabajador;
    real += c.entregado ?? 0;
    const parte =
      suyo >= totalDueno ? real : Math.min(real, Math.round((suyo * real) / totalDueno));
    real -= parte;
    abonado += ab;
    dueno += suyo;
    capital += parte;
  });
  return { abonado, dueno, capital };
}

function prepararPrestamos(datos: DatosCierre): Map<string, PrestamoCierre> {
  const prestamos = new Map<string, PrestamoCierre>();
  const anulados = new Set<string>();
  for (const c of datos.ciclos) {
    if (c.estado === "anulado") {
      anulados.add(c.prestamoId);
      continue;
    }
    if (
      !esPesos(c.total) ||
      c.total === 0 ||
      !esPesos(c.interesTrabajador) ||
      c.interesTrabajador >= c.total
    ) {
      throw new ErrorCaja(
        `El ciclo ${c.ciclo} de un préstamo tiene valores que no son pesos enteros.`,
      );
    }
    if (c.entregado === null || !esPesos(c.entregado)) {
      throw new ErrorCaja(
        `Falta el dinero entregado en el ciclo ${c.ciclo} de un préstamo; revisa su historial.`,
      );
    }
    if (c.enCaja && (c.desembolso === null || !leerFechaIso(c.desembolso))) {
      throw new ErrorCaja(
        `Falta la fecha del ciclo ${c.ciclo} de un préstamo; revisa su historial.`,
      );
    }
    const p = prestamos.get(c.prestamoId) ?? {
      trabajadorId: c.trabajadorId,
      pagado: false,
      ciclos: [],
      abonos: [],
    };
    p.ciclos.push(c);
    prestamos.set(c.prestamoId, p);
  }
  for (const p of prestamos.values()) {
    p.ciclos.sort((a, b) => a.ciclo - b.ciclo);
    p.ciclos.forEach((c, i) => {
      if (c.ciclo !== i + 1) {
        throw new ErrorCaja(
          "Los ciclos de un préstamo no van seguidos desde el 1; revisa su historial.",
        );
      }
    });
    p.abonos = p.ciclos.map(() => []);
    // Como en la caja, el estado del préstamo es el de su último ciclo.
    p.pagado = (p.ciclos.at(-1) as CicloCierre).estado === "pagado";
  }
  for (const a of datos.abonos) {
    if (!esPesos(a.valor) || a.valor === 0 || !leerFechaIso(a.fecha)) {
      throw new ErrorCaja("Un abono no tiene un valor en pesos enteros o una fecha válida.");
    }
    if (anulados.has(a.prestamoId)) continue;
    const p = prestamos.get(a.prestamoId);
    const lista = p?.abonos[a.ciclo - 1];
    if (!lista)
      throw new ErrorCaja(
        "Hay un abono de un préstamo o ciclo que no existe; revisa su historial.",
      );
    lista.push(a);
  }
  return prestamos;
}

/** Calcula los cierres de los periodos que se pidan sobre los mismos datos. */
export function calculadoraDeCierres(datos: DatosCierre): (periodo: Periodo) => Cierre {
  const prestamos = prepararPrestamos(datos);
  for (const m of datos.movimientos) {
    if (!esPesos(m.valor) || m.valor === 0 || !leerFechaIso(m.fecha)) {
      throw new ErrorCaja(
        "Cada movimiento de caja debe ser un número entero de pesos mayor que cero, con fecha.",
      );
    }
    if (m.tipo !== "ingreso" && m.tipo !== "retiro") {
      throw new ErrorCaja("Un movimiento de caja no es ingreso ni retiro.");
    }
  }
  for (const p of datos.pagos) {
    if (!esPesos(p.valor) || p.valor === 0 || !leerFechaIso(p.fecha)) {
      throw new ErrorCaja(
        "Cada pago a un trabajador debe ser un número entero de pesos mayor que cero, con fecha.",
      );
    }
  }
  const inicio = datos.inicioCaja;
  if (inicio !== null) exigirFecha(inicio);

  const MIN = "0000-01-01";

  // Trabajadores en el orden en que aparecen (préstamos y luego pagos).
  const trabajadores: string[] = [];
  const agregar = (id: string | null) => {
    if (id !== null && !trabajadores.includes(id)) trabajadores.push(id);
  };
  for (const p of prestamos.values()) agregar(p.trabajadorId);
  for (const p of datos.pagos) agregar(p.trabajadorId);

  /** Lo que pasó por la caja hasta un día, incluido, por grupo (clave "" = el dueño). */
  function hasta(fecha: string): Map<string, Acumulado> {
    const grupos = new Map<string, Acumulado>([["", vacio()]]);
    for (const t of trabajadores) grupos.set(t, vacio());
    if (inicio === null) return grupos;
    const antes = mas(inicio, -1);
    const corte = fecha < antes ? antes : fecha;
    for (const p of prestamos.values()) {
      const g = grupos.get(p.trabajadorId ?? "") as Acumulado;
      for (const c of p.ciclos) {
        if (c.enCaja && (c.desembolso as string) <= fecha) {
          g.prestado += c.entregado as number;
          g.desembolsos += 1;
        }
      }
      // Lo de la caja es lo acumulado hasta el corte menos lo de antes de abrirla.
      const fin = repartoHasta(p, corte);
      const previo = repartoHasta(p, antes);
      g.cobrado += fin.abonado - previo.abonado;
      g.dueno += fin.dueno - previo.dueno;
      g.capital += fin.capital - previo.capital;
    }
    return grupos;
  }

  /**
   * Día en que se cerró cada ciclo (null si sigue abierto): el día en que salió el dinero del ciclo
   * siguiente, o el del último abono si el préstamo quedó pagado. Sin fecha conocida (ciclo
   * siguiente de antes de abrir la caja, o pagado sin abonos) se toma como cerrado desde siempre.
   */
  function diaDeCierre(p: PrestamoCierre, i: number): string | null {
    if (i < p.ciclos.length - 1) return p.ciclos[i + 1].desembolso ?? MIN;
    if (!p.pagado) return null;
    return p.abonos[i].reduce((ultimo, a) => (a.fecha > ultimo ? a.fecha : ultimo), MIN);
  }

  /**
   * Parte del trabajador de lo abonado en caja a cada ciclo cerrado, con su día de cierre: lo que
   * se le debe desde ese día. Con el reparto acumulado de src/lib/caja.ts (todo menos lo de antes).
   */
  const debidos: { trabajadorId: string; dia: string; valor: number }[] = [];
  if (inicio !== null) {
    const antes = mas(inicio, -1);
    for (const p of prestamos.values()) {
      if (p.trabajadorId === null) continue;
      p.ciclos.forEach((c, i) => {
        const dia = diaDeCierre(p, i);
        if (dia === null) return;
        const todo = p.abonos[i].reduce((s, a) => s + a.valor, 0);
        const previo = p.abonos[i].reduce((s, a) => (a.fecha <= antes ? s + a.valor : s), 0);
        const delTrabajador = (ab: number) => ab - parteDelDueno(ab, c.total, c.interesTrabajador);
        const valor = delTrabajador(todo) - delTrabajador(previo);
        debidos.push({ trabajadorId: p.trabajadorId as string, dia, valor });
      });
    }
  }

  function suma<T extends { fecha: string; valor: number }>(
    lista: T[],
    desde: string,
    hastaDia: string,
    si: (x: T) => boolean,
  ) {
    return lista.reduce(
      (s, x) => (x.fecha >= desde && x.fecha <= hastaDia && si(x) ? s + x.valor : s),
      0,
    );
  }

  /** Efectivo en caja y deuda con cada trabajador al final de un día. */
  function saldos(fecha: string, grupos: Map<string, Acumulado>) {
    let efectivo =
      suma(datos.movimientos, MIN, fecha, (m) => m.tipo === "ingreso") -
      suma(datos.movimientos, MIN, fecha, (m) => m.tipo === "retiro") -
      suma(datos.pagos, MIN, fecha, () => true);
    const deudas = new Map<string, number>();
    for (const [clave, g] of grupos) {
      efectivo += g.cobrado - g.prestado;
      if (clave !== "") {
        const debido = debidos.reduce(
          (s, d) => (d.trabajadorId === clave && d.dia <= fecha ? s + d.valor : s),
          0,
        );
        deudas.set(clave, debido - suma(datos.pagos, MIN, fecha, (p) => p.trabajadorId === clave));
      }
    }
    return { efectivo, deudas };
  }

  function cuenta(fin: Acumulado, ini: Acumulado): CuentaCierre {
    const cobrado = fin.cobrado - ini.cobrado;
    const dueno = fin.dueno - ini.dueno;
    const capital = fin.capital - ini.capital;
    return {
      prestado: fin.prestado - ini.prestado,
      desembolsos: fin.desembolsos - ini.desembolsos,
      cobrado,
      capital,
      gananciaDueno: dueno - capital,
      parteTrabajador: cobrado - dueno,
    };
  }

  return (periodo: Periodo) => {
    exigirFecha(periodo.desde);
    exigirFecha(periodo.hasta);
    if (periodo.hasta < periodo.desde) throw new ErrorCaja("El periodo termina antes de empezar.");
    const diaAntes = mas(periodo.desde, -1);
    const ini = hasta(diaAntes);
    const fin = hasta(periodo.hasta);
    const saldoIni = saldos(diaAntes, ini);
    const saldoFin = saldos(periodo.hasta, fin);

    const dueno = cuenta(fin.get("") as Acumulado, ini.get("") as Acumulado);
    const total: CuentaCierre = { ...dueno };
    const porTrabajador: CierreTrabajador[] = trabajadores.map((t) => {
      const c = cuenta(fin.get(t) as Acumulado, ini.get(t) as Acumulado);
      for (const k of Object.keys(total) as (keyof CuentaCierre)[]) total[k] += c[k];
      return {
        trabajadorId: t,
        ...c,
        debido: debidos.reduce(
          (s, d) =>
            d.trabajadorId === t && d.dia >= periodo.desde && d.dia <= periodo.hasta
              ? s + d.valor
              : s,
          0,
        ),
        pagado: suma(datos.pagos, periodo.desde, periodo.hasta, (p) => p.trabajadorId === t),
        deudaAlInicio: saldoIni.deudas.get(t) as number,
        deudaAlCierre: saldoFin.deudas.get(t) as number,
      };
    });
    const sumaDeudas = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0);

    return {
      periodo,
      ...total,
      cajaAlInicio: saldoIni.efectivo,
      cajaAlCierre: saldoFin.efectivo,
      ingresos: suma(datos.movimientos, periodo.desde, periodo.hasta, (m) => m.tipo === "ingreso"),
      retiros: suma(datos.movimientos, periodo.desde, periodo.hasta, (m) => m.tipo === "retiro"),
      pagadoTrabajadores: suma(datos.pagos, periodo.desde, periodo.hasta, () => true),
      debidoTrabajadores: porTrabajador.reduce((s, t) => s + t.debido, 0),
      deudaAlInicio: sumaDeudas(saldoIni.deudas),
      deudaAlCierre: sumaDeudas(saldoFin.deudas),
      dueno,
      trabajadores: porTrabajador,
    };
  };
}

/** El cierre de un periodo. */
export function cierreDe(datos: DatosCierre, periodo: Periodo): Cierre {
  return calculadoraDeCierres(datos)(periodo);
}
