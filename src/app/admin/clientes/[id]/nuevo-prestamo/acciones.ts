"use server";
// Préstamo nuevo para un cliente que ya existe (R-02, R-03; T-07d). Lo que manda el navegador se
// valida otra vez aquí y la capa de acceso exige un administrador antes de tocar la base. El dueño
// del préstamo sale de la base: es el del cliente (T-18), nunca el que diga el navegador. Si el dueño
// cambió desde que se revisó el préstamo (T-25), no se guarda: lo comprueba aquí y otra vez la base.
import { refresh } from "next/cache";
import { leerDueno, textoTrabajadorInactivo } from "@/lib/ficha-cliente";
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

/** Mismo texto que `crear_prestamo_de_cliente` en la base (un archivo "use server" solo exporta funciones). */
const DUENO_CAMBIO: EstadoNuevoPrestamo = {
  estado: "error",
  errores: {},
  mensaje:
    "El dueño de este cliente cambió mientras revisabas el préstamo. Vuelve a la ficha y revísalo otra vez.",
};

/**
 * El formulario la usa con el id del cliente y su dueño atados
 * (`crearPrestamoAccion.bind(null, id, duenoVisto)`; dueño null = el administrador). Llegan del
 * navegador como cualquier otro dato: se revisa su forma antes de preguntarle a la base.
 */
export async function crearPrestamoAccion(
  clienteId: unknown,
  duenoVisto: unknown,
  _anterior: EstadoNuevoPrestamo,
  formulario: FormData,
): Promise<EstadoNuevoPrestamo> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  if (typeof clienteId !== "string" || !esUuid(clienteId)) return NO_ENCONTRADO;
  const visto = leerDueno(duenoVisto);
  if (!visto.ok) return DUENO_CAMBIO;
  const cliente = await leerClienteParaPrestamo(clienteId);
  if (!cliente) return NO_ENCONTRADO;
  const { trabajador } = cliente;
  if ((trabajador?.id ?? null) !== visto.trabajadorId) return DUENO_CAMBIO;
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

  const guardado = await crearPrestamoDeCliente(cliente.id, visto.trabajadorId, prestamo.valor);
  if (!guardado.ok) {
    return {
      estado: "error",
      errores: {},
      mensaje:
        guardado.motivo === "rechazado"
          ? guardado.mensaje
          : guardado.motivo === "no-disponible"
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
