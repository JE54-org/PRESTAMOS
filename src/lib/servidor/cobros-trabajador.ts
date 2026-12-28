// Capa de acceso de los pagos que registra el trabajador y que el dueño aprueba (R-16, R-04; T-14b).
// Cada función exige el rol que le toca (trabajador o administrador) cerca del dato y usa su propia
// sesión de Supabase: RLS y las funciones de la base lo vuelven a exigir.
import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import {
  avisoDelCobro,
  cuadresPorTrabajador,
  CUADRE_VACIO,
  opcionesDeCobro,
  type CobroNuevo,
  type CuadreCobros,
  type EstadoCobro,
  type FilaCuadre,
  type OpcionCobro,
} from "@/lib/cobro-trabajador";
import { fechaEnColombia } from "@/lib/prestamo";
import { leerTodas } from "./caja";
import { pendientesYResueltas } from "./recientes";
import { requerirAdministrador, requerirTrabajador } from "./sesion";
import { supabaseConSesion } from "./supabase";

// Los montos son bigint en la base: PostgREST puede darlos como texto, y aquí se pasan a número.
type Monto = number | string;

const suma = (filas: { valor: Monto }[]) => filas.reduce((s, f) => s + Number(f.valor), 0);

/** Suma de las filas de un ciclo (el ciclo también puede llegar como texto). */
const sumaDelCiclo = (filas: { ciclo: number; valor: Monto }[], ciclo: number) =>
  suma(filas.filter((f) => Number(f.ciclo) === ciclo));

// Lado del trabajador ---------------------------------------------------------------------------

interface FilaPrestamoCobro {
  id: string;
  ciclo: number;
  desembolso: string;
  cliente: { nombre: string; barrio: string | null } | null;
  cuotas: { ciclo: number; valor: Monto }[];
  abonos: { ciclo: number; valor: Monto }[];
}

interface FilaPendientePropia {
  prestamo_id: string;
  ciclo: number;
  valor: Monto;
}

/**
 * Los préstamos activos del trabajador a los que les puede registrar un pago, con su saldo, lo que
 * ya espera aprobación y el tope. Por páginas (PostgREST corta en 1000 filas).
 */
export async function leerPrestamosParaCobrar(): Promise<{ hoy: string; opciones: OpcionCobro[] }> {
  const { trabajadorId } = await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const [prestamos, pendientes] = await Promise.all([
    leerTodas<FilaPrestamoCobro>(
      (desde, hasta) =>
        supabase
          .from("prestamos")
          .select(
            "id, ciclo, desembolso, cliente:clientes(nombre, barrio), cuotas(ciclo, valor), abonos(ciclo, valor)",
            { count: "exact" },
          )
          .eq("estado", "activo")
          // RLS ya solo le deja ver los suyos; el filtro lo deja explícito.
          .eq("trabajador_id", trabajadorId)
          .order("id")
          .range(desde, hasta)
          .returns<FilaPrestamoCobro[]>(),
      "tus préstamos",
    ),
    leerTodas<FilaPendientePropia>(
      (desde, hasta) =>
        supabase
          .from("cobros_trabajador")
          .select("prestamo_id, ciclo, valor", { count: "exact" })
          .eq("estado", "pendiente")
          .order("id")
          .range(desde, hasta)
          .returns<FilaPendientePropia[]>(),
      "tus pagos pendientes",
    ),
  ]);
  await connection();
  const opciones = opcionesDeCobro(
    prestamos.flatMap((p) => {
      if (!p.cliente) {
        console.error("Pagos del trabajador: préstamo sin cliente visible", p.id);
        return [];
      }
      const ciclo = Number(p.ciclo);
      return [
        {
          id: p.id,
          cliente: p.cliente.nombre,
          barrio: p.cliente.barrio,
          desembolso: p.desembolso,
          total: sumaDelCiclo(p.cuotas, ciclo),
          abonado: sumaDelCiclo(p.abonos, ciclo),
          pendiente: sumaDelCiclo(
            pendientes.filter((c) => c.prestamo_id === p.id),
            ciclo,
          ),
        },
      ];
    }),
  );
  return { hoy: fechaEnColombia(new Date()), opciones };
}

export interface MiCobro {
  id: string;
  estado: EstadoCobro;
  cliente: string;
  valor: number;
  fecha: string;
  nota: string | null;
  motivoRechazo: string | null;
  creadoEn: string;
  resueltoEn: string | null;
  /** Se aprobó, pero su abono se anuló después (T-32). */
  anulado: boolean;
}

interface FilaMiCobro {
  id: string;
  estado: EstadoCobro;
  valor: Monto;
  fecha: string;
  nota: string | null;
  motivo_rechazo: string | null;
  creado_en: string;
  resuelto_en: string | null;
  abono_id: string | null;
  prestamo: { cliente: { nombre: string } | null } | null;
}

