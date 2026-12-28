// Capa de acceso a la caja (R-14). Cada función exige un administrador cerca del dato y usa su propia
// sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unstable_rethrow } from "next/navigation";
import {
  deudasConTrabajadores,
  inicioDeCaja,
  resumenCaja,
  type CajaParaPrestar,
  type MovimientoNuevo,
  type PagoTrabajador,
  type ResumenCaja,
  type TipoMovimiento,
} from "@/lib/caja";
import type {
  AbonoCierre,
  CicloCierre,
  DatosCierre,
  MovimientoCierre,
  PagoCierre,
} from "@/lib/cierres";
import type { PagoNuevo } from "@/lib/liquidacion";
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
  estado: CicloCierre["estado"];
  ciclo: number;
  total: number;
  abonado: number;
  entregado: number | null;
  en_caja: boolean;
  abonado_en_caja: number;
  trabajador_id: string | null;
  interes_trabajador: number;
  desembolso: string | null;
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
 * Number() lo deja explícito. Quien llama ya exigió un administrador. Con `prestamoIds`, solo los de
 * esos préstamos.
 */
export async function leerCiclos(
  supabase: SupabaseClient,
  prestamoIds?: readonly string[],
): Promise<CicloCierre[]> {
  const filas = await leerTodas<FilaCiclo>((desde, hasta) => {
    const consulta = supabase
      .from("ciclos_caja")
      .select(
        "prestamo_id, estado, ciclo, total, abonado, entregado, en_caja, abonado_en_caja, trabajador_id, interes_trabajador, desembolso",
        { count: "exact" },
      );
    return (prestamoIds ? consulta.in("prestamo_id", prestamoIds) : consulta)
      .order("prestamo_id")
      .order("ciclo")
      .range(desde, hasta)
      .returns<FilaCiclo[]>();
  }, "los préstamos de la caja");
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
    desembolso: f.desembolso ?? null,
  }));
}

interface FilaPago {
  trabajador_id: string;
  valor: number;
  fecha: string;
}

/** Todos los pagos a trabajadores (R-18), por páginas. Quien llama ya exigió un administrador. */
async function leerPagos(supabase: SupabaseClient): Promise<PagoCierre[]> {
  const filas = await leerTodas<FilaPago>(
    (desde, hasta) =>
      supabase
        .from("pagos_trabajadores")
        .select("trabajador_id, valor, fecha", { count: "exact" })
        .order("id")
        .range(desde, hasta)
        .returns<FilaPago[]>(),
    "los pagos a trabajadores",
  );
  return filas.map((f) => ({
    trabajadorId: f.trabajador_id,
    valor: Number(f.valor),
    fecha: f.fecha,
  }));
}

/**
 * Resumen de la caja y el día en que abrió (primer ingreso): lee todos los ciclos de los préstamos y
 * todos los movimientos, por páginas.
 */
async function leerCaja(): Promise<{ resumen: ResumenCaja; inicio: string | null }> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const [ciclos, movimientos, pagos] = await Promise.all([
    leerCiclos(supabase),
    leerTodas<Pick<MovimientoListado, "tipo" | "valor" | "fecha">>(
      (desde, hasta) =>
        supabase
          .from("movimientos_caja")
          .select("tipo, valor, fecha", { count: "exact" })
          .order("id")
          .range(desde, hasta)
          .returns<Pick<MovimientoListado, "tipo" | "valor" | "fecha">[]>(),
      "los movimientos de caja",
    ),
    leerPagos(supabase),
  ]);
  return {
    resumen: resumenCaja(
      ciclos,
      movimientos.map((m) => ({ tipo: m.tipo, valor: Number(m.valor) })),
      pagos,
    ),
    inicio: inicioDeCaja(movimientos),
  };
}

/** Resumen de la caja (ver `leerCaja`). */
export async function leerResumenCaja(): Promise<ResumenCaja> {
  return (await leerCaja()).resumen;
}

interface FilaAbono {
  prestamo_id: string;
  ciclo: number;
  valor: number;
  fecha: string;
}

/**
 * Todo lo que necesitan los cierres (R-18): ciclos con su fecha, cada abono, cada movimiento y cada
 * pago, con su fecha, por páginas. La caja abre el día del primer ingreso.
 */
