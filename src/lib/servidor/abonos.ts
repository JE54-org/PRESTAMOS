// Capa de acceso de los abonos (R-04, T-07c). Exige un administrador cerca del dato y usa su
// propia sesión de Supabase: las funciones de la base lo vuelven a exigir.
import "server-only";
import { connection } from "next/server";
import {
  prestamoParaAbonar,
  type AbonoNuevo,
  type PrestamoConCliente,
  type PrestamoParaAbonar,
} from "@/lib/abono";
import { fechaEnColombia } from "@/lib/prestamo";
import { leerTodas } from "./caja";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

// Los montos son bigint en la base: PostgREST puede darlos como texto, y aquí se pasan a número.
type Monto = number | string;

interface FilaPrestamo {
  id: string;
  ciclo: number;
  desembolso: string;
  cliente: { nombre: string; cedula: string; telefono: string; barrio: string } | null;
  trabajador: { nombre: string } | null;
  cuotas: { ciclo: number; numero: number; vence: string; valor: Monto }[];
  abonos: { id: string; ciclo: number; valor: Monto; fecha: string }[];
}

/** Convierte una fila de la base (todos sus ciclos) al préstamo con su cliente (solo el vigente). */
export function aPrestamoConCliente(f: FilaPrestamo): PrestamoConCliente {
  if (!f.cliente) throw new Error(`El préstamo ${f.id} no tiene cliente`);
  const ciclo = Number(f.ciclo);
  return {
    id: f.id,
    desembolso: f.desembolso,
    cliente: f.cliente,
    trabajador: f.trabajador?.nombre ?? null,
    cuotas: f.cuotas
      .filter((c) => Number(c.ciclo) === ciclo)
      .map((c) => ({ numero: Number(c.numero), vence: c.vence, valor: Number(c.valor) })),
    abonos: f.abonos
      .filter((a) => Number(a.ciclo) === ciclo)
      .map((a) => ({ id: a.id, valor: Number(a.valor), fecha: a.fecha })),
  };
}

/** Los préstamos activos, con su saldo a hoy en Colombia, para la pantalla de abonar. */
export async function listarPrestamosParaAbonar(): Promise<{
  hoy: string;
  prestamos: PrestamoParaAbonar[];
}> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const filas = await leerTodas<FilaPrestamo>(
    (desde, hasta) =>
      supabase
        .from("prestamos")
        .select(
          "id, ciclo, desembolso, cliente:clientes(nombre, cedula, telefono, barrio), trabajador:trabajadores(nombre), cuotas(ciclo, numero, vence, valor), abonos(id, ciclo, valor, fecha)",
          { count: "exact" },
        )
        .eq("estado", "activo")
        .order("id")
        .range(desde, hasta)
        .returns<FilaPrestamo[]>(),
    "los préstamos activos",
  );
  await connection();
  const hoy = fechaEnColombia(new Date());
  return { hoy, prestamos: filas.map((f) => prestamoParaAbonar(aPrestamoConCliente(f), hoy)) };
}

export type ResultadoEscritura = { ok: true; saldo: number } | { ok: false; mensaje?: string };

/** Errores de la base pensados para el usuario (código PR001); los demás se registran y no se muestran. */
function fallo(
  contexto: string,
  error: { code?: string; message: string },
): { ok: false; mensaje?: string } {
  if (error.code === "PR001") return { ok: false, mensaje: error.message };
  console.error(`Abonos: falla al ${contexto}`, error.code);
  return { ok: false };
}

/** Guarda un abono ya validado. La base bloquea el préstamo y revisa el saldo otra vez. */
export async function registrarAbono(abono: AbonoNuevo): Promise<ResultadoEscritura> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase.rpc("registrar_abono", {
    p_prestamo_id: abono.prestamoId,
    p_valor: abono.valor,
    p_fecha: abono.fecha,
  });
  if (error) return fallo("guardar el abono", error);
  return { ok: true, saldo: Number((data as { saldo: Monto }).saldo) };
}

/** Anula un abono con su motivo (queda copia en el historial del préstamo). */
export async function anularAbono(abonoId: string, motivo: string): Promise<ResultadoEscritura> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase.rpc("anular_abono", {
    p_abono_id: abonoId,
    p_motivo: motivo,
  });
  if (error) return fallo("anular el abono", error);
  return { ok: true, saldo: Number((data as { saldo: Monto }).saldo) };
}
