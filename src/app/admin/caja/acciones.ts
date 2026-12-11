"use server";
// Ingresos y retiros de la caja (R-14). Lo que manda el navegador se valida otra vez aquí, y la
// capa de acceso exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import {
  leerFormularioMovimiento,
  validarMovimiento,
  type ErroresMovimiento,
  type TipoMovimiento,
} from "@/lib/caja";
import {
  errorContraDeuda,
  leerFormularioPago,
  validarPago,
  type ErroresPago,
} from "@/lib/liquidacion";
import { fechaEnColombia } from "@/lib/prestamo";
import { leerDeudasConTrabajadores, registrarMovimiento, registrarPago } from "@/lib/servidor/caja";
import { requerirAdministrador } from "@/lib/servidor/sesion";

export type EstadoMovimiento =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresMovimiento; mensaje?: string }
  /** `vez` distingue un guardado del siguiente (el formulario se limpia con cada uno). */
  | { estado: "guardado"; tipo: TipoMovimiento; valor: number; vez: number };

export async function registrarMovimientoAccion(
  anterior: EstadoMovimiento,
  formulario: FormData,
): Promise<EstadoMovimiento> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const r = validarMovimiento(leerFormularioMovimiento(formulario), fechaEnColombia(new Date()));
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = await registrarMovimiento(r.valor);
  if (!guardado.ok) {
    return {
      estado: "error",
      errores: {},
      mensaje: "No se pudo guardar el movimiento. Intenta de nuevo en un momento.",
    };
  }
  // Vuelve a calcular la caja y la lista de movimientos de esta pantalla.
  refresh();
  return {
    estado: "guardado",
    tipo: r.valor.tipo,
    valor: r.valor.valor,
    vez: anterior.estado === "guardado" ? anterior.vez + 1 : 1,
  };
}

export type EstadoPago =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresPago; mensaje?: string }
  | { estado: "guardado"; valor: number; vez: number };

/**
 * Pago a un trabajador por su parte de lo cobrado (R-18). Se valida otra vez aquí y se revisa
 * contra lo que se le debe hoy, leído de la base: no se le paga más que eso.
 */
export async function registrarPagoAccion(
  anterior: EstadoPago,
  formulario: FormData,
): Promise<EstadoPago> {
  await requerirAdministrador();
  const r = validarPago(leerFormularioPago(formulario), fechaEnColombia(new Date()));
  if (!r.ok) return { estado: "error", errores: r.errores };

  const deudas = await leerDeudasConTrabajadores();
  const excede = errorContraDeuda(r.valor.valor, deudas.get(r.valor.trabajadorId) ?? 0);
  if (excede) return { estado: "error", errores: { monto: excede } };

  const guardado = await registrarPago(r.valor);
  if (!guardado.ok) {
    return {
      estado: "error",
      errores: {},
      mensaje: "No se pudo guardar el pago. Intenta de nuevo en un momento.",
    };
  }
  refresh();
  return {
    estado: "guardado",
    valor: r.valor.valor,
    vez: anterior.estado === "guardado" ? anterior.vez + 1 : 1,
  };
}
