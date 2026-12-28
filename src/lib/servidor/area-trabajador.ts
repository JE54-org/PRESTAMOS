// Capa de acceso del área del trabajador (R-16). Cada función exige un trabajador con sesión cerca
// del dato y usa su propia sesión de Supabase: RLS solo le deja ver sus clientes, sus préstamos y
// sus solicitudes, y pedir créditos a su nombre.
import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import type { Abono } from "@/lib/cartera";
import { carteraTrabajador, type CarteraTrabajador } from "@/lib/cartera-trabajador";
import type { CicloCierre } from "@/lib/cierres";
import type { DatosTrabajador } from "@/lib/cuentas-trabajador";
import { fechaEnColombia, type Cuota, type Frecuencia } from "@/lib/prestamo";
import type { SolicitudNueva } from "@/lib/solicitud";
import { leerTodas } from "./caja";
import { pendientesYResueltas } from "./recientes";
import { requerirTrabajador } from "./sesion";
import { supabaseConSesion } from "./supabase";

type Monto = number | string;

interface FilaPrestamo {
  id: string;
  ciclo: number;
  interes: Monto;
  interes_dueno: Monto;
  interes_trabajador_arrastrado: Monto;
  cliente: {
    id: string;
    trabajador_id: string | null;
    nombre: string;
    telefono: string;
    barrio: string;
  } | null;
  cuotas: { ciclo: number; numero: number; vence: string; valor: Monto }[];
  abonos: { ciclo: number; valor: Monto; fecha: string }[];
}

/**
 * Los préstamos activos del trabajador con su estado a hoy (Colombia). Por páginas (PostgREST corta
 * en 1000 filas) y una vez por petición.
 */
export const leerCarteraDelTrabajador = cache(
  async (): Promise<{ hoy: string; cartera: CarteraTrabajador }> => {
    const { trabajadorId } = await requerirTrabajador();
    const supabase = await supabaseConSesion();
    const filas = await leerTodas<FilaPrestamo>(
      (desde, hasta) =>
        supabase
          .from("prestamos")
          .select(
            "id, ciclo, interes, interes_dueno, interes_trabajador_arrastrado, cliente:clientes(id, trabajador_id, nombre, telefono, barrio), cuotas(ciclo, numero, vence, valor), abonos(ciclo, valor, fecha)",
            { count: "exact" },
          )
          .eq("estado", "activo")
          .order("id")
          .range(desde, hasta)
          .returns<FilaPrestamo[]>(),
      "tus préstamos",
    );
    await connection();
    const hoy = fechaEnColombia(new Date());
    const prestamos = filas.flatMap((f) => {
      // Desde T-25 RLS le deja ver el cliente de cada préstamo suyo aunque el cliente haya pasado a
      // otro dueño. Si aun así no llega, se omite ese préstamo en vez de tumbar toda la pantalla.
      if (!f.cliente) {
        console.error("Cartera del trabajador: préstamo sin cliente visible", f.id);
        return [];
      }
      const ciclo = Number(f.ciclo);
      const cuotas: Cuota[] = f.cuotas
        .filter((c) => Number(c.ciclo) === ciclo)
        .map((c) => ({ numero: Number(c.numero), vence: c.vence, valor: Number(c.valor) }));
      const abonos: Abono[] = f.abonos
        .filter((a) => Number(a.ciclo) === ciclo)
        .map((a) => ({ valor: Number(a.valor), fecha: a.fecha }));
      return [
        {
          id: f.id,
          cliente: {
            nombre: f.cliente.nombre,
            telefono: f.cliente.telefono,
            barrio: f.cliente.barrio,
          },
          clienteId: f.cliente.trabajador_id === trabajadorId ? f.cliente.id : null,
          // Con lo que pasó de su interés sin pagar al renovar (T-24), como en ciclos_caja.
          interesTrabajador:
            Number(f.interes) - Number(f.interes_dueno) + Number(f.interes_trabajador_arrastrado),
          cuotas,
          abonos,
        },
      ];
    });
    return { hoy, cartera: carteraTrabajador(prestamos, hoy) };
  },
);

export interface MiCliente {
  id: string;
  nombre: string;
  cedula: string;
}

/**
 * Los clientes del trabajador, por nombre (para pedir un crédito a uno de ellos). Solo los que hoy
 * son suyos: RLS también le deja ver los de sus préstamos viejos que pasaron a otro dueño (T-25).
 */
export async function listarMisClientes(): Promise<MiCliente[]> {
  const { trabajadorId } = await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("clientes")
    .select("id, nombre, cedula")
    .eq("trabajador_id", trabajadorId)
    .order("nombre")
    .returns<MiCliente[]>();
  if (error) throw new Error("No se pudo leer la lista de tus clientes", { cause: error });
  return data;
}

export type EstadoSolicitud = "pendiente" | "aprobada" | "rechazada";

export interface MiSolicitud {
  id: string;
  estado: EstadoSolicitud;
  /** Nombre del cliente (el que ya existía o el nuevo). */
  cliente: string;
  clienteNuevo: boolean;
  capital: number;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  nota: string | null;
  motivoRechazo: string | null;
  creadoEn: string;
  resueltoEn: string | null;
}

