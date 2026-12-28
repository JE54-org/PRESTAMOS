// Capa de acceso de las renovaciones (R-06, T-04, T-31). Exige un administrador cerca del dato y usa su
// propia sesión de Supabase: las funciones de la base lo vuelven a exigir.
import "server-only";
import { connection } from "next/server";
import { estadoPrestamo } from "@/lib/cartera";
import { fechaEnColombia, type Frecuencia } from "@/lib/prestamo";
import { interesTrabajadorPendiente } from "@/lib/reparto";
import {
  esIdPrestamo,
  limiteDeFecha,
  type PrestamoParaRenovar,
  type RenovacionNueva,
} from "@/lib/renovacion";
import { falloDeEscritura } from "./errores";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

// Los montos son bigint en la base: PostgREST puede darlos como texto, y aquí se pasan a número.
type Monto = number | string;

interface FilaPrestamo {
  id: string;
  ciclo: number;
  estado: string;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  tasa_dueno: number | null;
  interes: Monto;
  interes_dueno: Monto;
  interes_trabajador_arrastrado: Monto;
  desembolso: string;
  cliente: { nombre: string; cedula: string; barrio: string } | null;
  trabajador: { id: string; nombre: string; activo: boolean } | null;
  cuotas: { ciclo: number; numero: number; vence: string; valor: Monto }[];
  abonos: { ciclo: number; valor: Monto; fecha: string }[];
  eventos: { id: number; tipo: string; datos: Record<string, unknown> }[];
}

/** Convierte la fila de la base al préstamo para renovar (solo el ciclo vigente). */
export function aPrestamoParaRenovar(f: FilaPrestamo): PrestamoParaRenovar {
  if (!f.cliente) throw new Error(`El préstamo ${f.id} no tiene cliente`);
  const ciclo = Number(f.ciclo);
  const cuotas = f.cuotas
    .filter((c) => Number(c.ciclo) === ciclo)
    .map((c) => ({ numero: Number(c.numero), vence: c.vence, valor: Number(c.valor) }));
  const abonos = f.abonos
    .filter((a) => Number(a.ciclo) === ciclo)
    .map((a) => ({ valor: Number(a.valor), fecha: a.fecha }));
  const { saldo, total, pagado } = estadoPrestamo(cuotas, abonos, "9999-12-31");
  // Lo del trabajador que el cliente no ha pagado: pasa al ciclo nuevo (T-24; la base lo recalcula).
  const pendienteTrabajador =
    f.trabajador === null
      ? 0
      : interesTrabajadorPendiente(
          pagado,
          total,
          Number(f.interes) - Number(f.interes_dueno) + Number(f.interes_trabajador_arrastrado),
        );

  // La renovación vigente es el último evento 'renovacion' de este ciclo (como en la base). Se
  // deshace o se corrige solo si guardó el ciclo anterior y todavía no tiene abonos.
  const renovacion = f.eventos
    .filter((e) => e.tipo === "renovacion" && Number(e.datos.ciclo) === ciclo)
    .sort((a, b) => b.id - a.id)[0];
  const anterior = renovacion?.datos.anterior as { desembolso: string } | undefined;
  const deshacer =
    renovacion && anterior && abonos.length === 0
      ? {
          eventoId: Number(renovacion.id),
          fecha: String(renovacion.datos.desembolso),
          entregado: Number(renovacion.datos.entregado),
          saldoAnterior: Number(renovacion.datos.saldo_anterior),
          // Al corregirla manda el ciclo anterior, como en la base (corregir_renovacion).
          limite: limiteDeFecha(
            anterior.desembolso,
            f.abonos.filter((a) => Number(a.ciclo) === ciclo - 1).map((a) => a.fecha),
          ),
          interesTrabajadorArrastrado: Number(f.interes_trabajador_arrastrado),
        }
      : null;

  return {
    id: f.id,
    ciclo,
    cliente: f.cliente,
    trabajador: f.trabajador,
    saldo,
    interesTrabajadorPendiente: pendienteTrabajador,
    meses: Number(f.meses),
    frecuencia: f.frecuencia,
    tasa: Number(f.tasa),
    tasaDueno: f.tasa_dueno === null ? null : Number(f.tasa_dueno),
    desembolso: f.desembolso,
    limite: limiteDeFecha(
      f.desembolso,
      abonos.map((a) => a.fecha),
    ),
    deshacer,
  };
}

