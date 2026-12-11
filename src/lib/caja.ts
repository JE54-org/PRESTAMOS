/**
 * Caja y resumen financiero de la cartera (R-14). Funciones puras, pesos enteros.
 *
 * Reglas (ver Docs/decisiones.md, T-12):
 * - La caja empieza el día del primer movimiento (el primer ingreso del prestamista). Lo prestado
 *   antes de ese día es capital que ya estaba invertido ("capital previo"): no sale de la caja. Los
 *   abonos de antes de ese día tampoco entran: ya están dentro del primer ingreso. Desde ese día,
 *   lo prestado resta y lo abonado suma. La vista `ciclos_caja` dice qué pasó por la caja.
 * - Disponible para prestar = ingresos − retiros − lo prestado desde que abrió la caja + lo abonado
 *   desde que abrió la caja.
 * - Cada abono se reparte entre capital e interés en la proporción del ciclo: la parte de capital
 *   es abono × (capital real del ciclo / total del ciclo). El capital real es el dinero que de
 *   verdad salió de la caja y no ha vuelto: en el ciclo 1 el capital; en una renovación, el capital
 *   real que quedaba más lo entregado. Así el interés que se "rueda" a una renovación no se cuenta
 *   como capital. Si el ciclo se paga completo, se recupera todo su capital real (sin redondeos).
 * - Capital en la calle = capital real que queda en los préstamos activos.
 * - Por cobrar = saldo del ciclo vigente de los préstamos activos.
 * - Total sin ganancia = disponible + capital en la calle; total con ganancia = disponible + por
 *   cobrar.
 * - Ganancia esperada = cobrado + por cobrar − entregado; ganancia cobrada = cobrado − capital
 *   recuperado. Rentabilidad = ganancia / dinero entregado (esperada y ya ganada). La ganancia es
 *   solo lo que dejan los préstamos (todos, de antes o después de abrir la caja); los ingresos del
 *   prestamista son capital, no ganancia.
 * - Los préstamos anulados no cuentan (fueron un error). Un préstamo "pagado" ya no tiene nada por
 *   cobrar ni capital en la calle, aunque le faltara plata: ese capital perdido baja la ganancia
 *   esperada y también la cobrada.
 * - Préstamos de un trabajador (R-15, T-13): todo lo anterior se calcula solo con la parte del
 *   dueño (src/lib/reparto.ts). El total del ciclo es el total menos el interés del trabajador y lo
 *   abonado es la parte del dueño de cada abono. La ganancia del trabajador va aparte.
 * - Cierres y liquidación (R-18, T-17): todo abono entra completo a la caja. Efectivo en caja =
 *   ingresos − retiros − pagos a trabajadores − lo prestado desde que abrió + todo lo abonado desde
 *   que abrió. Disponible para prestar = efectivo − la parte de los trabajadores: lo que es del
 *   dueño.
 * - Al trabajador se le paga solo lo de préstamos cerrados (T-21, decisión del responsable del
 *   2026-12-11). Un ciclo se cierra cuando el préstamo queda pagado o cuando se renueva (el ciclo
 *   anterior). Deuda con los trabajadores = su parte de lo abonado desde que abrió la caja en
 *   ciclos cerrados − lo que se les pagó. Su parte de lo abonado en ciclos abiertos queda
 *   "guardada" en la caja: no es del dueño ni se le debe todavía. Efectivo = disponible + deuda +
 *   guardado.
 * - La parte del dueño de lo abonado desde que abrió la caja es la de todo lo abonado menos la de
 *   lo abonado antes de abrir (acumulados, con el redondeo de src/lib/reparto.ts): así la parte del
 *   trabajador en caja más la del dueño da exactamente lo abonado en caja.
 */

import { leerFechaIso } from "./fechas";
import { ErrorPrestamo, formatearPesos, leerPesos } from "./prestamo";
import { parteDelDueno } from "./reparto";

export type EstadoPrestamoCaja = "activo" | "pagado" | "anulado";

