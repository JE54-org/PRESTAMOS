"use server";
// Crear y editar metas de capital (R-17). Lo que manda el navegador se valida otra vez aquí, y la
// capa de acceso exige un administrador antes de tocar la base.
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { leerFormularioMeta, validarMeta, type ErroresMeta } from "@/lib/meta";
import { fechaEnColombia } from "@/lib/prestamo";
import { crearMeta, editarMeta, fechaDeMeta } from "@/lib/servidor/metas";
import { requerirAdministrador } from "@/lib/servidor/sesion";
// Misma forma de uuid que los trabajadores (unificarlas está en las propuestas del plan).
import { esIdTrabajador as esUuid } from "@/lib/trabajador";

export type EstadoMeta =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresMeta; mensaje?: string }
  /** `vez` distingue un guardado del siguiente (el formulario se limpia con cada uno). */
  | { estado: "guardada"; nombre: string; vez: number };

const FALLA = "No se pudo guardar la meta. Intenta de nuevo en un momento.";
const NO_EXISTE = "Esa meta ya no existe. Recarga la página.";

/** La fecha guardada de la meta; si la base falla, `FALLA` (los errores internos de Next suben). */
async function leerFechaAnterior(id: string): Promise<string | null | typeof FALLA> {
  try {
    return await fechaDeMeta(id);
  } catch (e) {
    unstable_rethrow(e);
    console.error("Metas: no se pudo leer la meta", e instanceof Error ? e.message : e);
    return FALLA;
  }
}

export async function guardarMetaAccion(
  anterior: EstadoMeta,
  formulario: FormData,
): Promise<EstadoMeta> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const id = formulario.get("id");
  const editando = typeof id === "string" && id !== "";
  if (editando && !esUuid(id)) return { estado: "error", errores: {}, mensaje: FALLA };

  const fechaAnterior = editando ? await leerFechaAnterior(id) : undefined;
  if (fechaAnterior === null) return { estado: "error", errores: {}, mensaje: NO_EXISTE };
  if (fechaAnterior === FALLA) return { estado: "error", errores: {}, mensaje: FALLA };

  const r = validarMeta(leerFormularioMeta(formulario), fechaEnColombia(new Date()), fechaAnterior);
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = editando ? await editarMeta(id, r.valor) : await crearMeta(r.valor);
  if (!guardado.ok) {
    if (guardado.motivo === "fecha-pasada") {
      return {
        estado: "error",
        errores: { fechaLimite: "La fecha límite no puede ser antes de hoy." },
      };
    }
    const mensaje = guardado.motivo === "no-existe" ? NO_EXISTE : FALLA;
    return { estado: "error", errores: {}, mensaje };
  }
  // Vuelve a leer las metas y su avance.
  refresh();
  return {
    estado: "guardada",
    nombre: r.valor.nombre,
    vez: anterior.estado === "guardada" ? anterior.vez + 1 : 1,
  };
}