interface FilaSolicitud {
  id: string;
  estado: EstadoSolicitud;
  nombre: string | null;
  cliente: { nombre: string } | null;
  capital: Monto;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  nota: string | null;
  motivo_rechazo: string | null;
  creado_en: string;
  resuelto_en: string | null;
}

/** Cuántas solicitudes ya respondidas ve el trabajador; las pendientes salen todas. */
export const SOLICITUDES_RECIENTES = 30;

/** Las solicitudes del trabajador: todas las pendientes y después las últimas respondidas. */
export async function listarMisSolicitudes(): Promise<MiSolicitud[]> {
  await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const consulta = () =>
    supabase
      .from("solicitudes_credito")
      .select(
        "id, estado, nombre, cliente:clientes(nombre), capital, meses, frecuencia, tasa, nota, motivo_rechazo, creado_en, resuelto_en",
        { count: "exact" },
      );
  const data = await pendientesYResueltas<FilaSolicitud>(
    (desde, hasta) =>
      consulta()
        .eq("estado", "pendiente")
        .order("creado_en", { ascending: false })
        .order("id")
        .range(desde, hasta)
        .returns<FilaSolicitud[]>(),
    () =>
      consulta()
        .neq("estado", "pendiente")
        .order("resuelto_en", { ascending: false })
        .limit(SOLICITUDES_RECIENTES)
        .returns<FilaSolicitud[]>(),
    "tus solicitudes",
  );
  return data.map((f) => ({
    id: f.id,
    estado: f.estado,
    cliente: f.cliente?.nombre ?? f.nombre ?? "Cliente",
    clienteNuevo: f.nombre !== null,
    capital: Number(f.capital),
    meses: Number(f.meses),
    frecuencia: f.frecuencia,
    tasa: f.tasa,
    nota: f.nota,
    motivoRechazo: f.motivo_rechazo,
    creadoEn: f.creado_en,
    resueltoEn: f.resuelto_en,
  }));
}

export type ResultadoSolicitar =
  { ok: true } | { ok: false; motivo: "cliente-no-disponible" | "falla" };

/** Guarda la solicitud a nombre del trabajador de la sesión. */
export async function crearSolicitud(s: SolicitudNueva): Promise<ResultadoSolicitar> {
  const { trabajadorId } = await requerirTrabajador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.from("solicitudes_credito").insert({
    trabajador_id: trabajadorId,
    cliente_id: s.clienteId,
    ...(s.clienteNuevo ?? {}),
    capital: s.datos.capital,
    meses: s.datos.meses,
    frecuencia: s.datos.frecuencia,
    tasa: s.datos.tasa,
    nota: s.nota,
  });
  if (error) {
    // 42501: la política no lo deja (el cliente no es suyo o el trabajador ya no está activo).
    if (error.code === "42501") return { ok: false, motivo: "cliente-no-disponible" };
    console.error("Solicitud de crédito: falla al guardar", error.code);
    return { ok: false, motivo: "falla" };
  }
  return { ok: true };
}

interface FilaCuentas {
  inicio_caja: string | null;
  ciclos: {
    prestamo_id: string;
    estado: CicloCierre["estado"];
    ciclo: Monto;
    total: Monto;
    abonado: Monto;
    entregado: Monto | null;
    en_caja: boolean;
    abonado_en_caja: Monto;
    interes_trabajador: Monto;
    desembolso: string | null;
  }[];
  abonos: { prestamo_id: string; ciclo: Monto; valor: Monto; fecha: string }[];
  pagos: { valor: Monto; fecha: string }[];
}

/**
 * Lo del trabajador para su ganancia y sus cierres (T-22): sus ciclos, los abonos de sus préstamos,
 * los pagos que le hicieron y el día en que abrió la caja. Lo da la función de la base
 * `cuentas_del_trabajador` (solo lo suyo; sin la caja del dueño). Una vez por petición.
 */
export const leerCuentasDelTrabajador = cache(
  async (): Promise<{ hoy: string; datos: DatosTrabajador }> => {
    await requerirTrabajador();
    const supabase = await supabaseConSesion();
    const { data, error } = await supabase.rpc("cuentas_del_trabajador");
    if (error) throw new Error("No se pudieron leer tus cuentas", { cause: error });
    if (!data) throw new Error("La base no reconoce al trabajador de la sesión");
    const f = data as FilaCuentas;
    await connection();
    return {
      hoy: fechaEnColombia(new Date()),
      datos: {
        inicioCaja: f.inicio_caja ?? null,
        ciclos: f.ciclos.map((c) => ({
          prestamoId: c.prestamo_id,
          estado: c.estado,
          ciclo: Number(c.ciclo),
          total: Number(c.total),
          abonado: Number(c.abonado),
          entregado: c.entregado === null ? null : Number(c.entregado),
          enCaja: c.en_caja === true,
          abonadoEnCaja: Number(c.abonado_en_caja),
          interesTrabajador: Number(c.interes_trabajador),
          desembolso: c.desembolso ?? null,
        })),
        abonos: f.abonos.map((a) => ({
          prestamoId: a.prestamo_id,
          ciclo: Number(a.ciclo),
          valor: Number(a.valor),
          fecha: a.fecha,
        })),
        pagos: f.pagos.map((g) => ({ valor: Number(g.valor), fecha: g.fecha })),
      },
    };
  },
);