/** Un ciclo de un préstamo, como lo da la vista `ciclos_caja`. */
export interface CicloCaja {
  prestamoId: string;
  estado: EstadoPrestamoCaja;
  ciclo: number;
  /** Total del ciclo (suma de sus cuotas). */
  total: number;
  /** Lo abonado en este ciclo. */
  abonado: number;
  /** Dinero que se entregó al empezar el ciclo; null si no quedó registrado. */
  entregado: number | null;
  /** El ciclo empezó con la caja abierta (su dinero salió de la caja). */
  enCaja: boolean;
  /** Lo abonado en este ciclo desde el día en que abrió la caja (entró a la caja). */
  abonadoEnCaja: number;
  /** Trabajador del préstamo; null si es del dueño. */
  trabajadorId: string | null;
  /** Parte del interés del ciclo que es del trabajador (0 si el préstamo es del dueño). */
  interesTrabajador: number;
}

export type TipoMovimiento = "ingreso" | "retiro";

export interface MovimientoCaja {
  tipo: TipoMovimiento;
  valor: number;
}

/** Un pago del dueño a un trabajador por su parte de lo cobrado (R-18). */
export interface PagoTrabajador {
  trabajadorId: string;
  valor: number;
}

export interface ResumenCaja {
  ingresos: number;
  retiros: number;
  /** Dinero entregado en préstamos (capitales y lo entregado en renovaciones), de siempre. */
  entregado: number;
  /** Lo entregado antes de abrir la caja: capital que ya estaba invertido. */
  capitalPrevio: number;
  /** Lo prestado desde que abrió la caja (salió de ella). */
  prestadoEnCaja: number;
  /** Lo abonado desde que abrió la caja (entró a ella). */
  cobradoEnCaja: number;
  /** Abonos recibidos. */
  cobrado: number;
  /** Lo pagado a los trabajadores (salió de la caja). */
  pagadoTrabajadores: number;
  /** Efectivo en la caja: incluye lo que se les debe a los trabajadores. */
  efectivo: number;
  /** Lo que se les debe a los trabajadores: su parte de lo cobrado en caja en ciclos cerrados − lo pagado. */
  deudaTrabajadores: number;
  /** Su parte de lo cobrado en caja en ciclos abiertos: se les debe cuando el ciclo se cierre. */
  guardadoTrabajadores: number;
  /** Efectivo disponible para prestar: efectivo − deuda con los trabajadores − lo guardado para ellos (puede ser negativo si falta registrar ingresos). */
  disponible: number;
  porCobrar: number;
  capitalEnCalle: number;
  interesPorCobrar: number;
  totalSinGanancia: number;
  totalConGanancia: number;
  gananciaEsperada: number;
  gananciaCobrada: number;
  /** Ganancia esperada / entregado (0,3 = 30 %); null si no se ha prestado nada. */
  rentabilidadEsperada: number | null;
  /** Ganancia cobrada / entregado; null si no se ha prestado nada. */
  rentabilidadCobrada: number | null;
  /** Préstamos activos. */
  prestamosActivos: number;
  /** Interés de los préstamos de los trabajadores que es de ellos, esperado (no entra a la caja). */
  gananciaTrabajadores: number;
  /** De ese interés, lo que ya cobraron. */
  gananciaTrabajadoresCobrada: number;
}

/** Error en los datos de la caja; el mensaje se puede mostrar. */
export class ErrorCaja extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorCaja";
  }
}

const esPesos = (n: number) => Number.isSafeInteger(n) && n >= 0;

function revisarCiclo(c: CicloCaja): number {
  if (
    !esPesos(c.total) ||
    c.total === 0 ||
    !esPesos(c.abonado) ||
    !esPesos(c.abonadoEnCaja) ||
    c.abonadoEnCaja > c.abonado ||
    !esPesos(c.interesTrabajador)
  ) {
    throw new ErrorCaja(
      `El ciclo ${c.ciclo} de un préstamo tiene valores que no son pesos enteros.`,
    );
  }
  if (c.interesTrabajador >= c.total) {
    throw new ErrorCaja(
      `El ciclo ${c.ciclo} de un préstamo da al trabajador un interés que no cabe en su total.`,
    );
  }
  if (c.entregado === null || !esPesos(c.entregado)) {
    throw new ErrorCaja(
      `Falta el dinero entregado en el ciclo ${c.ciclo} de un préstamo; revisa su historial.`,
    );
  }
  return c.entregado;
}

