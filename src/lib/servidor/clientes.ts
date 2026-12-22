// Capa de acceso a los clientes (R-01). Cada función exige un administrador cerca del dato y usa su
// propia sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import { connection } from "next/server";
import type { DatosCliente, DuenoDeCliente } from "@/lib/cliente";
import {
  esIdCliente,
  ordenarPrestamos,
  prestamoDeFicha,
  type EstadoGuardado,
  type PrestamoDeFicha,
} from "@/lib/ficha-cliente";
import type { PrestamoNuevo } from "@/lib/nuevo-prestamo";
import { fechaEnColombia, type Frecuencia } from "@/lib/prestamo";
import { falloDeEscritura } from "./errores";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

export interface ClienteListado extends DuenoDeCliente {
  id: string;
  cedula: string;
  nombre: string;
  telefono: string;
  barrio: string;
}

interface FilaCliente {
  id: string;
  cedula: string;
  nombre: string;
  telefono: string;
  barrio: string;
  trabajador_id: string | null;
  trabajador: { nombre: string } | null;
}

/**
 * Todos los clientes, por nombre, con su dueño (T-18): `trabajadorId` vacío = del dueño. La cartera
 * es pequeña: la búsqueda y las pestañas se hacen en la pantalla.
 */
export async function listarClientes(): Promise<ClienteListado[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select(
      "id, cedula, nombre, telefono, barrio, trabajador_id, " +
        "trabajador:trabajadores!clientes_trabajador_id_fkey(nombre)",
    )
    .order("nombre")
    .returns<FilaCliente[]>();
  if (error) throw new Error("No se pudo leer la lista de clientes", { cause: error });
  return data.map(({ trabajador_id, trabajador, ...c }) => ({
    ...c,
    trabajadorId: trabajador_id,
    trabajador: trabajador?.nombre ?? null,
  }));
}

export type ResultadoCrearCliente =
  | { ok: true; id: string }
  | { ok: false; motivo: "cedula-repetida" | "trabajador-no-disponible" | "falla" };

/** Traduce el error de la base al motivo que entiende la pantalla. */
function fallaAlGuardar(codigo: string | undefined, que: string): ResultadoCrearCliente {
  // 23505 = unique_violation (PostgreSQL, apéndice A): la única restricción única es la cédula.
  if (codigo === "23505") return { ok: false, motivo: "cedula-repetida" };
  // 23503 = foreign_key_violation: el trabajador no existe o ya no está activo (crear_prestamo y el
  // trigger clientes_trabajador_activo).
  if (codigo === "23503") return { ok: false, motivo: "trabajador-no-disponible" };
  console.error(`${que}: falla al guardar`, codigo);
  return { ok: false, motivo: "falla" };
}

/**
 * Guarda un cliente ya validado, del dueño (`trabajadorId` vacío) o de un trabajador activo (T-18).
 * La base calcula el PIN (últimos 4 dígitos) con un trigger.
 */
export async function crearCliente(
  datos: DatosCliente,
  trabajadorId: string | null = null,
): Promise<ResultadoCrearCliente> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .insert({ ...datos, trabajador_id: trabajadorId })
    .select("id")
    .single();
  if (error) return fallaAlGuardar(error.code, "Alta de cliente");
  return { ok: true, id: data.id };
}

/**
 * Guarda un cliente y su primer préstamo (con cuotas y evento de creación) en una sola transacción,
 * con la función `crear_cliente_con_prestamo` de la base. Si algo falla no queda nada a medias.
 */
export async function crearClienteConPrestamo(
  cliente: DatosCliente,
  prestamo: PrestamoNuevo,
): Promise<ResultadoCrearCliente> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { datos, calculo, desembolso, cuotas, trabajadorId, tasaDueno } = prestamo;
  const { data, error } = await supabase
    .rpc("crear_cliente_con_prestamo", {
      p_cedula: cliente.cedula,
      p_nombre: cliente.nombre,
      p_telefono: cliente.telefono,
      p_direccion: cliente.direccion,
      p_barrio: cliente.barrio,
      p_capital: calculo.capital,
      p_meses: datos.meses,
      p_frecuencia: datos.frecuencia,
      p_tasa: datos.tasa,
      p_interes: calculo.interes,
      p_total: calculo.total,
      p_numero_cuotas: calculo.numeroCuotas,
      p_valor_cuota: calculo.valorCuota,
      p_ultima_cuota: calculo.ultimaCuota,
      p_desembolso: desembolso,
      p_cuotas: cuotas,
      p_trabajador_id: trabajadorId,
      p_tasa_dueno: tasaDueno,
    })
    .single<{ cliente_id: string; prestamo_id: string }>();
  if (error) return fallaAlGuardar(error.code, "Alta de cliente con préstamo");
  return { ok: true, id: data.cliente_id };
}

