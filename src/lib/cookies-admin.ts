// Opciones de las cookies de la sesión del administrador (Supabase Auth). Los valores por defecto
// de @supabase/ssr dejan la cookie legible por JavaScript (httpOnly: false) y por 400 días; el
// portal no usa Supabase desde el navegador, así que se cierra (R-12).
import type { CookieOptions, CookieOptionsWithName } from "@supabase/ssr";

/** Duración de la cookie de sesión del administrador: 7 días (Supabase la refresca al usarla). */
export const DURACION_COOKIE_ADMIN_S = 7 * 24 * 60 * 60;

export const OPCIONES_COOKIE_ADMIN: CookieOptionsWithName = {
  path: "/",
  sameSite: "lax",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
};

/**
 * @supabase/ssr 0.12.7 fija `maxAge` en 400 días al escribir la cookie, sin importar
 * `cookieOptions` (dist/main/cookies.js). Aquí se cambia a 7 días; `maxAge: 0` (borrar) se respeta.
 */
export function duracionCookieAdmin(opciones: CookieOptions): CookieOptions {
  return opciones.maxAge === 0 ? opciones : { ...opciones, maxAge: DURACION_COOKIE_ADMIN_S };
}
