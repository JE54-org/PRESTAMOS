"use server";
// Acciones de ingreso y salida (R-07, R-08, R-12). Todo se valida otra vez aquí: lo que manda el
// navegador no se cree.
import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { validarCedula, validarContrasena, validarCorreo, validarPin } from "@/lib/ingreso";
import {
  MENSAJE_ADMIN_INVALIDO,
  MENSAJE_FALLA,
  MENSAJE_SIN_PERMISO,
  mensajeIngresoCliente,
} from "@/lib/respuesta-ingreso";
import {
  administradorDeLaSesion,
  cerrarSesionCliente,
  crearSesionCliente,
  trabajadorDeLaSesion,
} from "@/lib/servidor/sesion";
import { supabaseConSesion, supabaseServidor } from "@/lib/servidor/supabase";

/**
 * Cierra la sesión del administrador solo en este navegador (`local`): las cookies se borran antes
 * de llamar a Supabase, así que salir no depende de la red. La falla al revocar en el servidor se
 * registra; la sesión de este equipo ya quedó cerrada.
 */
async function cerrarSesionAdministrador(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error && error.name !== "AuthSessionMissingError") {
    console.error("Salida del administrador: no se pudo revocar en Supabase", error.name);
  }
}

export interface RespuestaIngreso {
  error: string;
}

export async function ingresarCliente(cedula: string, pin: string): Promise<RespuestaIngreso> {
  const c = validarCedula(String(cedula));
  if (!c.ok) return { error: c.error };
  const p = validarPin(String(pin));
  if (!p.ok) return { error: p.error };

  const { data, error } = await supabaseServidor()
    .rpc("ingresar_cliente", { p_cedula: c.valor, p_pin: p.valor })
    .single<{ resultado: string; cliente_id: string | null; bloqueado_hasta: string | null }>();
  if (error || !data) {
    console.error("Ingreso de cliente: falla al consultar la base", error?.code);
    return { error: MENSAJE_FALLA };
  }
  if (data.resultado !== "ok" || !data.cliente_id) {
    return { error: mensajeIngresoCliente(data.resultado, data.bloqueado_hasta) };
  }

  // Si había una sesión de administrador en este navegador, se cierra: una sola a la vez.
  await cerrarSesionAdministrador(await supabaseConSesion());
  await crearSesionCliente(data.cliente_id);
  redirect("/mi-cuenta");
}

export async function ingresarAdministrador(
  correo: string,
  clave: string,
): Promise<RespuestaIngreso> {
  const c = validarCorreo(String(correo));
  if (!c.ok) return { error: c.error };
  const k = validarContrasena(String(clave));
  if (!k.ok) return { error: k.error };

  const supabase = await supabaseConSesion();
  const { error } = await supabase.auth.signInWithPassword({ email: c.valor, password: k.valor });
  if (error) {
    // 400 = credenciales; lo demás (límite de intentos, red) es otra cosa.
    return { error: error.status === 400 ? MENSAJE_ADMIN_INVALIDO : MENSAJE_FALLA };
  }
  // El mismo ingreso sirve al administrador y a sus trabajadores (R-16): cada uno va a su área.
  const destino = (await administradorDeLaSesion())
    ? "/admin"
    : (await trabajadorDeLaSesion())
      ? "/trabajador"
      : null;
  if (!destino) {
    await cerrarSesionAdministrador(supabase);
    return { error: MENSAJE_SIN_PERMISO };
  }
  await cerrarSesionCliente();
  redirect(destino);
}

export async function salir(): Promise<void> {
  await cerrarSesionCliente();
  await cerrarSesionAdministrador(await supabaseConSesion());
  redirect("/");
}