function revisarPagos(pagos: PagoTrabajador[]): number {
  let total = 0;
  for (const p of pagos) {
    if (!esPesos(p.valor) || p.valor === 0) {
      throw new ErrorCaja(
        "Cada pago a un trabajador debe ser un número entero de pesos mayor que cero.",
      );
    }
    total += p.valor;
  }
  return total;
}

/** El último ciclo de cada préstamo (para saber cuáles ciclos ya se cerraron por renovación). */
function ultimosCiclos(ciclos: readonly CicloCaja[]): Map<string, number> {
  const ultimos = new Map<string, number>();
  for (const c of ciclos)
    ultimos.set(c.prestamoId, Math.max(ultimos.get(c.prestamoId) ?? 0, c.ciclo));
  return ultimos;
}

/**
 * Un ciclo cerrado (T-21): su préstamo quedó pagado o se renovó después (no es el último ciclo).
 * Un préstamo anulado no cuenta, ni abierto ni cerrado.
 */
export function cicloCerrado(c: CicloCaja, ultimoCiclo: number): boolean {
  return c.estado === "pagado" || (c.estado === "activo" && c.ciclo < ultimoCiclo);
}

/**
 * Lo que se le debe a cada trabajador: su parte de lo abonado desde que abrió la caja en ciclos
 * cerrados (T-21) menos lo que se le ha pagado. Solo aparecen los trabajadores con préstamos o
 * pagos (con 0 si todavía no se le debe nada).
 */
export function deudasConTrabajadores(
  ciclos: CicloCaja[],
  pagos: PagoTrabajador[],
): Map<string, number> {
  revisarPagos(pagos);
  const ultimos = ultimosCiclos(ciclos);
  const deudas = new Map<string, number>();
  for (const c of ciclos) {
    if (c.estado === "anulado" || c.trabajadorId === null) continue;
    revisarCiclo(c);
    const parte = cicloCerrado(c, ultimos.get(c.prestamoId) as number)
      ? c.abonadoEnCaja - parteEnCajaDelDueno(c)
      : 0;
    deudas.set(c.trabajadorId, (deudas.get(c.trabajadorId) ?? 0) + parte);
  }
  for (const p of pagos) deudas.set(p.trabajadorId, (deudas.get(p.trabajadorId) ?? 0) - p.valor);
  return deudas;
}

