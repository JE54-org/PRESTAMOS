// Usuarios de los trabajadores (R-16, R-12). Crear un usuario de Supabase Auth o cambiarle la
// contraseña necesita la clave secreta (API de administración de Auth): por eso cada función exige
// primero un administrador con su sesión, y solo después usa el cliente con la clave secreta.
// Nunca se registra ni se devuelve la contraseña.
import "server-only";
import type { FormularioAcceso } from "@/lib/acceso";
import { requerirAdministrador } from "./sesion";
import { supabaseConSesion, supabaseServidor } from "./supabase";

/** Correo del usuario de cada trabajador que ya tiene acceso (llave: id del trabajador). */
export async function listarAccesos(): Promise<Map<string, string>> {
  await requerirAdministrador();
  const supabase = await supabaseConSesion();
  const { data, error } = await supabase
    .from("perfiles")
    .select("id, trabajador_id")
    .eq("rol", "cobrador")
    .returns<{ id: string; trabajador_id: string }[]>();
  if (error)
    throw new Error("No se pudieron leer los accesos de los trabajadores", { cause: error });
  // Los trabajadores son pocos: un pedido por usuario a la API de Auth.
  const admin = supabaseServidor().auth.admin;
  const accesos = new Map<string, string>();
  await Promise.all(
    data.map(async (p) => {
      const { data: u, error: e } = await admin.getUserById(p.id);
      if (e) throw new Error("No se pudo leer el usuario de un trabajador", { cause: e });
      accesos.set(p.trabajador_id, u.user.email ?? "");
    }),
  );
  return accesos;
}

export type ResultadoAcceso =
  | { ok: true }
  | {
      ok: false;
      motivo:
        | "correo-repetido"
        | "contrasena-rechazada"
        | "ya-tiene-acceso"
        | "sin-acceso"
        | "trabajador-no-disponible"
        | "falla";
    };

/** El trabajador activo (nombre) y el usuario que ya tenga, leídos con la sesión del administrador. */
async function leerTrabajador(trabajadorId: string) {
  const supabase = await supabaseConSesion();
  const [trabajador, perfil] = await Promise.all([
    supabase
      .from("trabajadores")
      .select("nombre, activo")
      .eq("id", trabajadorId)
      .maybeSingle<{ nombre: string; activo: boolean }>(),
    supabase
      .from("perfiles")
      .select("id")
      .eq("trabajador_id", trabajadorId)
      .maybeSingle<{ id: string }>(),
  ]);
  if (trabajador.error || perfil.error) {
    throw new Error("No se pudo leer el trabajador", { cause: trabajador.error ?? perfil.error });
  }
  return { trabajador: trabajador.data, usuarioId: perfil.data?.id ?? null };
}

/** Crea el usuario del trabajador (correo confirmado) y su perfil de cobrador. */
export async function crearAcceso(
  trabajadorId: string,
  { correo, contrasena }: FormularioAcceso,
): Promise<ResultadoAcceso> {
  await requerirAdministrador();
  const { trabajador, usuarioId } = await leerTrabajador(trabajadorId);
  if (!trabajador?.activo) return { ok: false, motivo: "trabajador-no-disponible" };
  if (usuarioId) return { ok: false, motivo: "ya-tiene-acceso" };

  const servidor = supabaseServidor();
  const { data, error } = await servidor.auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error) {
    if (error.code === "email_exists") return { ok: false, motivo: "correo-repetido" };
    // La política de contraseñas de Supabase en la nube puede pedir más que la app (weak_password).
    if (error.code === "weak_password") return { ok: false, motivo: "contrasena-rechazada" };
    console.error("Acceso del trabajador: no se pudo crear el usuario", error.code ?? error.status);
    return { ok: false, motivo: "falla" };
  }

  const { error: errorPerfil } = await servidor.from("perfiles").insert({
    id: data.user.id,
    nombre: trabajador.nombre,
    rol: "cobrador",
    trabajador_id: trabajadorId,
  });
  if (errorPerfil) {
    // Sin perfil el usuario no puede entrar; se borra para no dejarlo a medias.
    const { error: errorBorrar } = await servidor.auth.admin.deleteUser(data.user.id);
    console.error(
      "Acceso del trabajador: no se pudo crear el perfil",
      errorPerfil.code,
      errorBorrar ? "y el usuario quedó sin perfil" : "(usuario borrado)",
    );
    // 23505: otro administrador le creó el acceso al mismo tiempo.
    return { ok: false, motivo: errorPerfil.code === "23505" ? "ya-tiene-acceso" : "falla" };
  }
  return { ok: true };
}

/** Cambia la contraseña del usuario del trabajador (si la olvidó). */
export async function cambiarContrasena(
  trabajadorId: string,
  contrasena: string,
): Promise<ResultadoAcceso> {
  await requerirAdministrador();
  const { usuarioId } = await leerTrabajador(trabajadorId);
  if (!usuarioId) return { ok: false, motivo: "sin-acceso" };
  const { error } = await supabaseServidor().auth.admin.updateUserById(usuarioId, {
    password: contrasena,
  });
  if (error) {
    if (error.code === "weak_password") return { ok: false, motivo: "contrasena-rechazada" };
    console.error(
      "Acceso del trabajador: no se pudo cambiar la contraseña",
      error.code ?? error.status,
    );
    return { ok: false, motivo: "falla" };
  }
  return { ok: true };
}
