"use server";
// Aprobar o rechazar los pagos que registran los trabajadores (R-16, R-04; T-14b). Lo que manda el
// navegador se valida otra vez aquí, y la capa de acceso exige un administrador antes de tocar la
// base. Al aprobar, la base guarda el abono con la misma función del abono rápido.
import { refresh } from "next/cache";
import { validarMotivoCobro } from "@/lib/cobro-trabajador";
import {
  aprobarCobro,
  rechazarCobro,
  type ResultadoResolverCobro,
} from "@/lib/servidor/cobros-trabajador";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import { esUuid } from "@/lib/uuid";

export type EstadoResolverCobro =
  | { estado: "inicial" }
  | { estado: "error"; errorMotivo?: string; mensaje?: string }
  | { estado: "resuelto"; aprobado: boolean };

const YA_RESUELTO = "Este pago ya fue resuelto. Recarga la página.";
const FALLA = "No se pudo guardar. Intenta de nuevo en un momento.";

function leerId(formulario: FormData): string | null {
  const id = formulario.get("cobro");
  return typeof id === "string" && esUuid(id) ? id : null;
}

function comoEstado(r: Exclude<ResultadoResolverCobro, { ok: true }>): EstadoResolverCobro {
  return {
    estado: "error",
    mensaje: r.motivo === "ya-resuelto" ? YA_RESUELTO : (r.mensaje ?? FALLA),
  };
}

export async function aprobarCobroAccion(
  _anterior: EstadoResolverCobro,
  formulario: FormData,
): Promise<EstadoResolverCobro> {
  // Primero quién llama (guía de Next, Data Security); la capa de acceso lo vuelve a exigir.
  await requerirAdministrador();
  const id = leerId(formulario);
  if (!id) return { estado: "error", mensaje: FALLA };
  const r = await aprobarCobro(id);
  if (!r.ok) return comoEstado(r);
  // Vuelve a leer esta pantalla, el aviso de pendientes y el cuadre.
  refresh();
  return { estado: "resuelto", aprobado: true };
}

export async function rechazarCobroAccion(
  _anterior: EstadoResolverCobro,
  formulario: FormData,
): Promise<EstadoResolverCobro> {
  await requerirAdministrador();
  const id = leerId(formulario);
  if (!id) return { estado: "error", mensaje: FALLA };
  const textoMotivo = formulario.get("motivo");
  const m = validarMotivoCobro(typeof textoMotivo === "string" ? textoMotivo : "");
  if (!m.ok) return { estado: "error", errorMotivo: m.error };
  const r = await rechazarCobro(id, m.valor);
  if (!r.ok) return comoEstado(r);
  refresh();
  return { estado: "resuelto", aprobado: false };
}