/** Resumen de la caja con los ciclos de todos los préstamos, los movimientos y los pagos a trabajadores. */
export function resumenCaja(
  ciclos: CicloCaja[],
  movimientos: MovimientoCaja[],
  pagos: PagoTrabajador[] = [],
): ResumenCaja {
  const pagadoTrabajadores = revisarPagos(pagos);
  let ingresos = 0;
  let retiros = 0;
  for (const m of movimientos) {
    if (!esPesos(m.valor) || m.valor === 0) {
      throw new ErrorCaja(
        "Cada movimiento de caja debe ser un número entero de pesos mayor que cero.",
      );
    }
    if (m.tipo === "ingreso") ingresos += m.valor;
    else if (m.tipo === "retiro") retiros += m.valor;
    else throw new ErrorCaja("Un movimiento de caja no es ingreso ni retiro.");
  }

  const porPrestamo = new Map<string, CicloCaja[]>();
  for (const c of ciclos) {
    if (c.estado === "anulado") continue;
    const lista = porPrestamo.get(c.prestamoId) ?? [];
    lista.push(c);
    porPrestamo.set(c.prestamoId, lista);
  }

  let entregado = 0;
  let capitalPrevio = 0;
  /** Lo que salió de la caja (prestado desde que abrió) y lo que volvió a ella (abonos desde entonces). */
  let salioDeCaja = 0;
  let volvioACaja = 0;
  let cobrado = 0;
  let recuperado = 0;
  /** Capital que no volvió de préstamos cerrados como pagados con faltante (pérdida). */
  let perdido = 0;
  let porCobrar = 0;
  let capitalEnCalle = 0;
  let prestamosActivos = 0;
  let gananciaTrabajadores = 0;
  let gananciaTrabajadoresCobrada = 0;
  /**
   * Parte de los trabajadores de lo abonado desde que abrió la caja (entró completo a la caja), en
   * ciclos cerrados (se les debe) y abiertos (queda guardada hasta que el ciclo se cierre; T-21).
   */
  let delTrabajadorCerrado = 0;
  let delTrabajadorAbierto = 0;

  for (const lista of porPrestamo.values()) {
    lista.sort((a, b) => a.ciclo - b.ciclo);
    lista.forEach((c, i) => {
      if (c.ciclo !== i + 1) {
        throw new ErrorCaja(
          "Los ciclos de un préstamo no van seguidos desde el 1; revisa su historial.",
        );
      }
    });

    const ultimo = lista[lista.length - 1];
    const activo = ultimo.estado === "activo";
    let real = 0;
    let vigente: CicloCaja = lista[0];
    for (const original of lista) {
      const salio = revisarCiclo(original);
      // Desde aquí, solo la parte del dueño (en un préstamo propio es todo).
      const c = delDueno(original);
      const delTrabajador = original.abonado - c.abonado;
      gananciaTrabajadoresCobrada += delTrabajador;
      gananciaTrabajadores +=
        activo && original === ultimo ? original.interesTrabajador : delTrabajador;
      entregado += salio;
      if (c.enCaja) salioDeCaja += salio;
      else capitalPrevio += salio;
      real += salio;
      cobrado += c.abonado;
      volvioACaja += c.abonadoEnCaja;
      const delTrabajadorEnCaja = original.abonadoEnCaja - c.abonadoEnCaja;
      if (activo && original === ultimo) delTrabajadorAbierto += delTrabajadorEnCaja;
      else delTrabajadorCerrado += delTrabajadorEnCaja;
      const parte =
        c.abonado >= c.total ? real : Math.min(real, Math.round((c.abonado * real) / c.total));
      recuperado += parte;
      real -= parte;
      vigente = c;
    }

    if (activo) {
      prestamosActivos += 1;
      porCobrar += Math.max(0, vigente.total - vigente.abonado);
      capitalEnCalle += real;
    } else {
      perdido += real;
    }
  }

  const disponible = ingresos - retiros - salioDeCaja + volvioACaja;
  const deudaTrabajadores = delTrabajadorCerrado - pagadoTrabajadores;
  const gananciaEsperada = cobrado + porCobrar - entregado;
  // La pérdida baja también la ganancia cobrada: así ganancia cobrada + interés por cobrar =
  // ganancia esperada, también con préstamos cerrados con faltante.
  const gananciaCobrada = cobrado - recuperado - perdido;
  return {
    ingresos,
    retiros,
    entregado,
    capitalPrevio,
    prestadoEnCaja: salioDeCaja,
    cobradoEnCaja: volvioACaja,
    cobrado,
    pagadoTrabajadores,
    efectivo: disponible + deudaTrabajadores + delTrabajadorAbierto,
    deudaTrabajadores,
    guardadoTrabajadores: delTrabajadorAbierto,
    disponible,
    porCobrar,
    capitalEnCalle,
    interesPorCobrar: porCobrar - capitalEnCalle,
    totalSinGanancia: disponible + capitalEnCalle,
    totalConGanancia: disponible + porCobrar,
    gananciaEsperada,
    gananciaCobrada,
    rentabilidadEsperada: entregado > 0 ? gananciaEsperada / entregado : null,
    rentabilidadCobrada: entregado > 0 ? gananciaCobrada / entregado : null,
    prestamosActivos,
    gananciaTrabajadores,
    gananciaTrabajadoresCobrada,
  };
}

