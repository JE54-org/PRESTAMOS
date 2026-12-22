"use server";
// Corregir los datos de un cliente desde su ficha (R-01; T-27, decisión del responsable del
// 2026-12-21). Lo que manda el navegador se valida aquí con las reglas del alta y la capa de acceso
// exige un administrador antes de tocar la base. Solo cambia nombre, cédula, teléfono, dirección y
// barrio: el dueño se cambia aparte (T-25).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { leerFormularioCliente, validarCliente, type ErroresCliente } from "@/lib/cliente";
import { esIdCliente } from "@/lib/ficha-cliente";
import { editarCliente } from "@/lib/servidor/clientes";
import { requerirAdministrador } from "@/lib/servidor/sesion";

export type EstadoEditarCliente =
  { estado: "inicial" } | { estado: "error"; errores: ErroresCliente; mensaje?: string };

const NO_EXISTE = "No se encontró ese cliente. Vuelve a la lista.";

/**
 * El formulario la usa con el id del cliente atado (`editarClienteAccion.bind(null, id)`). Si se
 * guarda, vuelve a la ficha con los datos nuevos.
 */
export async function editarClienteAccion(
  clienteId: unknown,
  _anterior: EstadoEditarCliente,
  formulario: FormData,
): Promise<EstadoEditarCliente> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  if (typeof clienteId !== "string" || !esIdCliente(clienteId)) {
    return { estado: "error", errores: {}, mensaje: NO_EXISTE };
  }
  const cliente = validarCliente(leerFormularioCliente(formulario));
  if (!cliente.ok) return { estado: "error", errores: cliente.errores };

  const r = await editarCliente(clienteId, cliente.valor);
  if (!r.ok) {
    if (r.motivo === "cedula-repetida") {
      return { estado: "error", errores: { cedula: "Esa cédula ya está registrada." } };
    }
    return {
      estado: "error",
      errores: {},
      mensaje:
        r.motivo === "no-existe"
          ? NO_EXISTE
          : "No se pudieron guardar los cambios. Intenta de nuevo en un momento.",
    };
  }

  // La ficha y la lista muestran los datos nuevos (guía de Next, "Redirect after a mutation").
  revalidatePath("/admin/clientes");
  revalidatePath(`/admin/clientes/${clienteId}`);
  redirect(`/admin/clientes/${clienteId}`);
}