/** Cuántos pagos ya respondidos ve el trabajador; los pendientes salen todos. */
export const COBROS_RECIENTES = 50;

/** Los pagos que registró el trabajador: todos los pendientes y después los últimos respondidos. */
export async function listarMisCobros(): Promise<MiCobro[]> {
  await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const consulta = () =>
    supabase
      .from("cobros_trabajador")
      .select(
        "id, estado, valor, fecha, nota, motivo_rechazo, creado_en, resuelto_en, abono_id, prestamo:prestamos(cliente:clientes(nombre))",
        { count: "exact" },
      );
  const data = await pendientesYResueltas<FilaMiCobro>(
    (desde, hasta) =>
      consulta()
        .eq("estado", "pendiente")
        .order("creado_en", { ascending: false })
        .order("id")
        .range(desde, hasta)
        .returns<FilaMiCobro[]>(),
    () =>
      consulta()
        .neq("estado", "pendiente")
        .order("resuelto_en", { ascending: false })
        .limit(COBROS_RECIENTES)
        .returns<FilaMiCobro[]>(),
    "tus pagos",
  );
  const vigentes = await abonosVigentes(data.flatMap((f) => (f.abono_id ? [f.abono_id] : [])));
  return data.map((f) => ({
    id: f.id,
    estado: f.estado,
    cliente: f.prestamo?.cliente?.nombre ?? "Cliente",
    valor: Number(f.valor),
    fecha: f.fecha,
    nota: f.nota,
    motivoRechazo: f.motivo_rechazo,
    creadoEn: f.creado_en,
    resueltoEn: f.resuelto_en,
    anulado: f.abono_id !== null && !vigentes.has(f.abono_id),
  }));
}

/** De esos abonos, los que siguen guardados: el que falta se anuló (cobros_trabajador no tiene FK). */
async function abonosVigentes(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("abonos")
    .select("id")
    .in("id", ids)
    .returns<{ id: string }[]>();
  if (error) throw new Error("No se pudieron leer tus pagos", { cause: error });
  return new Set(data.map((a) => a.id));
}

interface FilaVistaCuadre {
  trabajador_id: string;
  estado: EstadoCobro;
  cantidad: number;
  valor: Monto;
  anulado: boolean;
}

async function leerFilasCuadre(): Promise<FilaCuadre[]> {
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("cuadre_cobros")
    .select("trabajador_id, estado, cantidad, valor, anulado")
    .returns<FilaVistaCuadre[]>();
  if (error) throw new Error("No se pudo leer el cuadre de los pagos", { cause: error });
  return data.map((f) => ({
    trabajadorId: f.trabajador_id,
    estado: f.estado,
    cantidad: Number(f.cantidad),
    valor: Number(f.valor),
    anulado: f.anulado === true,
  }));
}

/** El cuadre del trabajador de la sesión (RLS solo le deja ver el suyo). */
export async function leerMiCuadre(): Promise<CuadreCobros> {
  const { trabajadorId } = await requerirTrabajador();
  return cuadresPorTrabajador(await leerFilasCuadre()).get(trabajadorId) ?? CUADRE_VACIO;
}

export type ResultadoRegistrarCobro =
  { ok: true } | { ok: false; motivo: "prestamo-no-disponible" | "falla"; mensaje?: string };

/** Guarda el pago a nombre del trabajador de la sesión; queda pendiente. */
export async function registrarCobro(c: CobroNuevo): Promise<ResultadoRegistrarCobro> {
  const { trabajadorId } = await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.from("cobros_trabajador").insert({
    trabajador_id: trabajadorId,
    prestamo_id: c.prestamoId,
    valor: c.valor,
    fecha: c.fecha,
    nota: c.nota,
  });
  if (error) {
    // PR001: mensaje para el usuario (tope, fecha, préstamo no activo).
    if (error.code === "PR001") return { ok: false, motivo: "falla", mensaje: error.message };
    // 42501: el préstamo no es suyo o el trabajador ya no está activo.
    if (error.code === "42501") return { ok: false, motivo: "prestamo-no-disponible" };
    console.error("Pagos del trabajador: falla al guardar", error.code);
    return { ok: false, motivo: "falla" };
  }
  return { ok: true };
}

// Lado del administrador ------------------------------------------------------------------------

export interface CobroPendiente {
  id: string;
  trabajadorId: string;
  trabajador: string;
  prestamoId: string;
  cliente: { nombre: string; cedula: string };
  valor: number;
  fecha: string;
  nota: string | null;
  /** Día (AAAA-MM-DD, Colombia) en que lo registró. */
  registrado: string;
  /** Saldo del préstamo hoy (ciclo vigente). */
  saldo: number;
  /** Por qué ya no se puede aprobar (el préstamo cambió), o null. */
  aviso: string | null;
}

