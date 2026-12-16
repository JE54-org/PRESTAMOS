// Chequeo de salud para el despliegue (T-08a, R-13): ¿la app corre y la base responde?
// No usa sesión ni devuelve datos: solo pide a la base, con la clave del servidor, una consulta
// vacía (`head`, sin filas ni conteo) sobre `perfiles`. Si algo falla, registra solo el código del
// error, nunca su mensaje ni las variables de entorno.
import "server-only";
import { supabaseServidor } from "./supabase";

/** Tiempo máximo que se espera a la base antes de darla por caída. */
export const ESPERA_BASE_MS = 5000;

export async function baseResponde(): Promise<boolean> {
  try {
    const { error } = await supabaseServidor()
      .from("perfiles")
      .select("id", { head: true })
      .limit(1)
      .abortSignal(AbortSignal.timeout(ESPERA_BASE_MS));
    if (error) {
      console.error("Salud: la base no respondió bien", error.code || "sin código");
      return false;
    }
    return true;
  } catch (error) {
    // Falta una variable de entorno, no hay red o se acabó la espera.
    console.error("Salud: no se pudo consultar la base", (error as Error)?.name ?? "error");
    return false;
  }
}
