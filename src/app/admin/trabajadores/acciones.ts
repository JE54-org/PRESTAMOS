"use server";
// Alta de trabajadores (R-15). Lo que manda el navegador se valida otra vez aquí, y la capa de
// acceso exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import { crearTrabajador } from "@/lib/servidor/trabajadores";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import {
  leerFormularioTrabajador,
  validarTrabajador,
  type ErroresTrabajador,
} from "@/lib/trabajador";

export type EstadoNuevoTrabajador =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresTrabajador; mensaje?: string }
  /** `vez` distingue un guardado del siguiente (el formulario se limpia con cada uno). */
  | { estado: "creado"; nombre: string; vez: number };

export async function crearTrabajadorAccion(
  anterior: EstadoNuevoTrabajador,
  formulario: FormData,
): Promise<EstadoNuevoTrabajador> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const r = validarTrabajador(leerFormularioTrabajador(formulario));
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = await crearTrabajador(r.valor);
  if (!guardado.ok) {
    return guardado.motivo === "nombre-repetido"
      ? { estado: "error", errores: { nombre: "Ya hay un trabajador con ese nombre." } }
      : {
          estado: "error",
          errores: {},
          mensaje: "No se pudo guardar el trabajador. Intenta de nuevo en un momento.",
        };
  }
  // Vuelve a leer la lista de esta pantalla.
  refresh();
  return {
    estado: "creado",
    nombre: r.valor.nombre,
    vez: anterior.estado === "creado" ? anterior.vez + 1 : 1,
  };
}