interface FilaCobroPendiente {
  id: string;
  trabajador_id: string;
  trabajador: { nombre: string } | null;
  prestamo_id: string;
  ciclo: number;
  valor: Monto;
  fecha: string;
  nota: string | null;
  creado_en: string;
  prestamo: {
    estado: string;
    ciclo: number;
    cliente: { nombre: string; cedula: string } | null;
    cuotas: { ciclo: number; valor: Monto }[];
    abonos: { ciclo: number; valor: Monto }[];
  } | null;
}

/**
 * Los pagos pendientes de todos los trabajadores, del más antiguo al más nuevo. Por páginas
 * (PostgREST corta en 1000 filas), con el id de desempate para que las páginas no se crucen.
 */
export async function listarCobrosPendientes(): Promise<CobroPendiente[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const filas = await leerTodas<FilaCobroPendiente>(
    (desde, hasta) =>
      supabase
        .from("cobros_trabajador")
        .select(
          "id, trabajador_id, trabajador:trabajadores(nombre), prestamo_id, ciclo, valor, fecha, nota, creado_en, prestamo:prestamos(estado, ciclo, cliente:clientes(nombre, cedula), cuotas(ciclo, valor), abonos(ciclo, valor))",
          { count: "exact" },
        )
        .eq("estado", "pendiente")
        .order("creado_en")
        .order("id")
        .range(desde, hasta)
        .returns<FilaCobroPendiente[]>(),
    "los pagos pendientes",
  );
  return filas.map((f) => {
    const valor = Number(f.valor);
    const ciclo = Number(f.ciclo);
    const p = f.prestamo;
    const cicloPrestamo = Number(p?.ciclo ?? 0);
    const saldo = p
      ? sumaDelCiclo(p.cuotas, cicloPrestamo) - sumaDelCiclo(p.abonos, cicloPrestamo)
      : 0;
    return {
      id: f.id,
      trabajadorId: f.trabajador_id,
      trabajador: f.trabajador?.nombre ?? "Trabajador",
      prestamoId: f.prestamo_id,
      cliente: p?.cliente ?? { nombre: "Cliente", cedula: "" },
      valor,
      fecha: f.fecha,
      nota: f.nota,
      registrado: fechaEnColombia(new Date(f.creado_en)),
      saldo,
      aviso: p
        ? avisoDelCobro({ valor, ciclo }, { estado: p.estado, ciclo: cicloPrestamo, saldo })
        : "No se pudo leer el préstamo de este pago.",
    };
  });
}

/** Cuántos pagos de trabajadores esperan aprobación (para el aviso). Una vez por petición. */
export const contarCobrosPendientes = cache(async (): Promise<number> => {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { count, error } = await supabase
    .from("cobros_trabajador")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente");
  if (error || count === null) {
    throw new Error("No se pudieron contar los pagos pendientes", { cause: error });
  }
  return count;
});

/** El cuadre de cada trabajador (los que no han registrado pagos no aparecen). */
export async function leerCuadres(): Promise<Map<string, CuadreCobros>> {
  await requerirAdministrador();
  return cuadresPorTrabajador(await leerFilasCuadre());
}

export type ResultadoResolverCobro =
  { ok: true } | { ok: false; motivo: "ya-resuelto" | "falla"; mensaje?: string };

function fallaAlResolver(
  error: { code?: string; message: string },
  que: string,
): ResultadoResolverCobro {
  // 55000 = ya resuelto; P0002 = no existe: para la pantalla es lo mismo.
  if (error.code === "55000" || error.code === "P0002") return { ok: false, motivo: "ya-resuelto" };
  // PR001: el préstamo cambió (renovado, ya no activo, saldo menor); el mensaje es para el usuario.
  if (error.code === "PR001") return { ok: false, motivo: "falla", mensaje: error.message };
  console.error(`${que}: falla al guardar`, error.code);
  return { ok: false, motivo: "falla" };
}

/** Aprueba el pago: la base lo guarda como abono con la función del abono rápido. */
export async function aprobarCobro(id: string): Promise<ResultadoResolverCobro> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.rpc("aprobar_cobro_trabajador", { p_cobro_id: id });
  if (error) return fallaAlResolver(error, "Aprobar pago del trabajador");
  return { ok: true };
}

/** Rechaza el pago con su motivo, que el trabajador ve. */
export async function rechazarCobro(id: string, motivo: string): Promise<ResultadoResolverCobro> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.rpc("rechazar_cobro_trabajador", {
    p_cobro_id: id,
    p_motivo: motivo,
  });
  if (error) return fallaAlResolver(error, "Rechazar pago del trabajador");
  return { ok: true };
}
