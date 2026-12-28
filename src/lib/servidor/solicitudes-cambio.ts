// Capa de acceso de los cambios que pide el trabajador y que el dueño aprueba (R-16; T-32): renovar,
// corregir los datos de un cliente y anular un pago. Cada función exige el rol que le toca cerca del
// dato y usa su propia sesión de Supabase: RLS y las funciones de la base lo vuelven a exigir.
import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import {
  AVISO_SIN_PRESTAMO,
  avisoAnulacion,
  avisoDatos,
  avisoRenovacion,
  cambiosDeDatos,
  type AvisoCambio,
  type CambioDeDato,
  type OrigenSolicitud,
  type TipoCambio,
} from "@/lib/cambio-trabajador";
import { pinNuevoAlEditar, type DatosCliente } from "@/lib/cliente";
import { fechaEnColombia, type Frecuencia } from "@/lib/prestamo";
import {
  formularioInicial,
  type FormularioRenovacion,
  type PrestamoParaRenovar,
  type RenovacionNueva,
} from "@/lib/renovacion";
import { esUuid } from "@/lib/uuid";
import type { EstadoSolicitud } from "./area-trabajador";
import { leerTodas } from "./caja";
import { aPrestamoParaRenovar } from "./renovaciones";
import { pendientesYResueltas } from "./recientes";
import { requerirAdministrador, requerirTrabajador } from "./sesion";
import { supabaseConSesion } from "./supabase";

// Los montos son bigint en la base: PostgREST puede darlos como texto, y aquí se pasan a número.
type Monto = number | string;

type FilaRenovar = Parameters<typeof aPrestamoParaRenovar>[0];

/** Lo que comparten las filas de los tres tipos; cada una llena solo sus campos. */
interface FilaCambio {
  id: string;
  tipo: TipoCambio;
  entregado: Monto | null;
  meses: number | null;
  frecuencia: Frecuencia | null;
  tasa: number | null;
  fecha: string | null;
  cedula: string | null;
  nombre: string | null;
  telefono: string | null;
  direccion: string | null;
  barrio: string | null;
  datos_antes: DatosCliente | null;
  abono_valor: Monto | null;
  abono_fecha: string | null;
  motivo: string | null;
  nota: string | null;
  creado_en: string;
}

const COLUMNAS_CAMBIO =
  "id, tipo, entregado, meses, frecuencia, tasa, fecha, cedula, nombre, telefono, direccion, barrio, datos_antes, abono_valor, abono_fecha, motivo, nota, creado_en";

/** Los datos pedidos del cliente (la base asegura que están los cinco en su tipo). */
function datosPedidos(f: FilaCambio): DatosCliente {
  return {
    cedula: f.cedula ?? "",
    nombre: f.nombre ?? "",
    telefono: f.telefono ?? "",
    direccion: f.direccion ?? "",
    barrio: f.barrio ?? "",
  };
}

// Lado del trabajador ---------------------------------------------------------------------------

/**
 * Un préstamo activo suyo para pedir renovarlo, o null. Sin la tasa ni el interés del dueño: ni se leen
 * ni llegan a la pantalla (`trabajador` va vacío para que el formulario no hable de reparto).
 */
export async function leerMiPrestamoParaRenovar(
  id: string,
): Promise<{ hoy: string; prestamo: PrestamoParaRenovar | null }> {
  const { trabajadorId } = await requerirTrabajador();
  await connection();
  const hoy = fechaEnColombia(new Date());
  if (!esUuid(id)) return { hoy, prestamo: null };
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("prestamos")
    .select(
      "id, ciclo, estado, meses, frecuencia, tasa, desembolso, cliente:clientes(nombre, cedula, barrio), cuotas(ciclo, numero, vence, valor), abonos(ciclo, valor, fecha)",
    )
    .eq("id", id)
    .eq("trabajador_id", trabajadorId)
    .eq("estado", "activo")
    .maybeSingle<
      Pick<
        FilaRenovar,
        | "id"
        | "ciclo"
        | "estado"
        | "meses"
        | "frecuencia"
        | "tasa"
        | "desembolso"
        | "cliente"
        | "cuotas"
        | "abonos"
      >
    >();
  if (error) throw new Error("No se pudo leer el préstamo para renovar", { cause: error });
  return {
    hoy,
    prestamo:
      data &&
      aPrestamoParaRenovar({
        ...data,
        tasa_dueno: null,
        interes: 0,
        interes_dueno: 0,
        interes_trabajador_arrastrado: 0,
        trabajador: null,
        eventos: [],
      }),
  };
}

