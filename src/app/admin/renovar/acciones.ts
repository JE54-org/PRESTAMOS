"use server";
// Renovar un préstamo, y corregir o deshacer la renovación (R-06, T-04, T-31). Lo que manda el navegador se valida
// otra vez aquí, y la capa de acceso exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import {
  leerEventoVisto,
  leerFormularioDeshacer,
  leerFormularioRenovacion,
  leerSaldoVisto,
  validarDeshacer,
  validarRenovacion,
  type ErroresRenovacion,
  type RenovacionNueva,
} from "@/lib/renovacion";
import {
  anularRenovacion,
  corregirRenovacion,
  leerPrestamoParaRenovar,
  renovarPrestamo,
} from "@/lib/servidor/renovaciones";
import { requerirAdministrador } from "@/lib/servidor/sesion";

export type EstadoRenovacion =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresRenovacion; mensaje?: string }
  | {
      estado: "renovado" | "corregido";
      ciclo: number;
      capital: number;
      total: number;
      /** Día de la renovación, AAAA-MM-DD. */
      fecha: string;
    };

const YA_NO_ACTIVO: EstadoRenovacion = {
  estado: "error",
  errores: {},
  mensaje: "Este préstamo ya no está activo.",
};

function guardada(
  estado: "renovado" | "corregido",
  ciclo: number,
  { prestamo }: RenovacionNueva,
): EstadoRenovacion {
  const { capital, total } = prestamo.calculo;
  return { estado, ciclo, capital, total, fecha: prestamo.desembolso };
}

export async function renovarAccion(
  _anterior: EstadoRenovacion,
  formulario: FormData,
): Promise<EstadoRenovacion> {
  await requerirAdministrador();
  const entrada = leerFormularioRenovacion(formulario);
  // El dueño del préstamo sale de la base, no del navegador; el saldo es el que se vio en pantalla
  // (la base lo compara con el de ahora).
  const { hoy, prestamo } = await leerPrestamoParaRenovar(entrada.prestamo.trim());
  if (!prestamo) return YA_NO_ACTIVO;
  const r = validarRenovacion(entrada, {
    saldo: leerSaldoVisto(formulario),
    hoy,
    limite: prestamo.limite,
    trabajadorId: prestamo.trabajador?.id ?? null,
  });
  if (!r.ok) return { estado: "error", errores: r.errores, mensaje: r.errores.prestamo };

  const guardado = await renovarPrestamo(r.valor);
  if (!guardado.ok) {
    return {
      estado: "error",
      errores: {},
      mensaje:
        guardado.mensaje ?? "No se pudo renovar el préstamo. Intenta de nuevo en un momento.",
    };
  }
  // Vuelve a calcular la pantalla, el panel y el contador de cobros del menú.
  refresh();
  return guardada("renovado", guardado.ciclo, r.valor);
}

/** Corrige la renovación vigente sin abonos: mismos campos que renovar, contra el ciclo anterior. */
export async function corregirRenovacionAccion(
  _anterior: EstadoRenovacion,
  formulario: FormData,
): Promise<EstadoRenovacion> {
  await requerirAdministrador();
  const entrada = leerFormularioRenovacion(formulario);
  const { hoy, prestamo } = await leerPrestamoParaRenovar(entrada.prestamo.trim());
  if (!prestamo) return YA_NO_ACTIVO;
  if (!prestamo.deshacer) {
    return {
      estado: "error",
      errores: {},
      mensaje: "Esta renovación ya no se puede corregir: tiene abonos o se deshizo.",
    };
  }
  const r = validarRenovacion(entrada, {
    saldo: leerSaldoVisto(formulario),
    hoy,
    limite: prestamo.deshacer.limite,
    trabajadorId: prestamo.trabajador?.id ?? null,
  });
  if (!r.ok) return { estado: "error", errores: r.errores, mensaje: r.errores.prestamo };

  const guardado = await corregirRenovacion(r.valor, leerEventoVisto(formulario));
  if (!guardado.ok) {
    return {
      estado: "error",
      errores: {},
      mensaje:
        guardado.mensaje ?? "No se pudo corregir la renovación. Intenta de nuevo en un momento.",
    };
  }
  refresh();
  return guardada("corregido", guardado.ciclo, r.valor);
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