export async function leerDatosCierre(): Promise<DatosCierre> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const [ciclos, abonos, movimientos, pagos] = await Promise.all([
    leerCiclos(supabase),
    leerTodas<FilaAbono>(
      (desde, hasta) =>
        supabase
          .from("abonos")
          .select("prestamo_id, ciclo, valor, fecha", { count: "exact" })
          .order("id")
          .range(desde, hasta)
          .returns<FilaAbono[]>(),
      "los abonos",
    ),
    leerTodas<Pick<MovimientoListado, "tipo" | "valor" | "fecha">>(
      (desde, hasta) =>
        supabase
          .from("movimientos_caja")
          .select("tipo, valor, fecha", { count: "exact" })
          .order("id")
          .range(desde, hasta)
          .returns<Pick<MovimientoListado, "tipo" | "valor" | "fecha">[]>(),
      "los movimientos de caja",
    ),
    leerPagos(supabase),
  ]);
  const movimientosCierre: MovimientoCierre[] = movimientos.map((m) => ({
    tipo: m.tipo,
    valor: Number(m.valor),
    fecha: m.fecha,
  }));
  const ingresos = movimientosCierre.filter((m) => m.tipo === "ingreso").map((m) => m.fecha);
  return {
    inicioCaja: ingresos.length > 0 ? ingresos.reduce((a, b) => (b < a ? b : a)) : null,
    ciclos,
    abonos: abonos.map((a): AbonoCierre => ({
      prestamoId: a.prestamo_id,
      ciclo: Number(a.ciclo),
      valor: Number(a.valor),
      fecha: a.fecha,
    })),
    movimientos: movimientosCierre,
    pagos,
  };
}

/** Lo que se le debe a cada trabajador hoy (R-18, T-23): su parte de lo cobrado en caja − lo pagado. */
export async function leerDeudasConTrabajadores(): Promise<Map<string, number>> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const [ciclos, pagos] = await Promise.all([leerCiclos(supabase), leerPagos(supabase)]);
  return deudasConTrabajadores(ciclos, pagos satisfies PagoTrabajador[]);
}

/**
 * Lo disponible para prestar y el día en que abrió la caja, para el aviso al crear un préstamo. Si no
 * se puede leer devuelve null y el formulario sigue sin aviso (el aviso no debe impedir prestar).
 */
export async function cajaParaPrestar(): Promise<CajaParaPrestar | null> {
  try {
    const { resumen, inicio } = await leerCaja();
    return { disponible: resumen.disponible, inicio };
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

export interface PagoListado {
  id: string;
  trabajadorId: string;
  nombre: string;
  valor: number;
  fecha: string;
  nota: string | null;
}

interface FilaPagoListado {
  id: string;
  trabajador_id: string;
  valor: number;
  fecha: string;
  nota: string | null;
  trabajadores: { nombre: string } | null;
}

/** Los pagos a trabajadores más recientes primero, con el nombre del trabajador. */
export async function listarPagos(limite = 50): Promise<PagoListado[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("pagos_trabajadores")
    .select("id, trabajador_id, valor, fecha, nota, trabajadores(nombre)")
    .order("fecha", { ascending: false })
    .order("creado_en", { ascending: false })
    .limit(limite)
    .returns<FilaPagoListado[]>();
  if (error) throw new Error("No se pudieron leer los pagos a trabajadores", { cause: error });
  return data.map((p) => ({
    id: p.id,
    trabajadorId: p.trabajador_id,
    nombre: p.trabajadores?.nombre ?? "Trabajador",
    valor: Number(p.valor),
    fecha: p.fecha,
    nota: p.nota,
  }));
}

/** Guarda un pago a un trabajador ya validado (y revisado contra su deuda). La base pone el autor. */
export async function registrarPago(pago: PagoNuevo): Promise<{ ok: true } | { ok: false }> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.from("pagos_trabajadores").insert({
    trabajador_id: pago.trabajadorId,
    valor: pago.valor,
    fecha: pago.fecha,
    nota: pago.nota,
  });
  if (error) {
    console.error("Caja: falla al guardar el pago al trabajador", error.code);
    return { ok: false };
  }
  return { ok: true };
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
