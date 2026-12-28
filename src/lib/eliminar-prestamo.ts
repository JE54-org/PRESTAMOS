// Eliminar un crédito del todo (R-02, R-14; T-33). Lógica pura: lo que se muestra antes de confirmar
// (lo entregado, lo abonado y cómo queda el efectivo en caja) y la validación del formulario. La base
// lo revisa otra vez y borra en una transacción (supabase/migrations/20261224120000_eliminar_prestamo.sql).
import { MOTIVO_MAXIMO, MOTIVO_MINIMO } from "./abono";
import type { CicloCaja, EstadoPrestamoCaja } from "./caja";
import { formatearPesos } from "./prestamo";
import { esUuid } from "./uuid";

/** Lo que se ve de un crédito antes de eliminarlo. */
export interface ParaEliminar {
  /**
   * Ciclo, lo abonado (de todos los ciclos) y el último evento (0 si no tiene): con lo que está por
   * aprobar, la base no borra si ya no son estos.
   */
  ciclo: number;
  abonado: number;
  evento: number;
  /** Capital inicial más lo entregado en cada renovación; null si no quedó registrado. */
  entregado: number | null;
  /** Lo que vuelve a la caja y lo que sale de ella al eliminarlo; null si no se puede saber. */
  caja: { vuelve: number; sale: number } | null;
  /** Pagos que registró su trabajador y siguen por aprobar. */
  porAprobar: { cantidad: number; valor: number };
  /** Renovaciones y anulaciones que pidió su trabajador y siguen sin responder. */
  cambios: { renovaciones: number; anulaciones: number };
}

/**
 * Arma lo que se muestra con los ciclos del crédito en la vista `ciclos_caja`. El efecto en la caja es
 * el de `resumenCaja`: solo cuenta lo entregado y lo abonado desde que abrió, y un préstamo anulado no
 * cuenta. Si falta el dinero entregado de algún ciclo no se da ninguna cifra de la caja.
 */
export function paraEliminar(
  prestamo: { estado: EstadoPrestamoCaja; ciclo: number; abonado: number; evento: number },
  ciclos: readonly Pick<CicloCaja, "entregado" | "enCaja" | "abonadoEnCaja">[],
  pagosPorAprobar: readonly number[],
  cambiosPorResponder: readonly string[],
): ParaEliminar {
  const completo = ciclos.length > 0 && ciclos.every((c) => c.entregado !== null);
  const sumar = (valores: readonly number[]) => valores.reduce((s, v) => s + v, 0);
  let caja: ParaEliminar["caja"] = null;
  if (prestamo.estado === "anulado") caja = { vuelve: 0, sale: 0 };
  else if (completo) {
    caja = {
      vuelve: sumar(ciclos.map((c) => (c.enCaja ? (c.entregado ?? 0) : 0))),
      sale: sumar(ciclos.map((c) => c.abonadoEnCaja)),
    };
  }
  return {
    ciclo: prestamo.ciclo,
    abonado: prestamo.abonado,
    evento: prestamo.evento,
    entregado: completo ? sumar(ciclos.map((c) => c.entregado ?? 0)) : null,
    caja,
    porAprobar: { cantidad: pagosPorAprobar.length, valor: sumar(pagosPorAprobar) },
    cambios: {
      renovaciones: cambiosPorResponder.filter((tipo) => tipo === "renovacion").length,
      anulaciones: cambiosPorResponder.filter((tipo) => tipo === "anular_abono").length,
    },
  };
}

/** Cómo queda el efectivo en caja, en palabras. */
export function textoEfectoCaja(caja: ParaEliminar["caja"]): string {
  if (caja === null) {
    return "La caja quedará como si este crédito no hubiera existido. No quedó registrado todo el dinero que se entregó, así que no se puede decir cuánto cambia.";
  }
  const { vuelve, sale } = caja;
  if (vuelve === 0 && sale === 0) {
    return "El efectivo en caja no cambia: nada de este crédito cuenta en ella.";
  }
  const partes = [
    vuelve > 0 && `vuelven ${formatearPesos(vuelve)} que se entregaron`,
    sale > 0 && `salen ${formatearPesos(sale)} que se abonaron`,
  ].filter(Boolean);
  const neto = vuelve - sale;
  const resultado =
    neto === 0 ? "queda igual" : `${neto > 0 ? "sube" : "baja"} ${formatearPesos(Math.abs(neto))}`;
  return `En la caja ${partes.join(" y ")}: el efectivo ${resultado}.`;
}

