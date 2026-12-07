// Crea (o actualiza) el usuario administrador del portal (T-06, R-12).
// Uso: `npm run db:admin` (lee .env.local). Con `--simulacro` solo dice qué haría.
// Idempotente: si el correo ya existe, le pone la contraseña de .env.local y su perfil de admin.
// Por seguridad solo corre contra la base local (127.0.0.1 / localhost). Nunca imprime la contraseña.
import { createClient } from "@supabase/supabase-js";

const simulacro = process.argv.includes("--simulacro");

function variable(nombre) {
  const valor = process.env[nombre];
  if (!valor) {
    console.error(`Falta ${nombre} en .env.local (ver .env.example).`);
    process.exit(1);
  }
  return valor;
}

const url = variable("SUPABASE_URL");
const secreta = variable("SUPABASE_SECRET_KEY");
const correo = variable("ADMIN_CORREO").trim().toLowerCase();
const contrasena = variable("ADMIN_CONTRASENA");
const nombre = process.env.ADMIN_NOMBRE?.trim() || "Administrador";

const host = new URL(url).hostname;
if (host !== "127.0.0.1" && host !== "localhost") {
  console.error(`Solo se permite la base local; SUPABASE_URL apunta a ${host}. No se hizo nada.`);
  process.exit(1);
}
if (contrasena.length < 12) {
  console.error("ADMIN_CONTRASENA debe tener al menos 12 caracteres. No se hizo nada.");
  process.exit(1);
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

try {
  const existente = await buscarUsuario();
  const accion = existente ? "actualizar la contraseña de" : "crear";
  console.log(`[${new Date().toISOString()}] Base: ${url}`);
  if (simulacro) {
    console.log(
      `Simulacro: se haría ${accion} ${correo} y su perfil de administrador ("${nombre}").`,
    );
    process.exit(0);
  }

  let id = existente?.id;
  if (existente) {
    const { error } = await supabase.auth.admin.updateUserById(existente.id, {
      password: contrasena,
      email_confirm: true,
    });
    if (error) throw error;
  } else {
    const { data, error } = await supabase.auth.admin.createUser({
      email: correo,
      password: contrasena,
      email_confirm: true,
    });
    if (error) throw error;
    id = data.user.id;
  }

  const { error: errorPerfil } = await supabase
    .from("perfiles")
    .upsert({ id, nombre, rol: "admin" }, { onConflict: "id" });
  if (errorPerfil) {
    throw new Error(`El usuario quedó listo pero su perfil no: ${errorPerfil.message}`);
  }

  console.log(`Listo: ${existente ? "actualizado" : "creado"} ${correo} con rol de administrador.`);
} catch (error) {
  console.error("No se pudo crear el administrador:", error.message ?? error);
  process.exit(1);
}
