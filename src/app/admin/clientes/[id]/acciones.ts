"use server";
// Cambiar el dueño de un cliente desde su ficha (R-15; T-25, decisión del 2026-12-16). Lo que manda
// el navegador se valida aquí y la capa de acceso exige un administrador antes de tocar la base. La
// base vuelve a revisar todo: el dueño visto, que el trabajador esté activo y las solicitudes.
import { refresh } from "next/cache";
import { leerDueno } from "@/lib/ficha-cliente";
import { cambiarDuenoCliente } from "@/lib/servidor/clientes";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import { esUuid } from "@/lib/uuid";

export type EstadoCambioDueno =
  { estado: "inicial" } | { estado: "error"; mensaje: string } | { estado: "cambiado" };

const NO_SE_PUDO = "No se pudo cambiar el dueño. Intenta de nuevo en un momento.";
const RECARGA = "No se pudo leer el cambio. Recarga la ficha y vuelve a intentar.";

/**
 * El formulario la usa con el id del cliente y el dueño que ve la ficha atados
 * (`cambiarDuenoAccion.bind(null, id, duenoVisto)`; dueño null = el administrador). El dueño nuevo
 * llega en el campo `dueno` ("" = tú).
 */
export async function cambiarDuenoAccion(
  clienteId: unknown,
  duenoVisto: unknown,
  _anterior: EstadoCambioDueno,
  formulario: FormData,
): Promise<EstadoCambioDueno> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const visto = leerDueno(duenoVisto);
  // Sin el campo no hay elección (no se toma como "tú").
  const campo = formulario.get("dueno");
  const nuevo = typeof campo === "string" ? leerDueno(campo) : { ok: false as const };
  if (typeof clienteId !== "string" || !esUuid(clienteId) || !visto.ok || !nuevo.ok) {
    return { estado: "error", mensaje: RECARGA };
  }
  if (nuevo.trabajadorId === visto.trabajadorId) {
    return { estado: "error", mensaje: "El cliente ya es de ese dueño: elige otro." };
  }

  const r = await cambiarDuenoCliente(clienteId, nuevo.trabajadorId, visto.trabajadorId);
  if (!r.ok) return { estado: "error", mensaje: r.mensaje ?? NO_SE_PUDO };
  // Vuelve a calcular la ficha (de quién es, el aviso y "Nuevo préstamo") y la lista de clientes.
  refresh();
  return { estado: "cambiado" };
}