// Editar los datos del cliente (T-27) ---------------------------------------------------------------

/** Los datos que se corrigen desde la ficha; null si el id no sirve o el cliente no existe. */
export async function leerDatosCliente(
  id: string,
): Promise<(DatosCliente & { id: string }) | null> {
  await requerirAdministrador();
  if (!esIdCliente(id)) return null;
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select("id, cedula, nombre, telefono, direccion, barrio")
    .eq("id", id)
    .maybeSingle<DatosCliente & { id: string }>();
  if (error) throw new Error(`No se pudo leer el cliente: ${error.code}`);
  return data;
}

export type ResultadoEditarCliente =
  { ok: true } | { ok: false; motivo: "cedula-repetida" | "no-existe" | "falla" };

/**
 * Corrige nombre, cédula, teléfono, dirección y barrio de un cliente ya validados. Solo esos campos:
 * el dueño se cambia con `cambiarDuenoCliente` (T-25). Es un update de una fila (atómico) y RLS
 * exige administrador. Si la cédula cambia, el trigger `clientes_pin_al_cambiar_cedula` pone el PIN
 * en sus últimos 4 dígitos.
 */
export async function editarCliente(
  id: string,
  datos: DatosCliente,
): Promise<ResultadoEditarCliente> {
  await requerirAdministrador();
  const { cedula, nombre, telefono, direccion, barrio } = datos;
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .update({ cedula, nombre, telefono, direccion, barrio })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  // 23505 = unique_violation (PostgreSQL, apéndice A): la única restricción única es la cédula.
  if (error?.code === "23505") return { ok: false, motivo: "cedula-repetida" };
  if (error) {
    console.error("Editar cliente: falla al guardar", error.code);
    return { ok: false, motivo: "falla" };
  }
  return data ? { ok: true } : { ok: false, motivo: "no-existe" };
}

// Ficha del cliente y préstamo para un cliente que ya existe (T-07d) --------------------------------

// Los montos son bigint en la base: PostgREST puede darlos como texto, y aquí se pasan a número.
type Monto = number | string;

/** De quién es el cliente: el trabajador (con si sigue activo) o null si es del dueño. */
export type TrabajadorDelCliente = { id: string; nombre: string; activo: boolean } | null;

/** Lo que necesita la pantalla de "Nuevo préstamo" de un cliente. */
export interface ClienteParaPrestamo {
  id: string;
  nombre: string;
  cedula: string;
  barrio: string;
  trabajador: TrabajadorDelCliente;
}

export interface FichaCliente extends ClienteParaPrestamo {
  telefono: string;
  direccion: string;
  /** Activos primero (ver `ordenarPrestamos`). */
  prestamos: PrestamoDeFicha[];
}

interface FilaPrestamoFicha {
  id: string;
  ciclo: number;
  estado: EstadoGuardado;
  capital: Monto;
  total: Monto;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  desembolso: string;
  trabajador: { nombre: string; activo: boolean } | null;
  cuotas: { ciclo: number; numero: number; vence: string; valor: Monto }[];
  abonos: { ciclo: number; valor: Monto; fecha: string }[];
}

interface FilaFicha {
  id: string;
  cedula: string;
  nombre: string;
  telefono: string;
  direccion: string;
  barrio: string;
  trabajador: TrabajadorDelCliente;
  prestamos: FilaPrestamoFicha[];
}

// La relación con trabajadores se nombra: desde clientes hay más de un camino (T-18).
const TRABAJADOR_DEL_CLIENTE =
  "trabajador:trabajadores!clientes_trabajador_id_fkey(id, nombre, activo)";

/** Convierte la fila de la base a la ficha: cada préstamo solo con su ciclo vigente. */
export function aFichaCliente(f: FilaFicha, hoy: string): FichaCliente {
  const prestamos = f.prestamos.map((p) => {
    const ciclo = Number(p.ciclo);
    return prestamoDeFicha(
      {
        id: p.id,
        ciclo,
        estado: p.estado,
        capital: Number(p.capital),
        total: Number(p.total),
        meses: Number(p.meses),
        frecuencia: p.frecuencia,
        tasa: Number(p.tasa),
        desembolso: p.desembolso,
        trabajador: p.trabajador,
        cuotas: p.cuotas
          .filter((c) => Number(c.ciclo) === ciclo)
          .map((c) => ({ numero: Number(c.numero), vence: c.vence, valor: Number(c.valor) })),
        abonos: p.abonos
          .filter((a) => Number(a.ciclo) === ciclo)
          .map((a) => ({ valor: Number(a.valor), fecha: a.fecha })),
      },
      hoy,
    );
  });
  return {
    id: f.id,
    cedula: f.cedula,
    nombre: f.nombre,
    telefono: f.telefono,
    direccion: f.direccion,
    barrio: f.barrio,
    trabajador: f.trabajador,
    prestamos: ordenarPrestamos(prestamos),
  };
}

