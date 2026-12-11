"use server";
// Registrar y anular abonos (R-04, T-07c). Lo que manda el navegador se valida otra vez aquí, y la
// capa de acceso exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import {
  leerFormularioAbono,
  leerFormularioAnulacion,
  validarAbonoNuevo,
  validarAnulacion,
  type ErroresAbono,
} from "@/lib/abono";
import { fechaEnColombia } from "@/lib/prestamo";
import { anularAbono, registrarAbono } from "@/lib/servidor/abonos";
import { requerirAdministrador } from "@/lib/servidor/sesion";

export type EstadoAbono =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresAbono; mensaje?: string }
  /** `vez` distingue un guardado del siguiente (el formulario se limpia con cada uno). */
  | { estado: "guardado"; valor: number; saldo: number; vez: number };

export async function registrarAbonoAccion(
  anterior: EstadoAbono,
  formulario: FormData,
): Promise<EstadoAbono> {
  await requerirAdministrador();
  const r = validarAbonoNuevo(leerFormularioAbono(formulario), {
    hoy: fechaEnColombia(new Date()),
  });
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = await registrarAbono(r.valor);
  if (!guardado.ok) {
    return {
      estado: "error",
      errores: {},
      mensaje: guardado.mensaje ?? "No se pudo guardar el abono. Intenta de nuevo en un momento.",
    };
  }
  // Vuelve a calcular la pantalla, el panel y el contador de cobros del menú.
  refresh();
  return {
    estado: "guardado",
    valor: r.valor.valor,
    saldo: guardado.saldo,
    vez: anterior.estado === "guardado" ? anterior.vez + 1 : 1,
  };
}

export type EstadoAnulacion =
  | { estado: "inicial" }
  | { estado: "error"; mensaje: string }
  | { estado: "anulado"; saldo: number };

export async function anularAbonoAccion(
  _anterior: EstadoAnulacion,
  formulario: FormData,
): Promise<EstadoAnulacion> {
  await requerirAdministrador();
  const r = validarAnulacion(leerFormularioAnulacion(formulario));
  if (!r.ok) return { estado: "error", mensaje: r.error };

  const anulado = await anularAbono(r.abonoId, r.motivo);
  if (!anulado.ok) {
    return {
      estado: "error",
      mensaje: anulado.mensaje ?? "No se pudo anular el abono. Intenta de nuevo en un momento.",
    };
  }
  refresh();
  return { estado: "anulado", saldo: anulado.saldo };
}
