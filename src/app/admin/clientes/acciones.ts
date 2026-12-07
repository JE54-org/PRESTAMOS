"use server";
// Alta de clientes (R-01). Lo que manda el navegador se valida otra vez aquí, y la capa de acceso
// exige un administrador antes de tocar la base.
import {
  leerFormularioCliente,
  pinDeCedula,
  validarCliente,
  type ErroresCliente,
} from "@/lib/cliente";
import { crearCliente } from "@/lib/servidor/clientes";
import { requerirAdministrador } from "@/lib/servidor/sesion";

export type EstadoNuevoCliente =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresCliente; mensaje?: string }
  | { estado: "creado"; id: string; nombre: string; pin: string };

export async function crearClienteAccion(
  _anterior: EstadoNuevoCliente,
  formulario: FormData,
): Promise<EstadoNuevoCliente> {
  // Primero quién llama (guía de Next, Data Security); crearCliente lo vuelve a exigir.
  await requerirAdministrador();
  const r = validarCliente(leerFormularioCliente(formulario));
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = await crearCliente(r.valor);
  if (!guardado.ok) {
    return guardado.motivo === "cedula-repetida"
      ? { estado: "error", errores: { cedula: "Esa cédula ya está registrada." } }
      : {
          estado: "error",
          errores: {},
          mensaje: "No se pudo guardar el cliente. Intenta de nuevo en un momento.",
        };
  }
  return {
    estado: "creado",
    id: guardado.id,
    nombre: r.valor.nombre,
    pin: pinDeCedula(r.valor.cedula),
  };
}
