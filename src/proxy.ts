// Control previo de las áreas privadas (R-07, R-08, R-12): primera barrera, no la única (guía de
// Next 16). Los datos privados solo se leen por la capa de acceso (src/lib/servidor/sesion.ts),
// que vuelve a comprobar la sesión junto al dato. Aquí además se refresca la sesión del
// administrador en sus cookies.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { duracionCookieAdmin, OPCIONES_COOKIE_ADMIN } from "@/lib/cookies-admin";
import { COOKIE_CLIENTE, verificarSesionCliente } from "@/lib/sesion-cliente";

function alIngreso(request: NextRequest): NextResponse {
  return NextResponse.redirect(new URL("/", request.url));
}

export async function proxy(request: NextRequest) {
  const url = process.env.SUPABASE_URL;
  const clave = process.env.SUPABASE_PUBLISHABLE_KEY;
  const secreto = process.env.SESION_SECRETO;
  if (!url || !clave || !secreto) {
    console.error("Proxy: faltan variables de entorno (ver .env.example)");
    return alIngreso(request);
  }

  if (request.nextUrl.pathname.startsWith("/mi-cuenta")) {
    const cliente = verificarSesionCliente(
      request.cookies.get(COOKIE_CLIENTE)?.value,
      Date.now(),
      secreto,
    );
    return cliente ? NextResponse.next() : alIngreso(request);
  }

  // /admin y /trabajador: sesión de Supabase Auth con el rol de cada área (administrador o
  // cobrador). Que el trabajador siga activo lo revisa la capa de acceso (requerirTrabajador).
  let respuesta = NextResponse.next({ request });
  const supabase = createServerClient(url, clave, {
    cookieOptions: OPCIONES_COOKIE_ADMIN,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista, encabezados) => {
        for (const { name, value } of lista) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of lista)
          respuesta.cookies.set(name, value, duracionCookieAdmin(options));
        for (const [k, v] of Object.entries(encabezados)) respuesta.headers.set(k, v);
      },
    },
  });

  const { data: usuario } = await supabase.auth.getUser();
  if (!usuario.user) return alIngreso(request);
  const { data: perfil } = await supabase
    .from("perfiles")
    .select("rol")
    .eq("id", usuario.user.id)
    .maybeSingle();
  const rolDelArea = request.nextUrl.pathname.startsWith("/trabajador") ? "cobrador" : "admin";
  if (perfil?.rol !== rolDelArea) return alIngreso(request);
  return respuesta;
}

export const config = {
  matcher: ["/admin/:path*", "/trabajador/:path*", "/mi-cuenta/:path*"],
};