/**
 * La ficha del cliente con todos sus préstamos y la fecha de hoy en Colombia; `ficha` es null si el
 * id no tiene forma de id (sin consultar la base) o si el cliente no existe.
 */
export async function leerFichaCliente(
  id: string,
): Promise<{ hoy: string; ficha: FichaCliente | null }> {
  await requerirAdministrador();
  if (!esIdCliente(id)) {
    await connection();
    return { hoy: fechaEnColombia(new Date()), ficha: null };
  }
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select(
      `id, cedula, nombre, telefono, direccion, barrio, ${TRABAJADOR_DEL_CLIENTE}, ` +
        "prestamos(id, ciclo, estado, capital, total, meses, frecuencia, tasa, desembolso, " +
        "trabajador:trabajadores(nombre, activo), cuotas(ciclo, numero, vence, valor), " +
        "abonos(ciclo, valor, fecha))",
    )
    .eq("id", id)
    .maybeSingle<FilaFicha>();
  if (error) throw new Error(`No se pudo leer la ficha del cliente: ${error.code}`);
  await connection();
  const hoy = fechaEnColombia(new Date());
  return { hoy, ficha: data ? aFichaCliente(data, hoy) : null };
}

/** El cliente y su dueño, para darle un préstamo nuevo; null si el id no sirve o no existe. */
export async function leerClienteParaPrestamo(id: string): Promise<ClienteParaPrestamo | null> {
  await requerirAdministrador();
  if (!esIdCliente(id)) return null;
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select(`id, nombre, cedula, barrio, ${TRABAJADOR_DEL_CLIENTE}`)
    .eq("id", id)
    .maybeSingle<ClienteParaPrestamo>();
  if (error) throw new Error(`No se pudo leer el cliente: ${error.code}`);
  return data;
}

export type ResultadoCrearPrestamo =
  | { ok: true; id: string }
  | { ok: false; motivo: "no-disponible" | "falla" }
  | { ok: false; motivo: "rechazado"; mensaje: string };

/**
 * Guarda un préstamo ya validado para un cliente que ya existe, con sus cuotas y su evento de
 * creación en una transacción (`crear_prestamo_de_cliente`, T-25; RLS exige administrador). La base
 * bloquea el cliente, comprueba que su dueño siga siendo `duenoVisto` (el que vio la pantalla; null
 * = el dueño) y crea el préstamo a nombre de ese dueño. `prestamo.trabajadorId` no se envía.
 */
export async function crearPrestamoDeCliente(
  clienteId: string,
  duenoVisto: string | null,
  prestamo: PrestamoNuevo,
): Promise<ResultadoCrearPrestamo> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { datos, calculo, desembolso, cuotas, tasaDueno } = prestamo;
  const { data, error } = await supabase.rpc("crear_prestamo_de_cliente", {
    p_cliente_id: clienteId,
    p_dueno_visto: duenoVisto,
    p_capital: calculo.capital,
    p_meses: datos.meses,
    p_frecuencia: datos.frecuencia,
    p_tasa: datos.tasa,
    p_interes: calculo.interes,
    p_total: calculo.total,
    p_numero_cuotas: calculo.numeroCuotas,
    p_valor_cuota: calculo.valorCuota,
    p_ultima_cuota: calculo.ultimaCuota,
    p_desembolso: desembolso,
    p_cuotas: cuotas,
    p_tasa_dueno: tasaDueno,
  });
  if (error) {
    // PR001: mensaje para el usuario (el cliente no existe o su dueño cambió).
    if (error.code === "PR001") return { ok: false, motivo: "rechazado", mensaje: error.message };
    // 23503 = foreign_key_violation: el trabajador no está activo.
    if (error.code === "23503") return { ok: false, motivo: "no-disponible" };
    console.error("Préstamo de un cliente: falla al guardar", error.code);
    return { ok: false, motivo: "falla" };
  }
  return { ok: true, id: String(data) };
}

/**
 * Pasa el cliente al dueño (`trabajadorId` null) o a otro trabajador activo (T-25), con
 * `cambiar_dueno_cliente`: exige administrador, compara `duenoVisto` con el dueño actual, no deja
 * cambiarlo con una solicitud pendiente y registra el cambio. Los préstamos viejos no cambian.
 */
export async function cambiarDuenoCliente(
  clienteId: string,
  trabajadorId: string | null,
  duenoVisto: string | null,
): Promise<{ ok: true } | { ok: false; mensaje?: string }> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.rpc("cambiar_dueno_cliente", {
    p_cliente_id: clienteId,
    p_trabajador_id: trabajadorId,
    p_dueno_visto: duenoVisto,
  });
  if (error) return falloDeEscritura("Clientes", "cambiar el dueño", error);
  return { ok: true };
}
