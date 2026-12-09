// Capa de acceso a la caja (R-14). Cada función exige un administrador cerca del dato y usa su propia
// sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_rethrow } from "next/navigation";
import {
  resumenCaja,
  type CicloCaja,
  type MovimientoNuevo,
  type ResumenCaja,
  type TipoMovimiento,
} from "@/lib/caja";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

export interface MovimientoListado {
  id: string;
  tipo: TipoMovimiento;
  valor: number;
  fecha: string;
  nota: string | null;
}

interface FilaCiclo {
  prestamo_id: string;
  estado: CicloCaja["estado"];
  ciclo: number;
  total: number;
  abonado: number;
  entregado: number | null;
  en_caja: boolean;
  abonado_en_caja: number;
  trabajador_id: string | null;
  interes_trabajador: number;
}

/** Filas por página: el tope de PostgREST (`max_rows`, 1000 en supabase/config.jsonc y en la nube). */
export const FILAS_POR_PAGINA = 1000;

interface Pagina<T> {
  data: T[] | null;
  error: unknown;
  count: number | null;
}

/**
 * Lee TODAS las filas de una consulta, por páginas. PostgREST corta cada respuesta en `max_rows`
 * sin avisar; con `count: "exact"` se sabe cuántas hay y se pide hasta tenerlas. Si una página
 * llega vacía antes de completarlas, falla: un total de dinero no se calcula con datos cortados.
 */
export async function leerTodas<T>(
  pedir: (desde: number, hasta: number) => PromiseLike<Pagina<T>>,
  que: string,
): Promise<T[]> {
  const filas: T[] = [];
  for (;;) {
    const { data, error, count } = await pedir(filas.length, filas.length + FILAS_POR_PAGINA - 1);
    if (error) throw new Error(`No se pudieron leer ${que}`, { cause: error });
    if (count === null) throw new Error(`No se pudo contar ${que}`);
    filas.push(...(data ?? []));
    if (filas.length >= count) return filas;
    if (!data || data.length === 0) {
      throw new Error(`Se leyeron ${filas.length} de ${count} filas de ${que}`);
    }
  }
}

/**
 * Todos los ciclos de la vista `ciclos_caja`, por páginas y con orden fijo (para que las páginas no
 * se repitan ni se salten filas). PostgREST entrega bigint como número de JSON o como texto:
 * Number() lo deja explícito. Quien llama ya exigió un administrador.
 */
export async function leerCiclos(supabase: SupabaseClient): Promise<CicloCaja[]> {
  const filas = await leerTodas<FilaCiclo>(
    (desde, hasta) =>
      supabase
        .from("ciclos_caja")
        .select(
          "prestamo_id, estado, ciclo, total, abonado, entregado, en_caja, abonado_en_caja, trabajador_id, interes_trabajador",
          { count: "exact" },
        )
        .order("prestamo_id")
        .order("ciclo")
        .range(desde, hasta)
        .returns<FilaCiclo[]>(),
    "los préstamos de la caja",
  );
  return filas.map((f) => ({
    prestamoId: f.prestamo_id,
    estado: f.estado,
    ciclo: Number(f.ciclo),
    total: Number(f.total),
    abonado: Number(f.abonado),
    entregado: f.entregado === null ? null : Number(f.entregado),
    enCaja: f.en_caja === true,
    abonadoEnCaja: Number(f.abonado_en_caja),
    trabajadorId: f.trabajador_id ?? null,
    interesTrabajador: Number(f.interes_trabajador),
  }));
}

/** Resumen de la caja: lee todos los ciclos de los préstamos y todos los movimientos, por páginas. */
export async function leerResumenCaja(): Promise<ResumenCaja> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const [ciclos, movimientos] = await Promise.all([
    leerCiclos(supabase),
    leerTodas<Pick<MovimientoListado, "tipo" | "valor">>(
      (desde, hasta) =>
        supabase
          .from("movimientos_caja")
          .select("tipo, valor", { count: "exact" })
          .order("id")
          .range(desde, hasta)
          .returns<Pick<MovimientoListado, "tipo" | "valor">[]>(),
      "los movimientos de caja",
    ),
  ]);
  return resumenCaja(
    ciclos,
    movimientos.map((m) => ({ tipo: m.tipo, valor: Number(m.valor) })),
  );
}

/**
 * Lo disponible para prestar, para el aviso al crear un préstamo. Si no se puede leer devuelve
 * null y el formulario sigue sin aviso (el aviso no debe impedir prestar).
 */
export async function disponibleEnCaja(): Promise<number | null> {
  try {
    return (await leerResumenCaja()).disponible;
  } catch (e) {
    // Los errores internos de Next (el redirect de requerirAdministrador, el prerender) suben
    // (node_modules/next/dist/docs/app/api-reference/functions/unstable_rethrow.md).
    unstable_rethrow(e);
    console.error("Caja: no se pudo leer lo disponible", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Los movimientos más recientes primero. */
export async function listarMovimientos(limite = 50): Promise<MovimientoListado[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("movimientos_caja")
    .select("id, tipo, valor, fecha, nota")
    .order("fecha", { ascending: false })
    .order("creado_en", { ascending: false })
    .limit(limite)
    .returns<MovimientoListado[]>();
  if (error) throw new Error("No se pudieron leer los movimientos de caja", { cause: error });
  return data.map((m) => ({ ...m, valor: Number(m.valor) }));
}

/** Guarda un ingreso o retiro ya validado. La base pone el autor y vuelve a revisar los límites. */
export async function registrarMovimiento(
  movimiento: MovimientoNuevo,
): Promise<{ ok: true } | { ok: false }> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.from("movimientos_caja").insert(movimiento);
  if (error) {
    console.error("Caja: falla al guardar el movimiento", error.code);
    return { ok: false };
  }
  return { ok: true };
}
