// Conexiones a Supabase, solo en el servidor. Ninguna clave llega al navegador: el portal no usa
// Supabase desde el cliente (las variables no llevan NEXT_PUBLIC_).
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { duracionCookieAdmin, OPCIONES_COOKIE_ADMIN } from "@/lib/cookies-admin";

type Variable =
  "SUPABASE_URL" | "SUPABASE_PUBLISHABLE_KEY" | "SUPABASE_SECRET_KEY" | "SESION_SECRETO";

/** Lee una variable de entorno obligatoria; si falta, falla con un mensaje claro (sin su valor). */
export function variable(nombre: Variable): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre} (ver .env.example)`);
  return valor;
}

/**
 * Cliente con la sesión del administrador (Supabase Auth, cookies). Respeta RLS.
 * En un Server Component no se pueden escribir cookies: ahí el refresco lo hace el proxy.
 */
export async function supabaseConSesion(): Promise<SupabaseClient> {
  const almacen = await cookies();
  return createServerClient(variable("SUPABASE_URL"), variable("SUPABASE_PUBLISHABLE_KEY"), {
    cookieOptions: OPCIONES_COOKIE_ADMIN,
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista)
            almacen.set(name, value, duracionCookieAdmin(options));
        } catch {
          // Server Component: no puede escribir cookies; el proxy ya refrescó la sesión.
        }
      },
    },
  });
}

/**
 * Cliente con la clave secreta (rol service_role): se salta RLS. Solo para las funciones del
 * cliente (`ingresar_cliente`, `cuenta_cliente`), que no tienen otro camino.
 */
export function supabaseServidor(): SupabaseClient {
  return createClient(variable("SUPABASE_URL"), variable("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
