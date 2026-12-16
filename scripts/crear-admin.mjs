// Crea el usuario administrador del portal (T-06, R-12; producción en T-08a).
//
// Uso:
//   Local:       npm run db:admin                      (lee .env.local)
//   Producción:  npm run db:admin:produccion            (lee .env.produccion y exige --produccion)
//   Simulacro:   agregar `-- --simulacro`: dice qué haría y no escribe nada.
//   Contraseña:  agregar `-- --cambiar-contrasena` para ponerle a un administrador que ya existe
//                la contraseña de ADMIN_CONTRASENA (sin esa opción no se toca).
//
// Idempotente: si el correo ya existe con perfil de administrador, no hace nada. Si existe en Auth
// sin perfil, exige `--cambiar-contrasena` (no se da rol admin a un usuario con una contraseña que no
// puso este script) y entonces le cambia la contraseña y le crea el perfil. Si es el usuario de un
// trabajador (rol cobrador), no lo convierte en administrador y termina con error.
// Seguridad: una SUPABASE_URL que no sea local (127.0.0.1 / localhost) exige `--produccion`, para
// que un archivo de entorno equivocado no escriba en otra base. Nunca imprime la contraseña ni las
// claves; el correo se muestra enmascarado.
// Registro: cada corrida (también el simulacro) agrega una línea JSON a .registros/crear-admin.log
// (carpeta no versionada) con la fecha, el servidor, el correo enmascarado y lo que se hizo.
import { appendFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const argumentos = new Set(process.argv.slice(2));
const simulacro = argumentos.has("--simulacro");
const produccion = argumentos.has("--produccion");
const cambiarContrasena = argumentos.has("--cambiar-contrasena");
const conocidos = new Set(["--simulacro", "--produccion", "--cambiar-contrasena"]);
const desconocidos = [...argumentos].filter((a) => !conocidos.has(a));
if (desconocidos.length > 0) {
  console.error(`Opción desconocida: ${desconocidos.join(", ")}. No se hizo nada.`);
  process.exit(1);
}

function variable(nombre) {
  const valor = process.env[nombre]?.trim();
  if (!valor) {
    console.error(`Falta ${nombre} en el archivo de entorno (ver .env.example). No se hizo nada.`);
    process.exit(1);
  }
  return valor;
}

/** "ana.perez@correo.com" → "an***@correo.com": sirve para reconocerlo sin publicarlo entero. */
function enmascarar(correo) {
  const [usuario, dominio] = correo.split("@");
  return `${usuario.slice(0, 2)}***@${dominio ?? ""}`;
}

const url = variable("SUPABASE_URL");
const secreta = variable("SUPABASE_SECRET_KEY");
const correo = variable("ADMIN_CORREO").toLowerCase();
const contrasena = process.env.ADMIN_CONTRASENA ?? "";
const nombre = process.env.ADMIN_NOMBRE?.trim() || "Administrador";
const correoVisible = enmascarar(correo);

let host;
try {
  host = new URL(url).hostname;
} catch {
  console.error("SUPABASE_URL no es una dirección válida. No se hizo nada.");
  process.exit(1);
}
const esLocal = host === "127.0.0.1" || host === "localhost";
if (!esLocal && !produccion) {
  console.error(
    `SUPABASE_URL apunta a ${host}, que no es la base local. Para escribir ahí, use ` +
      "`npm run db:admin:produccion` (agrega --produccion). No se hizo nada.",
  );
  process.exit(1);
}
if (!correo.includes("@")) {
  console.error("ADMIN_CORREO no parece un correo. No se hizo nada.");
  process.exit(1);
}

function registrar(resultado) {
  const linea = {
    fecha: new Date().toISOString(),
    servidor: host,
    correo: correoVisible,
    simulacro,
    resultado,
  };
  try {
    mkdirSync(".registros", { recursive: true });
    appendFileSync(".registros/crear-admin.log", `${JSON.stringify(linea)}\n`);
  } catch (error) {
    console.error("Aviso: no se pudo escribir el registro:", error.message);
  }
}

function terminar(codigo, resultado, mensaje) {
  registrar(resultado);
  (codigo === 0 ? console.log : console.error)(mensaje);
  process.exit(codigo);
}

const supabase = createClient(url, secreta, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const POR_PAGINA = 200;

async function buscarUsuario() {
  for (let pagina = 1; ; pagina += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page: pagina,
      perPage: POR_PAGINA,
    });
    if (error) throw error;
    const encontrado = data.users.find((u) => u.email?.toLowerCase() === correo);
    if (encontrado || data.users.length < POR_PAGINA) return encontrado ?? null;
  }
}

