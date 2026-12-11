// Capa de acceso (DAL): toda lectura de datos privados pasa por aquí y comprueba la sesión cerca
// del dato (guía de Next 16, "Authentication": el proxy solo hace un control optimista).
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { leerCuenta, type CuentaCliente } from "@/lib/cuenta-cliente";
import {
  COOKIE_CLIENTE,
  DURACION_SESION_CLIENTE_MS,
  firmarSesionCliente,
  verificarSesionCliente,
} from "@/lib/sesion-cliente";
import { supabaseConSesion, supabaseServidor, variable } from "./supabase";

export async function crearSesionCliente(clienteId: string): Promise<void> {
  const ahora = Date.now();
  (await cookies()).set(
    COOKIE_CLIENTE,
    firmarSesionCliente(clienteId, ahora, variable("SESION_SECRETO")),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: new Date(ahora + DURACION_SESION_CLIENTE_MS),
    },
  );
}

export async function cerrarSesionCliente(): Promise<void> {
  (await cookies()).delete(COOKIE_CLIENTE);
}

/** Id del cliente con sesión válida, o null. */
export async function clienteDeLaSesion(): Promise<string | null> {
  const valor = (await cookies()).get(COOKIE_CLIENTE)?.value;
  return verificarSesionCliente(valor, Date.now(), variable("SESION_SECRETO"));
}

/** Cuenta del cliente de la sesión; sin sesión, vuelve al ingreso. Nunca recibe un id de afuera. */
export async function cuentaDelCliente(): Promise<CuentaCliente> {
  const clienteId = await clienteDeLaSesion();
  if (!clienteId) redirect("/");
  const { data, error } = await supabaseServidor().rpc("cuenta_cliente", {
    p_cliente_id: clienteId,
  });
  if (error) throw new Error("No se pudo leer la cuenta del cliente", { cause: error });
  // Cliente borrado después de entrar: la sesión ya no sirve.
  if (data === null) redirect("/");
  return leerCuenta(data);
}

export interface Administrador {
  id: string;
  nombre: string;
}

/** Administrador con sesión válida y rol admin, o null. */
export async function administradorDeLaSesion(): Promise<Administrador | null> {
  const supabase = await supabaseConSesion();
  const { data: usuario } = await supabase.auth.getUser();
  if (!usuario.user) return null;
  const { data: perfil, error } = await supabase
    .from("perfiles")
    .select("nombre, rol")
    .eq("id", usuario.user.id)
    .maybeSingle();
  if (error) throw new Error("No se pudo leer el perfil", { cause: error });
  if (!perfil || perfil.rol !== "admin") return null;
  return { id: usuario.user.id, nombre: perfil.nombre };
}

/** Exige un administrador; si no lo hay, vuelve al ingreso. */
export async function requerirAdministrador(): Promise<Administrador> {
  const admin = await administradorDeLaSesion();
  if (!admin) redirect("/");
  return admin;
}

export interface TrabajadorSesion {
  /** Id del usuario (perfil). */
  id: string;
  nombre: string;
  /** Id del trabajador al que pertenece el usuario. */
  trabajadorId: string;
}

/**
 * Usuario con rol cobrador enlazado a un trabajador activo, o null (R-16, R-12). Que el trabajador
 * esté activo lo dice la base (`trabajador_de_la_sesion`), la misma función que usan sus políticas.
 */
export async function trabajadorDeLaSesion(): Promise<TrabajadorSesion | null> {
  const supabase = await supabaseConSesion();
  const { data: usuario } = await supabase.auth.getUser();
  if (!usuario.user) return null;
  const [perfil, trabajador] = await Promise.all([
    supabase.from("perfiles").select("nombre, rol").eq("id", usuario.user.id).maybeSingle(),
    supabase.rpc("trabajador_de_la_sesion"),
  ]);
  if (perfil.error) throw new Error("No se pudo leer el perfil", { cause: perfil.error });
  if (trabajador.error) {
    throw new Error("No se pudo leer el trabajador de la sesión", { cause: trabajador.error });
  }
  if (!perfil.data || perfil.data.rol !== "cobrador" || typeof trabajador.data !== "string") {
    return null;
  }
  return { id: usuario.user.id, nombre: perfil.data.nombre, trabajadorId: trabajador.data };
}

/** Exige un trabajador con sesión; si no lo hay, vuelve al ingreso. */
export async function requerirTrabajador(): Promise<TrabajadorSesion> {
  const trabajador = await trabajadorDeLaSesion();
  if (!trabajador) redirect("/");
  return trabajador;
}