export interface LecturaParaRenovar {
  hoy: string;
  /** Null si no existe o no está activo. */
  prestamo: PrestamoParaRenovar | null;
  /** Pagos del ciclo vigente que registró el trabajador y siguen por aprobar: al renovar se pierden. */
  pagosPorAprobar: number;
}

/** El préstamo activo con ese id y la fecha de hoy en Colombia. */
export async function leerPrestamoParaRenovar(id: string): Promise<LecturaParaRenovar> {
  await requerirAdministrador();
  if (!esIdPrestamo(id)) {
    await connection();
    return { hoy: fechaEnColombia(new Date()), prestamo: null, pagosPorAprobar: 0 };
  }
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("prestamos")
    .select(
      "id, ciclo, estado, meses, frecuencia, tasa, tasa_dueno, interes, interes_dueno, interes_trabajador_arrastrado, desembolso, cliente:clientes(nombre, cedula, barrio), trabajador:trabajadores(id, nombre, activo), cuotas(ciclo, numero, vence, valor), abonos(ciclo, valor, fecha), eventos(id, tipo, datos), cobros_trabajador(ciclo, estado)",
    )
    .eq("id", id)
    .eq("estado", "activo")
    .maybeSingle<FilaPrestamo & { cobros_trabajador: { ciclo: number; estado: string }[] }>();
  if (error) throw new Error(`No se pudo leer el préstamo para renovar: ${error.code}`);
  await connection();
  const hoy = fechaEnColombia(new Date());
  if (!data) return { hoy, prestamo: null, pagosPorAprobar: 0 };
  return {
    hoy,
    prestamo: aPrestamoParaRenovar(data),
    pagosPorAprobar: data.cobros_trabajador.filter(
      (c) => c.estado === "pendiente" && Number(c.ciclo) === Number(data.ciclo),
    ).length,
  };
}

export type ResultadoEscritura = { ok: true; ciclo: number } | { ok: false; mensaje?: string };

/** Los argumentos que comparten renovar_prestamo y corregir_renovacion. */
function argumentos(r: RenovacionNueva) {
  const { datos, calculo, tasaDueno, desembolso } = r.prestamo;
  return {
    p_prestamo_id: r.prestamoId,
    p_entregado: r.entregado,
    p_meses: datos.meses,
    p_frecuencia: datos.frecuencia,
    p_tasa: datos.tasa,
    p_tasa_dueno: tasaDueno,
    p_saldo_visto: r.saldo,
    p_total_visto: calculo.total,
    p_fecha: desembolso,
  };
}

/** Guarda la renovación ya validada. La base bloquea el préstamo, recalcula y compara. */
export async function renovarPrestamo(r: RenovacionNueva): Promise<ResultadoEscritura> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase.rpc("renovar_prestamo", argumentos(r));
  if (error) return falloDeEscritura("Renovaciones", "renovar el préstamo", error);
  return { ok: true, ciclo: Number((data as { ciclo: number }).ciclo) };
}

/**
 * Corrige la renovación del ciclo vigente (sin abonos) con los datos ya validados. La base la deshace
 * y la vuelve a hacer en una transacción: si algo falla, queda la que había.
 */
export async function corregirRenovacion(
  r: RenovacionNueva,
  eventoVisto: number,
): Promise<ResultadoEscritura> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase.rpc("corregir_renovacion", {
    ...argumentos(r),
    p_evento_visto: eventoVisto,
  });
  if (error) return falloDeEscritura("Renovaciones", "corregir la renovación", error);
  return { ok: true, ciclo: Number((data as { ciclo: number }).ciclo) };
}

/** Deshace la renovación del ciclo vigente (queda copia y motivo en el historial). */
export async function anularRenovacion(
  prestamoId: string,
  motivo: string,
): Promise<ResultadoEscritura> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase.rpc("anular_renovacion", {
    p_prestamo_id: prestamoId,
    p_motivo: motivo,
  });
  if (error) return falloDeEscritura("Renovaciones", "deshacer la renovación", error);
  return { ok: true, ciclo: Number((data as { ciclo: number }).ciclo) };
}