/** Aviso de los pagos del trabajador que se borran sin aprobar, o null si no hay. */
export function textoPorAprobar({ cantidad, valor }: ParaEliminar["porAprobar"]): string | null {
  if (cantidad === 0) return null;
  return cantidad === 1
    ? `Hay 1 pago del trabajador por aprobar (${formatearPesos(valor)}): también se borra.`
    : `Hay ${cantidad} pagos del trabajador por aprobar (${formatearPesos(valor)}): también se borran.`;
}

/** Aviso de las solicitudes del trabajador que se borran sin responder, o null si no hay. */
export function textoCambiosPorResponder({
  renovaciones,
  anulaciones,
}: ParaEliminar["cambios"]): string | null {
  const total = renovaciones + anulaciones;
  if (total === 0) return null;
  const partes = [
    renovaciones > 0 && "renovarlo",
    anulaciones > 0 && (anulaciones === 1 ? "anular un pago" : `anular ${anulaciones} pagos`),
  ].filter(Boolean);
  return `El trabajador pidió ${partes.join(" y ")} y no lo has respondido: ${
    total === 1 ? "esa solicitud también se borra" : "esas solicitudes también se borran"
  }.`;
}

/** El motivo sin espacios de sobra, o el error para mostrar. */
export function validarMotivoEliminar(
  texto: string,
): { ok: true; motivo: string } | { ok: false; error: string } {
  const motivo = texto.trim();
  if (motivo.length < MOTIVO_MINIMO || motivo.length > MOTIVO_MAXIMO) {
    return {
      ok: false,
      error: `Escribe por qué lo eliminas (de ${MOTIVO_MINIMO} a ${MOTIVO_MAXIMO} letras).`,
    };
  }
  return { ok: true, motivo };
}

export interface EliminacionValida {
  prestamoId: string;
  cicloVisto: number;
  abonadoVisto: number;
  pendienteVisto: number;
  eventoVisto: number;
  motivo: string;
}

/** Un entero sin signo escrito solo con dígitos; null si no lo es. */
function entero(valor: FormDataEntryValue | null): number | null {
  if (typeof valor !== "string" || !/^\d{1,15}$/.test(valor)) return null;
  return Number(valor);
}

/** Valida lo que manda el formulario: el crédito, lo que se vio, el motivo y la confirmación. */
export function validarEliminar(
  formulario: FormData,
): { ok: true; valor: EliminacionValida } | { ok: false; error: string } {
  const prestamoId = formulario.get("prestamo");
  const cicloVisto = entero(formulario.get("ciclo"));
  const abonadoVisto = entero(formulario.get("abonado"));
  const pendienteVisto = entero(formulario.get("pendiente"));
  const eventoVisto = entero(formulario.get("evento"));
  if (
    typeof prestamoId !== "string" ||
    !esUuid(prestamoId) ||
    cicloVisto === null ||
    cicloVisto < 1 ||
    abonadoVisto === null ||
    pendienteVisto === null ||
    eventoVisto === null
  ) {
    return {
      ok: false,
      error: "No se pudo leer el crédito. Recarga la ficha y vuelve a intentar.",
    };
  }
  const motivo = formulario.get("motivo");
  const r = validarMotivoEliminar(typeof motivo === "string" ? motivo : "");
  if (!r.ok) return r;
  if (formulario.get("confirmar") !== "si") {
    return { ok: false, error: "Confirma que quieres eliminar el crédito." };
  }
  return {
    ok: true,
    valor: { prestamoId, cicloVisto, abonadoVisto, pendienteVisto, eventoVisto, motivo: r.motivo },
  };
}
