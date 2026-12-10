/**
 * Alertas de cobro del panel (T-11; R-09 cuotas del día y clientes en mora, R-05 mora).
 * Función pura: con los créditos, sus cuotas y abonos y la fecha de hoy en Colombia, dice a quién
 * cobrarle. Cada crédito da como mucho una alerta, en el grupo más urgente:
 * - atrasado: tiene cuotas vencidas; se cobra lo vencido más lo que vence hoy;
 * - hoy: una cuota vence hoy y falta pagarla (toda o en parte);
 * - próximo: la siguiente cuota sin pagar vence en los próximos `diasAdelante` días (3 por
 *   decisión del responsable).
 * Los créditos pagados no aparecen. Pasar solo el ciclo vigente de cada crédito (ver cartera.ts).
 */

import { estadoPrestamo, type Abono } from "./cartera";
import { sumarDiasIso } from "./fechas";
import { ErrorPrestamo, type Cuota } from "./prestamo";

export const DIAS_PROXIMOS = 3;

export interface ClienteCobro {
  nombre: string;
  telefono: string;
  barrio: string;
}

export interface CreditoCobro {
  id: string;
  cliente: ClienteCobro;
  cuotas: Cuota[];
  abonos: Abono[];
}

export type GrupoCobro = "atrasado" | "hoy" | "proximo";

export interface AlertaCobro {
  creditoId: string;
  cliente: ClienteCobro;
  grupo: GrupoCobro;
  /** Lo que hay que cobrar en esta visita, en pesos. */
  valor: number;
  /** Vencimiento de la cuota que origina la alerta (la vencida más antigua, la de hoy o la próxima). */
  vence: string;
  /** Días de atraso de la cuota vencida más antigua; 0 si no está atrasado. */
  diasAtraso: number;
  /** Número de la cuota que origina la alerta y total de cuotas del crédito. */
  cuota: number;
  totalCuotas: number;
}

export interface AlertasCobro {
  atrasados: AlertaCobro[];
  hoy: AlertaCobro[];
  proximos: AlertaCobro[];
}

const porNombre = (a: AlertaCobro, b: AlertaCobro) =>
  a.cliente.nombre.localeCompare(b.cliente.nombre, "es");

/** Alertas de cobro a la fecha `hoy` (AAAA-MM-DD, hora de Colombia). */
export function alertasDeCobro(
  creditos: CreditoCobro[],
  hoy: string,
  diasAdelante = DIAS_PROXIMOS,
): AlertasCobro {
  if (!Number.isSafeInteger(diasAdelante) || diasAdelante < 0) {
    throw new ErrorPrestamo("Los días hacia adelante deben ser un entero desde cero.");
  }
  const limite = sumarDiasIso(hoy, diasAdelante);
  if (!limite) throw new ErrorPrestamo("La fecha de hoy no es válida (AAAA-MM-DD).");

  const alertas: AlertasCobro = { atrasados: [], hoy: [], proximos: [] };

  for (const credito of creditos) {
    const estado = estadoPrestamo(credito.cuotas, credito.abonos, hoy);
    if (estado.saldo === 0) continue;

    const sinPagar = estado.cuotas.filter((c) => c.pendiente > 0);
    const deHoy = sinPagar.filter((c) => c.vence === hoy);
    const base = {
      creditoId: credito.id,
      cliente: credito.cliente,
      diasAtraso: estado.diasAtraso,
      totalCuotas: estado.cuotas.length,
    };

    if (estado.cuotasVencidas > 0) {
      const primera = sinPagar[0];
      alertas.atrasados.push({
        ...base,
        grupo: "atrasado",
        valor: estado.vencido + deHoy.reduce((suma, c) => suma + c.pendiente, 0),
        vence: primera.vence,
        cuota: primera.numero,
      });
    } else if (deHoy.length > 0) {
      alertas.hoy.push({
        ...base,
        grupo: "hoy",
        valor: deHoy.reduce((suma, c) => suma + c.pendiente, 0),
        vence: hoy,
        cuota: deHoy[0].numero,
      });
    } else {
      const siguiente = sinPagar[0];
      if (siguiente && siguiente.vence <= limite) {
        alertas.proximos.push({
          ...base,
          grupo: "proximo",
          valor: siguiente.pendiente,
          vence: siguiente.vence,
          cuota: siguiente.numero,
        });
      }
    }
  }

  // Primero los más atrasados; a igual atraso, el que más debe.
  alertas.atrasados.sort((a, b) => b.diasAtraso - a.diasAtraso || b.valor - a.valor);
  alertas.hoy.sort(porNombre);
  // Los próximos por fecha, y el mismo día por nombre.
  alertas.proximos.sort((a, b) => a.vence.localeCompare(b.vence) || porNombre(a, b));
  return alertas;
}

/** Cuántos préstamos hay que cobrar hoy (atrasados y de hoy; una alerta por préstamo), para el contador del menú. */
export function cobrosPendientesHoy(alertas: AlertasCobro): number {
  return alertas.atrasados.length + alertas.hoy.length;
}
