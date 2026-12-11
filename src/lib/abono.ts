// Registrar y anular abonos (R-04, T-07c). Lógica pura: lectura y validación del formulario, y el
// estado de cada préstamo para la pantalla de abonar. La base vuelve a revisar todo en una
// transacción (supabase/migrations/20261211120000_abonos.sql).
import { estadoPrestamo, type Abono } from "./cartera";
import { coincideCliente } from "./cliente";
import { leerFechaIso } from "./fechas";
import { ErrorPrestamo, formatearPesos, leerPesos, type Cuota } from "./prestamo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const MOTIVO_MINIMO = 3;
export const MOTIVO_MAXIMO = 200;

/** Un abono guardado, con su id para poder anularlo. */
export interface AbonoGuardado extends Abono {
  id: string;
}

/** Lo que llega de la base para cada préstamo activo (solo el ciclo vigente). */
export interface PrestamoConCliente {
  id: string;
  desembolso: string;
  cliente: { nombre: string; cedula: string; telefono: string; barrio: string };
  trabajador: string | null;
  cuotas: Cuota[];
  abonos: AbonoGuardado[];
}

/** Lo que muestra la pantalla de abonar para cada préstamo. */
export interface PrestamoParaAbonar {
  id: string;
  desembolso: string;
  cliente: PrestamoConCliente["cliente"];
  trabajador: string | null;
  total: number;
  saldo: number;
  vencido: number;
  diasAtraso: number;
  /** Lo que falta de la primera cuota sin pagar (el valor sugerido); 0 si no queda nada. */
  sugerido: number;
  /** Vencimiento de la primera cuota sin pagar (puede estar vencida), o null. */
  proximaVence: string | null;
  /** Abonos del ciclo vigente, del más reciente al más viejo. */
  abonos: AbonoGuardado[];
}

/** Estado de un préstamo a la fecha `hoy`, listo para abonar. */
export function prestamoParaAbonar(p: PrestamoConCliente, hoy: string): PrestamoParaAbonar {
  // Para el saldo cuentan todos los abonos guardados, también los de fecha futura (no deberían
  // existir: la base no los deja), para no sugerir pasar del saldo.
  const estado = estadoPrestamo(p.cuotas, p.abonos, "9999-12-31");
  const aHoy = estadoPrestamo(p.cuotas, p.abonos, hoy);
  const proxima = estado.cuotas.find((c) => c.pendiente > 0);
  return {
    id: p.id,
    desembolso: p.desembolso,
    cliente: p.cliente,
    trabajador: p.trabajador,
    total: estado.total,
    saldo: estado.saldo,
    vencido: aHoy.vencido,
    diasAtraso: aHoy.diasAtraso,
    sugerido: proxima?.pendiente ?? 0,
    proximaVence: proxima?.vence ?? null,
    abonos: [...p.abonos].sort((a, b) => (a.fecha === b.fecha ? 0 : a.fecha < b.fecha ? 1 : -1)),
  };
}

/** Busca por nombre, barrio o cédula (sin tildes ni mayúsculas); los que están en mora primero. */
export function buscarPrestamos(
  lista: PrestamoParaAbonar[],
  busqueda: string,
): PrestamoParaAbonar[] {
  return lista
    .filter((p) => coincideCliente(p.cliente, busqueda))
    .sort(
      (a, b) =>
        b.diasAtraso - a.diasAtraso || a.cliente.nombre.localeCompare(b.cliente.nombre, "es"),
    );
}

export interface FormularioAbono {
  prestamo: string;
  monto: string;
  fecha: string;
}

export type CampoAbono = keyof FormularioAbono;
export type ErroresAbono = Partial<Record<CampoAbono, string>>;

export interface AbonoNuevo {
  prestamoId: string;
  valor: number;
  fecha: string;
}

export type ResultadoAbono = { ok: true; valor: AbonoNuevo } | { ok: false; errores: ErroresAbono };

/**
 * Valida el abono antes de guardarlo. `saldo` y `desembolso`, si se conocen (en el navegador), dan
 * el error al momento; la base los revisa otra vez con el préstamo bloqueado.
 */
export function validarAbonoNuevo(
  entrada: FormularioAbono,
  { hoy, saldo, desembolso }: { hoy: string; saldo?: number; desembolso?: string },
): ResultadoAbono {
  const errores: ErroresAbono = {};
  const prestamoId = entrada.prestamo.trim();
  if (!UUID.test(prestamoId)) errores.prestamo = "Elige el préstamo al que va el abono.";

  let valor = 0;
  if (entrada.monto.trim() === "") {
    errores.monto = "Escribe cuánto pagó.";
  } else {
    try {
      valor = leerPesos(entrada.monto);
      if (valor <= 0) errores.monto = "El abono debe ser mayor que cero.";
      else if (saldo !== undefined && valor > saldo) {
        errores.monto = `El abono pasa del saldo (${formatearPesos(saldo)}).`;
      }
    } catch (e) {
      if (!(e instanceof ErrorPrestamo)) throw e;
      errores.monto = e.message;
    }
  }

  const fecha = entrada.fecha.trim();
  if (!leerFechaIso(fecha)) errores.fecha = "Escribe la fecha del pago.";
  else if (fecha > hoy) errores.fecha = "La fecha del pago no puede ser después de hoy.";
  else if (desembolso && fecha < desembolso) {
    errores.fecha = "La fecha del pago no puede ser antes del desembolso.";
  }

  if (Object.keys(errores).length > 0) return { ok: false, errores };
  return { ok: true, valor: { prestamoId, valor, fecha } };
}

/** Valida la anulación de un abono: el id y un motivo de 3 a 200 letras. */
export function validarAnulacion(entrada: {
  abono: string;
  motivo: string;
}): { ok: true; abonoId: string; motivo: string } | { ok: false; error: string } {
  const abonoId = entrada.abono.trim();
  if (!UUID.test(abonoId)) return { ok: false, error: "No se encontró el abono." };
  const motivo = entrada.motivo.trim();
  if (motivo.length < MOTIVO_MINIMO || motivo.length > MOTIVO_MAXIMO) {
    return {
      ok: false,
      error: `Escribe por qué lo anulas (de ${MOTIVO_MINIMO} a ${MOTIVO_MAXIMO} letras).`,
    };
  }
  return { ok: true, abonoId, motivo };
}

function texto(formulario: FormData, campo: string): string {
  const v = formulario.get(campo);
  return typeof v === "string" ? v : "";
}

export function leerFormularioAbono(formulario: FormData): FormularioAbono {
  return {
    prestamo: texto(formulario, "prestamo"),
    monto: texto(formulario, "monto"),
    fecha: texto(formulario, "fecha"),
  };
}

export function leerFormularioAnulacion(formulario: FormData): { abono: string; motivo: string } {
  return { abono: texto(formulario, "abono"), motivo: texto(formulario, "motivo") };
}
