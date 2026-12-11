"use server";
// Acceso de los trabajadores a su área (R-16, R-12): crear su usuario o cambiarle la contraseña. Lo
// que manda el navegador se valida otra vez aquí, y la capa de acceso exige un administrador.
import { refresh } from "next/cache";
import { validarAcceso, type ErroresAcceso } from "@/lib/acceso";
import { cambiarContrasena, crearAcceso, type ResultadoAcceso } from "@/lib/servidor/accesos";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import { esIdTrabajador } from "@/lib/trabajador";

export type EstadoAcceso =
  | { estado: "inicial" }
  | { estado: "error"; errores: ErroresAcceso; mensaje?: string }
  /** `vez` distingue un guardado del siguiente (el formulario se limpia con cada uno). */
  | { estado: "guardado"; creado: boolean; vez: number };

type Falla = Extract<ResultadoAcceso, { ok: false }>["motivo"];

const MENSAJES: Record<Falla, string> = {
  "correo-repetido": "Ese correo ya tiene una cuenta. Usa otro.",
  "contrasena-rechazada":
    "El servidor no aceptó esa contraseña por insegura. Usa una más larga, con letras y números.",
  "ya-tiene-acceso": "Este trabajador ya tiene acceso. Recarga la página.",
  "sin-acceso": "Este trabajador todavía no tiene acceso. Recarga la página.",
  "trabajador-no-disponible": "El trabajador no está activo: no se le puede dar acceso.",
  falla: "No se pudo guardar el acceso. Intenta de nuevo en un momento.",
};

function texto(formulario: FormData, campo: string): string {
  const v = formulario.get(campo);
  return typeof v === "string" ? v : "";
}

export async function guardarAccesoAccion(
  anterior: EstadoAcceso,
  formulario: FormData,
): Promise<EstadoAcceso> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const trabajadorId = texto(formulario, "trabajador");
  if (!esIdTrabajador(trabajadorId)) {
    return { estado: "error", errores: {}, mensaje: MENSAJES.falla };
  }
  const soloContrasena = texto(formulario, "modo") === "contrasena";
  const r = validarAcceso(
    { correo: texto(formulario, "correo"), contrasena: texto(formulario, "contrasena") },
    soloContrasena,
  );
  if (!r.ok) return { estado: "error", errores: r.errores };

  const guardado = soloContrasena
    ? await cambiarContrasena(trabajadorId, r.valor.contrasena)
    : await crearAcceso(trabajadorId, r.valor);
  if (!guardado.ok) {
    return guardado.motivo === "correo-repetido"
      ? { estado: "error", errores: { correo: MENSAJES["correo-repetido"] } }
      : { estado: "error", errores: {}, mensaje: MENSAJES[guardado.motivo] };
  }
  refresh();
  return {
    estado: "guardado",
    creado: !soloContrasena,
    vez: anterior.estado === "guardado" ? anterior.vez + 1 : 1,
  };
}