/** El ciclo visto por el dueño: sin el interés del trabajador ni su parte de lo abonado. */
function delDueno(c: CicloCaja): CicloCaja {
  if (c.interesTrabajador === 0) return c;
  return {
    ...c,
    total: c.total - c.interesTrabajador,
    abonado: parteDelDueno(c.abonado, c.total, c.interesTrabajador),
    abonadoEnCaja: parteEnCajaDelDueno(c),
  };
}

/**
 * La parte del dueño de lo abonado desde que abrió la caja: la de todo lo abonado menos la de lo
 * abonado antes (acumulados), para que con la del trabajador sume exactamente lo abonado en caja.
 */
function parteEnCajaDelDueno(c: CicloCaja): number {
  if (c.interesTrabajador === 0) return c.abonadoEnCaja;
  return (
    parteDelDueno(c.abonado, c.total, c.interesTrabajador) -
    parteDelDueno(c.abonado - c.abonadoEnCaja, c.total, c.interesTrabajador)
  );
}

/** Lo que lleva un trabajador: sus préstamos, lo que le deben sus clientes y la ganancia de cada uno. */
export interface ResumenTrabajador {
  prestamosActivos: number;
  /** Lo que sus clientes deben todavía (cuotas completas, con el interés de los dos). */
  porCobrarClientes: number;
  /** Tu capital que está en la calle en sus préstamos. */
  capitalEnCalle: number;
  /** Tu ganancia esperada y ya cobrada en sus préstamos. */
  gananciaDueno: number;
  gananciaDuenoCobrada: number;
  /** La ganancia del trabajador, esperada y ya cobrada. */
  gananciaTrabajador: number;
  gananciaTrabajadorCobrada: number;
  /** Lo que espera ganar: su interés de los ciclos abiertos de sus préstamos activos (T-21). */
  gananciaTrabajadorEspera: number;
  /** Lo que ya ganó: su parte de lo abonado en ciclos cerrados (pagados o renovados; T-21). */
  gananciaTrabajadorGanada: number;
}

/**
 * Resumen de cada trabajador con los ciclos de la vista `ciclos_caja`. Las cifras del dueño son las
 * de `resumenCaja` con solo los préstamos de ese trabajador (sin movimientos de caja).
 */
export function resumenTrabajadores(ciclos: CicloCaja[]): Map<string, ResumenTrabajador> {
  const porTrabajador = new Map<string, CicloCaja[]>();
  for (const c of ciclos) {
    if (c.trabajadorId === null) continue;
    const lista = porTrabajador.get(c.trabajadorId) ?? [];
    lista.push(c);
    porTrabajador.set(c.trabajadorId, lista);
  }

  const resumenes = new Map<string, ResumenTrabajador>();
  for (const [trabajadorId, lista] of porTrabajador) {
    const r = resumenCaja(lista, []);
    // Lo que deben sus clientes: el saldo completo del ciclo vigente de cada préstamo activo.
    const vigentes = new Map<string, CicloCaja>();
    for (const c of lista) {
      const otro = vigentes.get(c.prestamoId);
      if (!otro || c.ciclo > otro.ciclo) vigentes.set(c.prestamoId, c);
    }
    let porCobrarClientes = 0;
    let espera = 0;
    for (const c of vigentes.values()) {
      if (c.estado !== "activo") continue;
      porCobrarClientes += Math.max(0, c.total - c.abonado);
      espera += c.interesTrabajador;
    }
    let ganada = 0;
    for (const c of lista) {
      const ultimo = (vigentes.get(c.prestamoId) as CicloCaja).ciclo;
      if (cicloCerrado(c, ultimo)) {
        ganada += c.abonado - parteDelDueno(c.abonado, c.total, c.interesTrabajador);
      }
    }
    resumenes.set(trabajadorId, {
      prestamosActivos: r.prestamosActivos,
      porCobrarClientes,
      capitalEnCalle: r.capitalEnCalle,
      gananciaDueno: r.gananciaEsperada,
      gananciaDuenoCobrada: r.gananciaCobrada,
      gananciaTrabajador: r.gananciaTrabajadores,
      gananciaTrabajadorCobrada: r.gananciaTrabajadoresCobrada,
      gananciaTrabajadorEspera: espera,
      gananciaTrabajadorGanada: ganada,
    });
  }
  return resumenes;
}