/** Los datos de un cliente que hoy es suyo, o null. */
export async function leerMiCliente(id: string): Promise<(DatosCliente & { id: string }) | null> {
  const { trabajadorId } = await requerirTrabajador();
  if (!esUuid(id)) return null;
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select("id, cedula, nombre, telefono, direccion, barrio")
    .eq("id", id)
    .eq("trabajador_id", trabajadorId)
    .maybeSingle<DatosCliente & { id: string }>();
  if (error) throw new Error("No se pudieron leer los datos del cliente", { cause: error });
  return data;
}

export interface PrestamoConPagos {
  id: string;
  cliente: string;
  barrio: string;
  pagado: boolean;
  /** Los pagos ya aprobados del ciclo vigente, del más reciente al más antiguo. */
  pagos: { id: string; valor: number; fecha: string }[];
}

interface FilaConPagos {
  id: string;
  ciclo: number;
  estado: string;
  cliente: { nombre: string; barrio: string } | null;
  abonos: { id: string; ciclo: number; valor: Monto; fecha: string }[];
}

/**
 * Sus préstamos con pagos que se pueden pedir anular: los del ciclo vigente, también de un préstamo ya
 * pagado (el pago mal registrado pudo ser el último). Con `id`, solo ese préstamo.
 */
export async function listarPrestamosConPagos(id?: string): Promise<PrestamoConPagos[]> {
  const { trabajadorId } = await requerirTrabajador();
  if (id !== undefined && !esUuid(id)) return [];
  const supabase = await supabaseConSesion();
  const filas = await leerTodas<FilaConPagos>((desde, hasta) => {
    const consulta = supabase
      .from("prestamos")
      .select(
        "id, ciclo, estado, cliente:clientes(nombre, barrio), abonos(id, ciclo, valor, fecha)",
        {
          count: "exact",
        },
      )
      .eq("trabajador_id", trabajadorId)
      .in("estado", ["activo", "pagado"]);
    return (id === undefined ? consulta : consulta.eq("id", id))
      .order("id")
      .range(desde, hasta)
      .returns<FilaConPagos[]>();
  }, "tus préstamos");
  return filas
    .map((f) => ({
      id: f.id,
      cliente: f.cliente?.nombre ?? "Cliente",
      barrio: f.cliente?.barrio ?? "",
      pagado: f.estado === "pagado",
      pagos: f.abonos
        .filter((a) => Number(a.ciclo) === Number(f.ciclo))
        .map((a) => ({ id: a.id, valor: Number(a.valor), fecha: a.fecha }))
        .sort((a, b) => b.fecha.localeCompare(a.fecha)),
    }))
    .filter((p) => p.pagos.length > 0)
    .sort(
      (a, b) =>
        Number(a.pagado) - Number(b.pagado) ||
        a.cliente.localeCompare(b.cliente, "es") ||
        a.id.localeCompare(b.id),
    );
}

/** Lo que el trabajador pidió al renovar. */
interface RenovacionPedida {
  entregado: number;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  fecha: string;
}

function renovacionPedida(f: FilaCambio): RenovacionPedida {
  return {
    entregado: Number(f.entregado),
    meses: Number(f.meses),
    frecuencia: f.frecuencia as Frecuencia,
    tasa: Number(f.tasa),
    fecha: f.fecha ?? "",
  };
}

export interface MiCambio {
  id: string;
  tipo: TipoCambio;
  estado: EstadoSolicitud;
  cliente: string;
  /** renovacion */
  renovacion: RenovacionPedida | null;
  /** datos_cliente: lo que cambia. */
  cambios: CambioDeDato[];
  /** anular_abono */
  pago: { valor: number; fecha: string; motivo: string } | null;
  motivoRechazo: string | null;
  creadoEn: string;
  resueltoEn: string | null;
}

interface FilaMiCambio extends FilaCambio {
  estado: EstadoSolicitud;
  motivo_rechazo: string | null;
  resuelto_en: string | null;
  cliente: { nombre: string } | null;
}

/** Cuántos cambios ya respondidos ve el trabajador; los pendientes salen todos. */
export const CAMBIOS_RECIENTES = 30;

