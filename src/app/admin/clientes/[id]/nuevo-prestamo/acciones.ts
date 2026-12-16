"use server";
// Préstamo nuevo para un cliente que ya existe (R-02, R-03; T-07d). Lo que manda el navegador se
// valida otra vez aquí y la capa de acceso exige un administrador antes de tocar la base. El dueño
// del préstamo sale de la base: es el del cliente (T-18), nunca el que diga el navegador.
import { refresh } from "next/cache";
import { textoTrabajadorInactivo } from "@/lib/ficha-cliente";
import {
  leerFormularioPrestamo,
  resumenDelPrestamo,
  validarPrestamo,
  type ErroresPrestamo,
  type ResumenPrestamoCreado,
} from "@/lib/nuevo-prestamo";
import { fechaEnColombia } from "@/lib/prestamo";
import { crearPrestamoDeCliente, leerClienteParaPrestamo } from "@/lib/servidor/clientes";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import { esUuid } from "@/lib/uuid";

export type EstadoNuevoPrestamo =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresPrestamo; mensaje?: string }
  | { estado: "creado"; prestamoId: string; resumen: ResumenPrestamoCreado };

const NO_SE_PUDO = "No se pudo guardar el préstamo. Intenta de nuevo en un momento.";

const NO_ENCONTRADO: EstadoNuevoPrestamo = {
  estado: "error",
  errores: {},
  mensaje: "No se encontró el cliente.",
};

/**
 * El formulario la usa con el id del cliente atado (`crearPrestamoAccion.bind(null, id)`). Ese id
 * llega del navegador como cualquier otro dato: se revisa su forma antes de preguntarle a la base.
 */
export async function crearPrestamoAccion(
  clienteId: unknown,
  _anterior: EstadoNuevoPrestamo,
  formulario: FormData,
): Promise<EstadoNuevoPrestamo> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  if (typeof clienteId !== "string" || !esUuid(clienteId)) return NO_ENCONTRADO;
  const cliente = await leerClienteParaPrestamo(clienteId);
  if (!cliente) return NO_ENCONTRADO;
  const { trabajador } = cliente;
  if (trabajador && !trabajador.activo) {
    return { estado: "error", errores: {}, mensaje: textoTrabajadorInactivo(trabajador.nombre) };
  }

  const entrada = leerFormularioPrestamo(formulario);
  const prestamo = validarPrestamo(
    {
      ...entrada,
      trabajador: trabajador?.id ?? "",
      tasaDueno: trabajador ? entrada.tasaDueno : "",
    },
    fechaEnColombia(new Date()),
  );
  if (!prestamo.ok) return { estado: "error", errores: prestamo.errores };

  const guardado = await crearPrestamoDeCliente(cliente.id, prestamo.valor);
  if (!guardado.ok) {
    return {
      estado: "error",
      errores: {},
      mensaje:
        guardado.motivo === "no-disponible"
          ? "El cliente o su trabajador ya no está disponible. Recarga la ficha."
          : NO_SE_PUDO,
    };
  }
  // Vuelve a calcular la ficha, el panel y el contador de cobros del menú.
  refresh();
  return {
    estado: "creado",
    prestamoId: guardado.id,
    resumen: resumenDelPrestamo(prestamo.valor),
  };
}