/** Rentabilidad como texto: 0,3 → "30 %"; 0,1234 → "12,3 %". */
export function formatearRentabilidad(valor: number | null): string {
  if (valor === null) return "—";
  // Redondeado a un decimal; "+ 0" evita mostrar "-0 %" con una pérdida muy pequeña.
  const porcentaje = Math.round(valor * 1000) / 10 + 0;
  return `${porcentaje.toLocaleString("es-CO", { maximumFractionDigits: 1 })} %`;
}

export interface FormularioMovimiento {
  tipo: string;
  monto: string;
  fecha: string;
  nota: string;
}

export type CampoMovimiento = keyof FormularioMovimiento;

export type ErroresMovimiento = Partial<Record<CampoMovimiento, string>>;

export interface MovimientoNuevo {
  tipo: TipoMovimiento;
  valor: number;
  fecha: string;
  nota: string | null;
}

/** Tope de un movimiento: protege de un cero de más (la base tiene el mismo límite). */
export const MOVIMIENTO_MAXIMO = 1_000_000_000;

/** Largo máximo de la nota de un movimiento (la base tiene el mismo límite). */
export const NOTA_MAXIMA = 120;

export type ResultadoMovimiento =
  { ok: true; valor: MovimientoNuevo } | { ok: false; errores: ErroresMovimiento };

/**
 * Valida un ingreso o retiro. `hoy` es la fecha de hoy en Colombia (AAAA-MM-DD): la fecha puede
 * ser de antes (dinero que se metió y no se había registrado) pero no futura.
 */
export function validarMovimiento(entrada: FormularioMovimiento, hoy: string): ResultadoMovimiento {
  const errores: ErroresMovimiento = {};

  const tipo = entrada.tipo as TipoMovimiento;
  if (tipo !== "ingreso" && tipo !== "retiro") errores.tipo = "Elige si es un ingreso o un retiro.";

  let valor = 0;
  if (entrada.monto.trim() === "") {
    errores.monto = "Escribe el monto.";
  } else {
    try {
      valor = leerPesos(entrada.monto);
      if (valor <= 0) errores.monto = "El monto debe ser mayor que cero.";
      else if (valor > MOVIMIENTO_MAXIMO) {
        errores.monto = `El monto máximo es ${formatearPesos(MOVIMIENTO_MAXIMO)}.`;
      }
    } catch (e) {
      if (!(e instanceof ErrorPrestamo)) throw e;
      errores.monto = e.message;
    }
  }

  const fecha = entrada.fecha.trim();
  if (!leerFechaIso(fecha)) errores.fecha = "Elige la fecha.";
  else if (fecha > hoy) errores.fecha = "La fecha no puede ser después de hoy.";

  const nota = entrada.nota.trim().replace(/\s+/g, " ");
  if (nota.length > NOTA_MAXIMA) errores.nota = `La nota tiene máximo ${NOTA_MAXIMA} letras.`;

  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { tipo, valor, fecha, nota: nota === "" ? null : nota } };
}

/** Lee el formulario de un movimiento; lo que no sea texto (o falte) cuenta como vacío. */
export function leerFormularioMovimiento(formulario: FormData): FormularioMovimiento {
  const leer = (campo: CampoMovimiento) => {
    const v = formulario.get(campo);
    return typeof v === "string" ? v : "";
  };
  return { tipo: leer("tipo"), monto: leer("monto"), fecha: leer("fecha"), nota: leer("nota") };
}