/** Los cambios que pidió el trabajador: todos los pendientes y después los últimos respondidos. */
export async function listarMisCambios(): Promise<MiCambio[]> {
  await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const consulta = () =>
    supabase
      .from("solicitudes_cambio")
      .select(`${COLUMNAS_CAMBIO}, estado, motivo_rechazo, resuelto_en, cliente:clientes(nombre)`, {
        count: "exact",
      });
  const data = await pendientesYResueltas<FilaMiCambio>(
    (desde, hasta) =>
      consulta()
        .eq("estado", "pendiente")
        .order("creado_en", { ascending: false })
        .order("id")
        .range(desde, hasta)
        .returns<FilaMiCambio[]>(),
    () =>
      consulta()
        .neq("estado", "pendiente")
        .order("resuelto_en", { ascending: false })
        .limit(CAMBIOS_RECIENTES)
        .returns<FilaMiCambio[]>(),
    "tus solicitudes de cambio",
  );
  return data.map((f) => ({
    id: f.id,
    tipo: f.tipo,
    estado: f.estado,
    // El nombre que tenía al pedirlo, si se pidió cambiarlo; si no, el de ahora.
    cliente: f.datos_antes?.nombre ?? f.cliente?.nombre ?? "Cliente",
    renovacion: f.tipo === "renovacion" ? renovacionPedida(f) : null,
    cambios: f.datos_antes ? cambiosDeDatos(f.datos_antes, datosPedidos(f)) : [],
    pago:
      f.tipo === "anular_abono"
        ? { valor: Number(f.abono_valor), fecha: f.abono_fecha ?? "", motivo: f.motivo ?? "" }
        : null,
    motivoRechazo: f.motivo_rechazo,
    creadoEn: f.creado_en,
    resueltoEn: f.resuelto_en,
  }));
}

export type ResultadoPedir =
  { ok: true } | { ok: false; motivo: "no-disponible" | "falla"; mensaje?: string };

/** Guarda la solicitud a nombre del trabajador de la sesión; queda pendiente. */
async function pedir(tipo: TipoCambio, campos: Record<string, unknown>): Promise<ResultadoPedir> {
  const { trabajadorId } = await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase
    .from("solicitudes_cambio")
    .insert({ tipo, trabajador_id: trabajadorId, ...campos });
  if (!error) return { ok: true };
  // PR001: mensaje para el usuario (ya hay una pendiente, el préstamo cambió…).
  if (error.code === "PR001") return { ok: false, motivo: "falla", mensaje: error.message };
  // 42501: no es suyo, no existe o el trabajador ya no está activo.
  if (error.code === "42501") return { ok: false, motivo: "no-disponible" };
  console.error("Solicitud de cambio: falla al guardar", tipo, error.code);
  return { ok: false, motivo: "falla" };
}

export function pedirRenovacion(r: RenovacionNueva, nota: string | null): Promise<ResultadoPedir> {
  const { datos, desembolso } = r.prestamo;
  return pedir("renovacion", {
    prestamo_id: r.prestamoId,
    entregado: r.entregado,
    meses: datos.meses,
    frecuencia: datos.frecuencia,
    tasa: datos.tasa,
    fecha: desembolso,
    nota,
  });
}

export function pedirCorreccion(
  clienteId: string,
  { cedula, nombre, telefono, direccion, barrio }: DatosCliente,
  nota: string | null,
): Promise<ResultadoPedir> {
  return pedir("datos_cliente", {
    cliente_id: clienteId,
    cedula,
    nombre,
    telefono,
    direccion,
    barrio,
    nota,
  });
}

export function pedirAnulacion(abonoId: string, motivo: string): Promise<ResultadoPedir> {
  return pedir("anular_abono", { abono_id: abonoId, motivo });
}

/** Cancela algo suyo que sigue pendiente (queda rechazado, con su rastro). */
export async function cancelarSolicitud(
  origen: OrigenSolicitud,
  id: string,
): Promise<{ ok: true } | { ok: false; mensaje?: string }> {
  await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.rpc("cancelar_solicitud_trabajador", {
    p_origen: origen,
    p_id: id,
  });
  if (!error) return { ok: true };
  if (error.code === "PR001") return { ok: false, mensaje: error.message };
  console.error("Cancelar solicitud: falla al guardar", origen, error.code);
  return { ok: false };
}

// Lado del administrador ------------------------------------------------------------------------

interface CambioPendienteBase {
  id: string;
  trabajador: string;
  cliente: { nombre: string; cedula: string };
  nota: string | null;
  /** Día (AAAA-MM-DD, Colombia) en que lo pidió. */
  pedido: string;
  /** Por qué no se puede aprobar, o null. */
  aviso: AvisoCambio | null;
}

