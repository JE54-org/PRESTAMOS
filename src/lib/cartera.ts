/**
 * Abonos y mora (R-04, R-05). Funciones puras, pesos enteros, fechas AAAA-MM-DD.
 *
 * Reglas (ver Docs/decisiones.md):
 * - Un abono puede ser de cualquier valor y se aplica a la cuota más antigua primero; lo que
 *   sobra pasa a la siguiente (abonos parciales, exactos y adelantados).
 * - Una cuota está en mora desde el día siguiente a su vencimiento: la que vence hoy todavía no.
 *   Los días de atraso son hoy − vencimiento. No hay recargo ni interés de mora.
 * - Para calcular el estado a una fecha solo cuentan los abonos hechos hasta esa fecha.
 * - Un abono nuevo no puede pasar del saldo, ni tener fecha futura o anterior al desembolso.
 *
 * Cómo se llaman (T-07, T-11):
 * - Con las cuotas y abonos de UN solo ciclo (el vigente) y el desembolso de ese ciclo: si se
 *   mezclan ciclos, abonos de una renovación anterior pagarían cuotas de la nueva.
 * - `hoy` sale de `fechaEnColombia(new Date())`, no de la fecha UTC: desde las 19:00 de Bogotá
 *   la fecha UTC ya es mañana y adelantaría la mora.
 * - `validarAbono` compara con el saldo que recibe; al guardar, el servidor debe volver a validar
 *   dentro de una transacción para que dos abonos simultáneos no pasen del saldo.
 */

import { leerFechaIso } from "./fechas";
import { ErrorPrestamo, formatearPesos, type Cuota } from "./prestamo";

export interface Abono {
  valor: number;
  /** Fecha del pago, AAAA-MM-DD. */
  fecha: string;
}

export type EstadoCuota = "pagada" | "parcial" | "pendiente" | "vencida";

export interface CuotaConEstado extends Cuota {
  /** Lo abonado a esta cuota. */
  pagado: number;
  /** Lo que falta de esta cuota. */
  pendiente: number;
  estado: EstadoCuota;
  /** Días desde el vencimiento si está vencida; 0 si no. */
  diasAtraso: number;
}

export interface EstadoPrestamo {
  cuotas: CuotaConEstado[];
  total: number;
  /** Abonado hasta la fecha, sin contar lo que pase del total. */
  pagado: number;
  saldo: number;
  /** Lo que falta de las cuotas vencidas (lo que está en mora). */
  vencido: number;
  cuotasVencidas: number;
  /** Atraso de la cuota vencida más antigua; 0 si está al día. */
  diasAtraso: number;
  /** Lo abonado de más sobre el total (no debería pasar; se muestra en vez de esconderlo). */
  excedente: number;
}

const MS_DIA = 86_400_000;

function leerFecha(texto: string, nombre: string): number {
  const fecha = leerFechaIso(texto);
  if (!fecha) throw new ErrorPrestamo(`La fecha ${nombre} no es válida (AAAA-MM-DD).`);
  return fecha.getTime();
}

/** Días de `desde` a `hasta` (negativo si `hasta` es anterior). */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((leerFecha(hasta, "final") - leerFecha(desde, "inicial")) / MS_DIA);
}

/**
 * Estado del préstamo a la fecha `hoy` (R-04, R-05): reparte los abonos hechos hasta esa fecha
 * entre las cuotas, de la más antigua a la más nueva, y marca la mora.
 */
export function estadoPrestamo(cuotas: Cuota[], abonos: Abono[], hoy: string): EstadoPrestamo {
  leerFecha(hoy, "de hoy");
  const numeros = new Set<number>();
  for (const c of cuotas) {
    if (!Number.isSafeInteger(c.valor) || c.valor <= 0) {
      throw new ErrorPrestamo("Cada cuota debe ser un número entero de pesos mayor que cero.");
    }
    leerFecha(c.vence, "de vencimiento de la cuota");
    if (numeros.has(c.numero)) {
      throw new ErrorPrestamo(`La cuota ${c.numero} está repetida.`);
    }
    numeros.add(c.numero);
  }
  for (const a of abonos) {
    if (!Number.isSafeInteger(a.valor) || a.valor <= 0) {
      throw new ErrorPrestamo("Cada abono debe ser un número entero de pesos mayor que cero.");
    }
    leerFecha(a.fecha, "del abono");
  }

  const ordenadas = [...cuotas].sort((a, b) => a.numero - b.numero);
  const total = ordenadas.reduce((suma, c) => suma + c.valor, 0);
  const abonado = abonos.filter((a) => a.fecha <= hoy).reduce((suma, a) => suma + a.valor, 0);

  let restante = abonado;
  const conEstado = ordenadas.map((c): CuotaConEstado => {
    const pagado = Math.min(c.valor, restante);
    restante -= pagado;
    const pendiente = c.valor - pagado;
    const atraso = pendiente > 0 && c.vence < hoy ? diasEntre(c.vence, hoy) : 0;
    const estado: EstadoCuota =
      pendiente === 0 ? "pagada" : atraso > 0 ? "vencida" : pagado > 0 ? "parcial" : "pendiente";
    return { ...c, pagado, pendiente, estado, diasAtraso: atraso };
  });

  const vencidas = conEstado.filter((c) => c.estado === "vencida");
  const pagado = abonado - restante;
  return {
    cuotas: conEstado,
    total,
    pagado,
    saldo: total - pagado,
    vencido: vencidas.reduce((suma, c) => suma + c.pendiente, 0),
    cuotasVencidas: vencidas.length,
    diasAtraso: vencidas[0]?.diasAtraso ?? 0,
    excedente: restante,
  };
}

/**
 * Revisa un abono antes de guardarlo (R-04). Devuelve el valor en pesos o lanza ErrorPrestamo
 * con un mensaje para mostrar.
 */
export function validarAbono(
  abono: Abono,
  { saldo, desembolso, hoy }: { saldo: number; desembolso: string; hoy: string },
): number {
  if (!Number.isSafeInteger(abono.valor) || abono.valor <= 0) {
    throw new ErrorPrestamo("El abono debe ser un número entero de pesos mayor que cero.");
  }
  if (!Number.isSafeInteger(saldo)) {
    throw new ErrorPrestamo("El saldo del préstamo no es válido; revisa sus datos.");
  }
  if (saldo <= 0) {
    throw new ErrorPrestamo("Este préstamo ya está pagado.");
  }
  if (abono.valor > saldo) {
    throw new ErrorPrestamo(`El abono pasa del saldo: el máximo es ${formatearPesos(saldo)}.`);
  }
  leerFecha(abono.fecha, "del abono");
  leerFecha(hoy, "de hoy");
  leerFecha(desembolso, "de desembolso");
  if (abono.fecha > hoy) {
    throw new ErrorPrestamo("La fecha del abono no puede ser futura.");
  }
  if (abono.fecha < desembolso) {
    throw new ErrorPrestamo("La fecha del abono no puede ser anterior al desembolso.");
  }
  return abono.valor;
}
