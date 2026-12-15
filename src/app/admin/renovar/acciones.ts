"use server";
// Renovar un préstamo y deshacer la renovación (R-06, T-04). Lo que manda el navegador se valida
// otra vez aquí, y la capa de acceso exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import {
  leerFormularioDeshacer,
  leerFormularioRenovacion,
  leerSaldoVisto,
  validarDeshacer,
  validarRenovacion,
  type ErroresRenovacion,
} from "@/lib/renovacion";
import {
  anularRenovacion,
  leerPrestamoParaRenovar,
  renovarPrestamo,
} from "@/lib/servidor/renovaciones";
import { requerirAdministrador } from "@/lib/servidor/sesion";

export type EstadoRenovacion =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresRenovacion; mensaje?: string }
  | { estado: "renovado"; ciclo: number; capital: number; total: number };

const NO_SE_PUDO = "No se pudo renovar el préstamo. Intenta de nuevo en un momento.";

export async function renovarAccion(
  _anterior: EstadoRenovacion,
  formulario: FormData,
): Promise<EstadoRenovacion> {
  await requerirAdministrador();
  const entrada = leerFormularioRenovacion(formulario);
  // El dueño del préstamo sale de la base, no del navegador; el saldo es el que se vio en pantalla
  // (la base lo compara con el de ahora).
  const { hoy, prestamo } = await leerPrestamoParaRenovar(entrada.prestamo.trim());
  if (!prestamo) {
    return { estado: "error", errores: {}, mensaje: "Este préstamo ya no está activo." };
  }
  const r = validarRenovacion(entrada, {
    saldo: leerSaldoVisto(formulario),
    hoy,
    trabajadorId: prestamo.trabajador?.id ?? null,
  });
  if (!r.ok) return { estado: "error", errores: r.errores, mensaje: r.errores.prestamo };

  const guardado = await renovarPrestamo(r.valor);
  if (!guardado.ok) {
    return { estado: "error", errores: {}, mensaje: guardado.mensaje ?? NO_SE_PUDO };
  }
  // Vuelve a calcular la pantalla, el panel y el contador de cobros del menú.
  refresh();
  return {
    estado: "renovado",
    ciclo: guardado.ciclo,
    capital: r.valor.prestamo.calculo.capital,
    total: r.valor.prestamo.calculo.total,
  };
}

export type EstadoDeshacer =
  { estado: "inicial" } | { estado: "error"; mensaje: string } | { estado: "deshecho" };

export async function deshacerRenovacionAccion(
  _anterior: EstadoDeshacer,
  formulario: FormData,
): Promise<EstadoDeshacer> {
  await requerirAdministrador();
  const r = validarDeshacer(leerFormularioDeshacer(formulario));
  if (!r.ok) return { estado: "error", mensaje: r.error };

  const deshecho = await anularRenovacion(r.prestamoId, r.motivo);
  if (!deshecho.ok) {
    return {
      estado: "error",
      mensaje:
        deshecho.mensaje ?? "No se pudo deshacer la renovación. Intenta de nuevo en un momento.",
    };
  }
  refresh();
  return { estado: "deshecho" };
}