export interface RenovacionPendiente extends CambioPendienteBase {
  tipo: "renovacion";
  /** El préstamo como está hoy; null si ya no se puede renovar. */
  prestamo: PrestamoParaRenovar | null;
  /** Lo que pide, listo para el formulario; la tasa del dueño es la que tenía el préstamo. */
  valores: FormularioRenovacion | null;
  resumen: RenovacionPedida;
}

export interface CorreccionPendiente extends CambioPendienteBase {
  tipo: "datos_cliente";
  cambios: CambioDeDato[];
  /** El PIN nuevo del cliente si cambia su cédula; null si no cambia. */
  pinNuevo: string | null;
}

export interface AnulacionPendiente extends CambioPendienteBase {
  tipo: "anular_abono";
  valor: number;
  fecha: string;
  motivo: string;
  /** Saldo del préstamo hoy (ciclo vigente); al anular sube en `valor`. */
  saldo: number;
}

export type CambioPendiente = RenovacionPendiente | CorreccionPendiente | AnulacionPendiente;

interface FilaPendiente extends FilaCambio {
  trabajador_id: string;
  trabajador: { nombre: string } | null;
  cliente_id: string;
  cliente: (DatosCliente & { trabajador_id: string | null }) | null;
  prestamo_id: string | null;
  ciclo: number | null;
  abono_id: string | null;
  prestamo:
    | (Omit<FilaRenovar, "abonos" | "eventos"> & {
        abonos: { id: string; ciclo: number; valor: Monto; fecha: string }[];
        cobros_trabajador: { estado: string }[];
      })
    | null;
}

/**
 * Los cambios pendientes de todos los trabajadores, del más antiguo al más nuevo, con el estado de hoy
 * del préstamo o del cliente y por qué no se pueden aprobar. Por páginas (PostgREST corta en 1000).
 */
export async function listarCambiosPendientes(): Promise<{
  hoy: string;
  cambios: CambioPendiente[];
}> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const filas = await leerTodas<FilaPendiente>(
    (desde, hasta) =>
      supabase
        .from("solicitudes_cambio")
        .select(
          `${COLUMNAS_CAMBIO}, trabajador_id, trabajador:trabajadores(nombre), cliente_id, cliente:clientes(cedula, nombre, telefono, direccion, barrio, trabajador_id), prestamo_id, ciclo, abono_id, prestamo:prestamos(id, ciclo, estado, meses, frecuencia, tasa, tasa_dueno, interes, interes_dueno, interes_trabajador_arrastrado, desembolso, cliente:clientes(nombre, cedula, barrio), trabajador:trabajadores(id, nombre, activo), cuotas(ciclo, numero, vence, valor), abonos(id, ciclo, valor, fecha), cobros_trabajador(estado))`,
          { count: "exact" },
        )
        .eq("estado", "pendiente")
        .order("creado_en")
        .order("id")
        .range(desde, hasta)
        .returns<FilaPendiente[]>(),
    "los cambios pendientes",
  );
  const conCedula = await clientesConCedula(
    filas.flatMap((f) => (f.tipo === "datos_cliente" && f.cedula ? [f.cedula] : [])),
  );
  await connection();
  const cambios = filas.map((f): CambioPendiente => {
    const base = {
      id: f.id,
      trabajador: f.trabajador?.nombre ?? "Trabajador",
      cliente: { nombre: f.cliente?.nombre ?? "Cliente", cedula: f.cliente?.cedula ?? "" },
      nota: f.nota,
      pedido: fechaEnColombia(new Date(f.creado_en)),
    };
    if (f.tipo === "datos_cliente") {
      const pedidos = datosPedidos(f);
      const antes = f.datos_antes ?? pedidos;
      const ahora = f.cliente ?? antes;
      const otro = conCedula.get(pedidos.cedula);
      return {
        ...base,
        tipo: "datos_cliente",
        cambios: cambiosDeDatos(antes, pedidos),
        pinNuevo: pinNuevoAlEditar(antes.cedula, pedidos.cedula),
        aviso: avisoDatos({
          esSuyo: f.cliente?.trabajador_id === f.trabajador_id,
          antes,
          ahora,
          cedulaRepetida: otro !== undefined && otro !== f.cliente_id,
        }),
      };
    }
    const p = f.prestamo;
    const prestamo = p && aPrestamoParaRenovar({ ...p, eventos: [] });
    const cicloPedido = Number(f.ciclo);
    if (f.tipo === "anular_abono") {
      return {
        ...base,
        tipo: "anular_abono",
        valor: Number(f.abono_valor),
        fecha: f.abono_fecha ?? "",
        motivo: f.motivo ?? "",
        saldo: prestamo?.saldo ?? 0,
        aviso:
          p && prestamo
            ? avisoAnulacion(cicloPedido, {
                existe: p.abonos.some((a) => a.id === f.abono_id),
                estadoPrestamo: p.estado,
                ciclo: prestamo.ciclo,
              })
            : AVISO_SIN_PRESTAMO,
      };
    }
    const resumen = renovacionPedida(f);
    return {
      ...base,
      tipo: "renovacion",
      resumen,
      prestamo,
      valores: prestamo && {
        ...formularioInicial(prestamo, resumen.fecha),
        entregado: resumen.entregado.toLocaleString("es-CO"),
        meses: String(resumen.meses),
        frecuencia: resumen.frecuencia,
        tasa: String(resumen.tasa / 100),
      },
      aviso:
        p && prestamo
          ? avisoRenovacion(cicloPedido, {
              estado: p.estado,
              ciclo: prestamo.ciclo,
              saldo: prestamo.saldo,
              trabajadorActivo: prestamo.trabajador?.activo === true,
              pagosPorAprobar: p.cobros_trabajador.filter((c) => c.estado === "pendiente").length,
              anulacionesPorResponder: filas.filter(
                (o) => o.tipo === "anular_abono" && o.prestamo_id === f.prestamo_id,
              ).length,
            })
          : AVISO_SIN_PRESTAMO,
    };
  });
  return { hoy: fechaEnColombia(new Date()), cambios };
}