async function leerPerfil(id) {
  const { data, error } = await supabase.from("perfiles").select("rol").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

/** Decide qué hay que hacer, sin escribir nada. */
function plan(existente, perfil) {
  if (!existente) return { crearUsuario: true, crearPerfil: true, contrasena: true };
  if (perfil && perfil.rol !== "admin") return { prohibido: perfil.rol };
  if (!perfil && !cambiarContrasena) return { sinPerfilSinOpcion: true };
  return { crearUsuario: false, crearPerfil: !perfil, contrasena: cambiarContrasena };
}

function describir(p) {
  const partes = [];
  if (p.crearUsuario) partes.push("crear el usuario");
  if (p.crearPerfil) partes.push(`crear su perfil de administrador ("${nombre}")`);
  if (!p.crearUsuario && p.contrasena) partes.push("cambiarle la contraseña");
  return partes;
}

try {
  console.log(`[${new Date().toISOString()}] Base: ${host}${simulacro ? " (simulacro)" : ""}`);
  const existente = await buscarUsuario();
  const perfil = existente ? await leerPerfil(existente.id) : null;
  const p = plan(existente, perfil);

  if (p.prohibido) {
    terminar(
      1,
      `rechazado: el usuario tiene rol ${p.prohibido}`,
      `${correoVisible} ya es un usuario con rol "${p.prohibido}"; no se convierte en ` +
        "administrador. No se hizo nada.",
    );
  }
  if (p.sinPerfilSinOpcion) {
    terminar(
      1,
      "rechazado: usuario sin perfil y sin --cambiar-contrasena",
      `${correoVisible} ya existe pero sin perfil. Para darle rol de administrador hay que ponerle ` +
        "la contraseña de ADMIN_CONTRASENA: vuelva a correrlo con `-- --cambiar-contrasena`. " +
        "No se hizo nada.",
    );
  }
  const pasos = describir(p);
  if (pasos.length === 0) {
    terminar(0, "sin cambios", `${correoVisible} ya es administrador. No se hizo nada.`);
  }
  if (p.contrasena && contrasena.length < 12) {
    terminar(
      1,
      "rechazado: contraseña corta",
      "ADMIN_CONTRASENA debe tener al menos 12 caracteres. No se hizo nada.",
    );
  }
  if (simulacro) {
    terminar(
      0,
      `simulacro: ${pasos.join(", ")}`,
      `Simulacro: se haría ${pasos.join(" y ")} para ${correoVisible}.`,
    );
  }

  let id = existente?.id;
  if (p.crearUsuario) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: correo,
      password: contrasena,
      email_confirm: true,
    });
    if (error) throw error;
    id = data.user.id;
  } else if (p.contrasena) {
    const { error } = await supabase.auth.admin.updateUserById(id, { password: contrasena });
    if (error) throw error;
  }

  if (p.crearPerfil) {
    const { error } = await supabase
      .from("perfiles")
      .upsert({ id, nombre, rol: "admin" }, { onConflict: "id" });
    if (error) {
      throw new Error(
        `el usuario quedó listo pero su perfil no (${error.code ?? "sin código"}); ` +
          "vuelva a correr el script con --cambiar-contrasena: completará el perfil",
      );
    }
  }

  terminar(0, `hecho: ${pasos.join(", ")}`, `Listo para ${correoVisible}: ${pasos.join(" y ")}.`);
} catch (error) {
  // Solo el mensaje: los errores de supabase-js no llevan la clave, pero no se vuelca el objeto.
  terminar(
    1,
    "error",
    `No se pudo crear el administrador: ${error.message ?? "error desconocido"}`,
  );
}
