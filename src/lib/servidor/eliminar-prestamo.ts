// Capa de acceso para eliminar un crédito (R-02, R-14; T-33). Exige un administrador cerca del dato y
// usa su propia sesión de Supabase: la función de la base lo vuelve a exigir.
import "server-only";
import { unstable_rethrow } from "next/navigation";
import { paraEliminar, type EliminacionValida, type ParaEliminar } from "@/lib/eliminar-prestamo";
import type { EstadoGuardado } from "@/lib/ficha-cliente";
import { leerCiclos } from "./caja";
import { falloDeEscritura } from "./errores";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

// Los montos son bigint en la base: PostgREST puede darlos como texto, y aquí se pasan a número.
type Monto = number | string;

interface FilaPrestamo {
  id: string;
  ciclo: number;
  estado: EstadoGuardado;
  abonos: { valor: Monto }[];
  cobros_trabajador: { valor: Monto; estado: string }[];
  solicitudes_cambio: { tipo: string; estado: string }[];
  eventos: { id: number | string }[];
}

/**
 * Lo que se muestra antes de eliminar cada crédito, por id. Si no se puede leer devuelve null: la
 * ficha se muestra igual, solo que sin poder eliminar.
 */
export async function leerParaEliminar(
  prestamoIds: readonly string[],
): Promise<Record<string, ParaEliminar> | null> {
  await requerirAdministrador();
  if (prestamoIds.length === 0) return {};
  try {
    const supabase = await supabaseConSesion();
    // Primero lo que se compara al borrar y después las cifras de la caja, no a la vez: si el crédito
    // cambia entre las dos lecturas, lo visto queda viejo y la base no lo borra.
    const { data, error } = await supabase
      .from("prestamos")
      .select(
        "id, ciclo, estado, abonos(valor), cobros_trabajador(valor, estado), solicitudes_cambio(tipo, estado), eventos(id)",
      )
      .in("id", prestamoIds)
      .returns<FilaPrestamo[]>();
    if (error) throw new Error(`No se pudieron leer los créditos: ${error.code}`);
    const ciclos = await leerCiclos(supabase, prestamoIds);
    return Object.fromEntries(
      data.map((p) => [
        p.id,
        paraEliminar(
          {
            estado: p.estado,
            ciclo: Number(p.ciclo),
            abonado: p.abonos.reduce((s, a) => s + Number(a.valor), 0),
            evento: p.eventos.reduce((m, e) => Math.max(m, Number(e.id)), 0),
          },
          ciclos.filter((c) => c.prestamoId === p.id),
          p.cobros_trabajador.filter((c) => c.estado === "pendiente").map((c) => Number(c.valor)),
          p.solicitudes_cambio.filter((s) => s.estado === "pendiente").map((s) => s.tipo),
        ),
      ]),
    );
  } catch (e) {
    // Los errores internos de Next suben (ver `cajaParaPrestar`).
    unstable_rethrow(e);
    console.error("Eliminar crédito: no se pudo leer", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Elimina un crédito ya validado. La base compara lo visto, guarda la copia y borra todo junto. */
export async function eliminarPrestamo(
  e: EliminacionValida,
): Promise<{ ok: true } | { ok: false; mensaje?: string }> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.rpc("eliminar_prestamo", {
    p_prestamo_id: e.prestamoId,
    p_ciclo_visto: e.cicloVisto,
    p_abonado_visto: e.abonadoVisto,
    p_pendiente_visto: e.pendienteVisto,
    p_evento_visto: e.eventoVisto,
    p_motivo: e.motivo,
  });
  if (error) return falloDeEscritura("Eliminar crédito", "eliminarlo", error);
  return { ok: true };
}
