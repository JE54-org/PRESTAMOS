// Capa de acceso del panel principal (R-09, T-15). Exige un administrador cerca del dato y usa su
// propia sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import type { Abono } from "@/lib/cartera";
import { resumenPanel, type PrestamoPanel, type ResumenPanel } from "@/lib/panel";
import { fechaEnColombia, type Cuota } from "@/lib/prestamo";
import { leerTodas } from "./caja";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

// Los montos son bigint en la base: PostgREST puede darlos como texto, y aquí se pasan a número.
type Monto = number | string;

interface FilaPrestamo {
  id: string;
  ciclo: number;
  cliente: { id: string; nombre: string; telefono: string; barrio: string } | null;
  cuotas: { ciclo: number; numero: number; vence: string; valor: Monto }[];
  abonos: { ciclo: number; valor: Monto; fecha: string }[];
}

/** Convierte una fila de la base, con todos sus ciclos, al préstamo del panel (solo el vigente). */
export function aPrestamoPanel(f: FilaPrestamo): PrestamoPanel {
  if (!f.cliente) throw new Error(`El préstamo ${f.id} no tiene cliente`);
  const ciclo = Number(f.ciclo);
  const cuotas: Cuota[] = f.cuotas
    .filter((c) => Number(c.ciclo) === ciclo)
    .map((c) => ({ numero: Number(c.numero), vence: c.vence, valor: Number(c.valor) }));
  const abonos: Abono[] = f.abonos
    .filter((a) => Number(a.ciclo) === ciclo)
    .map((a) => ({ valor: Number(a.valor), fecha: a.fecha }));
  const { nombre, telefono, barrio } = f.cliente;
  return {
    id: f.id,
    clienteId: f.cliente.id,
    cliente: { nombre, telefono, barrio },
    cuotas,
    abonos,
  };
}

/**
 * Los préstamos activos con su cliente, cuotas y abonos (solo el ciclo vigente) y la fecha de hoy
 * en Colombia. Se lee por páginas (PostgREST corta en 1000 filas) y una sola vez por petición
 * (`cache`): el panel, el contador del menú y la lista de clientes (T-20) lo comparten.
 */
export const leerPrestamosActivos = cache(
  async (): Promise<{ hoy: string; prestamos: PrestamoPanel[] }> => {
    await requerirAdministrador();
    const supabase = await supabaseConSesion();
    const filas = await leerTodas<FilaPrestamo>(
      (desde, hasta) =>
        supabase
          .from("prestamos")
          .select(
            "id, ciclo, cliente:clientes(id, nombre, telefono, barrio), cuotas(ciclo, numero, vence, valor), abonos(ciclo, valor, fecha)",
            { count: "exact" },
          )
          .eq("estado", "activo")
          .order("id")
          .range(desde, hasta)
          .returns<FilaPrestamo[]>(),
      "los préstamos activos",
    );
    // La fecha de hoy depende de la petición, no del prerender
    // (node_modules/next/dist/docs/app/api-reference/functions/connection.md).
    await connection();
    const hoy = fechaEnColombia(new Date());
    return { hoy, prestamos: filas.map(aPrestamoPanel) };
  },
);

/** El resumen del panel a la fecha de hoy en Colombia, con los préstamos activos. */
export const leerResumenPanel = cache(async (): Promise<{ hoy: string; resumen: ResumenPanel }> => {
  const { hoy, prestamos } = await leerPrestamosActivos();
  return { hoy, resumen: resumenPanel(prestamos, hoy) };
});
