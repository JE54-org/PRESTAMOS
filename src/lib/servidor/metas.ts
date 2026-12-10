// Capa de acceso a las metas de capital (R-17). Cada función exige un administrador cerca del dato y
// usa su propia sesión de Supabase, así que RLS también lo exige en la base.
import "server-only";
import type { DatosMeta, Meta } from "@/lib/meta";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion } from "./supabase";

interface FilaMeta {
  id: string;
  nombre: string;
  monto: number;
  fecha_limite: string;
}

const aMeta = (f: FilaMeta): Meta => ({
  id: f.id,
  nombre: f.nombre,
  monto: Number(f.monto),
  fechaLimite: f.fecha_limite,
});

const aFila = (d: DatosMeta) => ({ nombre: d.nombre, monto: d.monto, fecha_limite: d.fechaLimite });

/** Todas las metas, de la que vence primero a la última (son pocas: no hace falta paginar). */
export async function listarMetas(): Promise<Meta[]> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("metas")
    .select("id, nombre, monto, fecha_limite")
    .order("fecha_limite")
    .order("creada_en")
    .returns<FilaMeta[]>();
  if (error) throw new Error("No se pudieron leer las metas", { cause: error });
  return data.map(aMeta);
}

export type ResultadoGuardarMeta =
  { ok: true } | { ok: false; motivo: "fecha-pasada" | "no-existe" | "falla" };

/** 23514 = check_violation: con datos ya validados, solo la fecha (revisada con la hora de la base). */
function motivoDe(codigo: string | undefined): "fecha-pasada" | "falla" {
  return codigo === "23514" ? "fecha-pasada" : "falla";
}

/** Guarda una meta nueva ya validada. La base pone el autor y vuelve a revisar los límites. */
export async function crearMeta(datos: DatosMeta): Promise<ResultadoGuardarMeta> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { error } = await supabase.from("metas").insert(aFila(datos));
  if (error) {
    console.error("Metas: falla al crear", error.code);
    return { ok: false, motivo: motivoDe(error.code) };
  }
  return { ok: true };
}

/** La fecha límite guardada de una meta (para validar una edición); null si no existe. */
export async function fechaDeMeta(id: string): Promise<string | null> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("metas")
    .select("fecha_limite")
    .eq("id", id)
    .maybeSingle<{ fecha_limite: string }>();
  if (error) throw new Error("No se pudo leer la meta", { cause: error });
  return data?.fecha_limite ?? null;
}

/** Cambia el nombre, el monto o la fecha de una meta ya validada. */
export async function editarMeta(id: string, datos: DatosMeta): Promise<ResultadoGuardarMeta> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("metas")
    .update(aFila(datos))
    .eq("id", id)
    .select("id");
  if (error) {
    console.error("Metas: falla al editar", error.code);
    return { ok: false, motivo: motivoDe(error.code) };
  }
  // Sin filas: la meta no existe (o RLS no la deja ver).
  if (data.length === 0) return { ok: false, motivo: "no-existe" };
  return { ok: true };
}
