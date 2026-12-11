"use server";
// Alta de clientes (R-01), con su primer préstamo si se marca "Crear el préstamo ahora" (R-02,
// R-03). Lo que manda el navegador se valida otra vez aquí, y la capa de acceso exige un
// administrador antes de tocar la base. El cliente queda del dueño o de un trabajador (T-18); con
// préstamo, del mismo dueño que el préstamo.
import {
  leerFormularioCliente,
  pinDeCedula,
  validarCliente,
  type ErroresCliente,
} from "@/lib/cliente";
import {
  CAMPO_CON_PRESTAMO,
  leerFormularioPrestamo,
  validarPrestamo,
  type ErroresPrestamo,
} from "@/lib/nuevo-prestamo";
import { fechaEnColombia, type Frecuencia } from "@/lib/prestamo";
import { crearCliente, crearClienteConPrestamo } from "@/lib/servidor/clientes";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import { validarDueno } from "@/lib/trabajador";

export type ErroresAlta = ErroresCliente & ErroresPrestamo;

/** Lo que se muestra del préstamo recién creado. */
export interface ResumenPrestamoCreado {
  total: number;
  numeroCuotas: number;
  valorCuota: number;
  ultimaCuota: number;
  frecuencia: Frecuencia;
  /** Fecha AAAA-MM-DD de la primera cuota. */
  primeraCuota: string;
  /** Si es de un trabajador: tu parte del interés y la de él (R-15). */
  reparto?: { interesDueno: number; interesTrabajador: number };
}

export type EstadoNuevoCliente =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresAlta; mensaje?: string }
  | {
      estado: "creado";
      id: string;
      nombre: string;
      pin: string;
      prestamo?: ResumenPrestamoCreado;
    };

export async function crearClienteAccion(
  _anterior: EstadoNuevoCliente,
  formulario: FormData,
): Promise<EstadoNuevoCliente> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const cliente = validarCliente(leerFormularioCliente(formulario));
  const conPrestamo = formulario.get(CAMPO_CON_PRESTAMO) === "si";
  const prestamo = conPrestamo
    ? validarPrestamo(leerFormularioPrestamo(formulario), fechaEnColombia(new Date()))
    : null;
  // Sin préstamo, el dueño del cliente se valida aquí; con préstamo lo valida validarPrestamo.
  const campoDueno = formulario.get("trabajador");
  const dueno = prestamo ? null : validarDueno(typeof campoDueno === "string" ? campoDueno : "");

  if (!cliente.ok || (prestamo && !prestamo.ok) || (dueno && !dueno.ok)) {
    return {
      estado: "error",
      errores: {
        ...(cliente.ok ? {} : cliente.errores),
        ...(prestamo && !prestamo.ok ? prestamo.errores : {}),
        ...(dueno && !dueno.ok ? { trabajador: dueno.error } : {}),
      },
    };
  }

  const guardado = prestamo
    ? await crearClienteConPrestamo(cliente.valor, prestamo.valor)
    : await crearCliente(cliente.valor, dueno?.ok ? dueno.valor : null);
  if (!guardado.ok) {
    if (guardado.motivo === "trabajador-no-disponible") {
      return {
        estado: "error",
        errores: { trabajador: "Ese trabajador ya no está disponible. Elige otro." },
      };
    }
    return guardado.motivo === "cedula-repetida"
      ? { estado: "error", errores: { cedula: "Esa cédula ya está registrada." } }
      : {
          estado: "error",
          errores: {},
          mensaje: prestamo
            ? "No se pudo guardar el cliente ni el préstamo. Intenta de nuevo en un momento."
            : "No se pudo guardar el cliente. Intenta de nuevo en un momento.",
        };
  }

  const creado: EstadoNuevoCliente = {
    estado: "creado",
    id: guardado.id,
    nombre: cliente.valor.nombre,
    pin: pinDeCedula(cliente.valor.cedula),
  };
  if (prestamo) {
    const { calculo, datos, cuotas, trabajadorId, interesDueno } = prestamo.valor;
    creado.prestamo = {
      total: calculo.total,
      numeroCuotas: calculo.numeroCuotas,
      valorCuota: calculo.valorCuota,
      ultimaCuota: calculo.ultimaCuota,
      frecuencia: datos.frecuencia,
      primeraCuota: cuotas[0].vence,
    };
    if (trabajadorId !== null) {
      creado.prestamo.reparto = {
        interesDueno,
        interesTrabajador: calculo.interes - interesDueno,
      };
    }
  }
  return creado;
}