/** Qué cliente tiene hoy cada una de esas cédulas. */
async function clientesConCedula(cedulas: string[]): Promise<Map<string, string>> {
  if (cedulas.length === 0) return new Map();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select("id, cedula")
    .in("cedula", cedulas)
    .returns<{ id: string; cedula: string }[]>();
  if (error) throw new Error("No se pudieron revisar las cédulas pedidas", { cause: error });
  return new Map(data.map((c) => [c.cedula, c.id]));
}

/** Cuántos cambios esperan respuesta (para el aviso y el contador del menú). Una vez por petición. */
export const contarCambiosPendientes = cache(async (): Promise<number> => {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { count, error } = await supabase
    .from("solicitudes_cambio")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente");
  if (error || count === null) {
    throw new Error("No se pudieron contar los cambios pendientes", { cause: error });
  }
  return count;
});

export type ResultadoResolverCambio =
  { ok: true } | { ok: false; motivo: "ya-resuelta" | "falla"; mensaje?: string };

async function resolver(
  funcion: string,
  argumentos: Record<string, unknown>,
): Promise<ResultadoResolverCambio> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.rpc(funcion, argumentos);
  if (!error) return { ok: true };
  // 55000 = ya resuelta; P0002 = no existe: para la pantalla es lo mismo.
  if (error.code === "55000" || error.code === "P0002") return { ok: false, motivo: "ya-resuelta" };
  // PR001: el préstamo, el cliente o el pago cambió; el mensaje es para el usuario.
  if (error.code === "PR001") return { ok: false, motivo: "falla", mensaje: error.message };
  console.error(`${funcion}: falla al guardar`, error.code);
  return { ok: false, motivo: "falla" };
}

/** Aprueba la renovación pedida con los datos que confirmó el dueño (su tasa incluida). */
export function aprobarRenovacionPedida(
  id: string,
  r: RenovacionNueva,
): Promise<ResultadoResolverCambio> {
  const { datos, calculo, tasaDueno, desembolso } = r.prestamo;
  return resolver("aprobar_renovacion_pedida", {
    p_solicitud_id: id,
    p_entregado: r.entregado,
    p_meses: datos.meses,
    p_frecuencia: datos.frecuencia,
    p_tasa: datos.tasa,
    p_tasa_dueno: tasaDueno,
    p_fecha: desembolso,
    p_saldo_visto: r.saldo,
    p_total_visto: calculo.total,
  });
}

export function aprobarCorreccion(id: string): Promise<ResultadoResolverCambio> {
  return resolver("aprobar_datos_cliente", { p_solicitud_id: id });
}

export function aprobarAnulacion(id: string): Promise<ResultadoResolverCambio> {
  return resolver("aprobar_anulacion_pedida", { p_solicitud_id: id });
}

export function rechazarCambio(id: string, motivo: string): Promise<ResultadoResolverCambio> {
  return resolver("rechazar_solicitud_cambio", { p_solicitud_id: id, p_motivo: motivo });
}
