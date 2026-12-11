/**
 * Liquidación de trabajadores (R-18, T-17): validar el pago que el dueño le hace a un trabajador
 * por su parte de lo cobrado. Funciones puras, pesos enteros.
 *
 * El dueño paga cuando quiera, sin frecuencia fija. No se puede pagar más de lo que se le debe:
 * evita un pago doble por error (decisión del 2026-12-10). Monto, fecha y nota siguen las reglas de
 * los movimientos de caja (src/lib/caja.ts), y la base tiene los mismos límites.
 */

import { validarMovimiento } from "./caja";
import { formatearPesos } from "./prestamo";
import { esIdTrabajador } from "./trabajador";

export interface FormularioPago {
  trabajador: string;
  monto: string;
  fecha: string;
  nota: string;
}

export type CampoPago = keyof FormularioPago;

export type ErroresPago = Partial<Record<CampoPago, string>>;

export interface PagoNuevo {
  trabajadorId: string;
  valor: number;
  fecha: string;
  nota: string | null;
}

export type ResultadoPago = { ok: true; valor: PagoNuevo } | { ok: false; errores: ErroresPago };

/**
 * Valida un pago a un trabajador. `hoy` es la fecha de hoy en Colombia (AAAA-MM-DD): la fecha puede
 * ser de antes (un pago que no se había registrado) pero no futura.
 */
export function validarPago(entrada: FormularioPago, hoy: string): ResultadoPago {
  const errores: ErroresPago = {};
  const trabajadorId = entrada.trabajador.trim();
  if (!esIdTrabajador(trabajadorId)) errores.trabajador = "Elige a quién le pagas.";

  const r = validarMovimiento(
    { tipo: "retiro", monto: entrada.monto, fecha: entrada.fecha, nota: entrada.nota },
    hoy,
  );
  if (!r.ok) {
    if (r.errores.monto) errores.monto = r.errores.monto;
    if (r.errores.fecha) errores.fecha = r.errores.fecha;
    if (r.errores.nota) errores.nota = r.errores.nota;
  }

  if (Object.keys(errores).length > 0 || !r.ok) return { ok: false, errores };
  return {
    ok: true,
    valor: { trabajadorId, valor: r.valor.valor, fecha: r.valor.fecha, nota: r.valor.nota },
  };
}

/** Error para el monto si pasa de lo que se le debe al trabajador; null si se puede pagar. */
export function errorContraDeuda(valor: number, deuda: number): string | null {
  if (deuda <= 0) return "A este trabajador no se le debe nada.";
  if (valor > deuda) return `Se le deben ${formatearPesos(deuda)}: no le pagues más que eso.`;
  return null;
}

/** Lee el formulario de un pago; lo que no sea texto (o falte) cuenta como vacío. */
export function leerFormularioPago(formulario: FormData): FormularioPago {
  const leer = (campo: CampoPago) => {
    const v = formulario.get(campo);
    return typeof v === "string" ? v : "";
  };
  return {
    trabajador: leer("trabajador"),
    monto: leer("monto"),
    fecha: leer("fecha"),
    nota: leer("nota"),
  };
}
