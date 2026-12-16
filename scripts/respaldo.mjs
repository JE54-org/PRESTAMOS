// Respaldo de la base con la CLI de Supabase (T-08a, R-13: el plan gratis no trae respaldos
// automáticos). Sigue la guía oficial "Backup and restore using CLI"
// (https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore):
// tres archivos, roles.sql (--role-only), schema.sql y data.sql (--data-only --use-copy).
//
// Uso:
//   Local:       npm run db:respaldo                  (base local en Docker)
//   Producción:  npm run db:respaldo:produccion       (lee RESPALDO_DB_URL de .env.produccion)
//   Simulacro:   agregar `-- --simulacro`: muestra los comandos (sin la cadena de conexión) y no
//                ejecuta nada.
//
// Deja los archivos en respaldos/<origen>-<fecha y hora>/ (carpeta no versionada) con un
// LEEME.txt de cómo restaurar. Idempotente: cada corrida crea una carpeta nueva y nunca
// sobrescribe un respaldo anterior. Registro: una línea JSON por corrida en
// .registros/respaldo.log. Nunca imprime la cadena de conexión (lleva la contraseña de la base).
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const argumentos = new Set(process.argv.slice(2));
const simulacro = argumentos.has("--simulacro");
const produccion = argumentos.has("--produccion");
const desconocidos = [...argumentos].filter((a) => a !== "--simulacro" && a !== "--produccion");
if (desconocidos.length > 0) {
  console.error(`Opción desconocida: ${desconocidos.join(", ")}. No se hizo nada.`);
  process.exit(1);
}

const cadena = process.env.RESPALDO_DB_URL?.trim();
if (produccion && !cadena) {
  console.error("Falta RESPALDO_DB_URL en .env.produccion (ver .env.example). No se hizo nada.");
  process.exit(1);
}
const origen = produccion ? "produccion" : "local";
const sello = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const carpeta = join("respaldos", `${origen}-${sello}`);

// Tablas que la guía oficial excluye del volcado de datos (son de Storage, que no usamos).
const EXCLUIR = ["storage.buckets_vectors", "storage.vector_indexes"];
const PASOS = [
  { archivo: "roles.sql", opciones: ["--role-only"] },
  { archivo: "schema.sql", opciones: [] },
  {
    archivo: "data.sql",
    opciones: ["--data-only", "--use-copy", ...EXCLUIR.flatMap((t) => ["-x", t])],
  },
];

function destino(oculto) {
  if (!produccion) return [];
  return [`--remote=${oculto ? "<RESPALDO_DB_URL>" : cadena}`];
}

function registrar(resultado) {
  try {
    mkdirSync(".registros", { recursive: true });
    appendFileSync(
      ".registros/respaldo.log",
      `${JSON.stringify({ fecha: new Date().toISOString(), origen, carpeta, simulacro, resultado })}\n`,
    );
  } catch (error) {
    console.error("Aviso: no se pudo escribir el registro:", error.message);
  }
}

const LEEME = `Respaldo de la base de Préstamos (${origen}, ${new Date().toISOString()}).
Archivos: roles.sql, schema.sql y data.sql (supabase db dump).
Cómo restaurar: ver Docs/despliegue.md, sección "Restaurar un respaldo". En resumen, contra un
proyecto de Supabase nuevo y vacío (nunca encima de la base en uso):
  psql --single-transaction --variable ON_ERROR_STOP=1 \\
    --file roles.sql --file schema.sql \\
    --command 'SET session_replication_role = replica' \\
    --file data.sql --dbname "<cadena de conexión del proyecto nuevo>"
Estos archivos tienen datos personales de clientes: guárdelos en un lugar privado.
`;

console.log(
  `[${new Date().toISOString()}] Respaldo de la base ${origen}${simulacro ? " (simulacro)" : ""}`,
);
if (existsSync(carpeta)) {
  console.error(`Ya existe ${carpeta}; espere un segundo y vuelva a correrlo. No se hizo nada.`);
  process.exit(1);
}

if (simulacro) {
  console.log(`Simulacro: se crearía ${carpeta}/ con:`);
  for (const paso of PASOS) {
    const visibles = ["supabase", "db", "dump", ...destino(true), ...paso.opciones];
    console.log(`  npx ${visibles.join(" ")} -f ${join(carpeta, paso.archivo)}`);
  }
  registrar("simulacro");
  process.exit(0);
}

// Solo el dueño del equipo lee la carpeta: lleva datos personales de los clientes.
mkdirSync(carpeta, { recursive: true, mode: 0o700 });
for (const paso of PASOS) {
  const ruta = join(carpeta, paso.archivo);
  const args = ["supabase", "db", "dump", ...destino(false), ...paso.opciones, "-f", ruta];
  console.log(`- ${paso.archivo}…`);
  // stdout y stderr se filtran: la CLI podría repetir la cadena de conexión en un error.
  const r = spawnSync("npx", args, { encoding: "utf8" });
  if (r.status !== 0 || !existsSync(ruta)) {
    const salida = `${r.stderr ?? ""}${r.stdout ?? ""}`;
    const limpia = cadena ? salida.split(cadena).join("<RESPALDO_DB_URL>") : salida;
    console.error(`Falló ${paso.archivo} (código ${r.status}):\n${limpia.trim()}`);
    registrar(`error en ${paso.archivo}`);
    console.error(`El respaldo quedó incompleto en ${carpeta}; bórrela y vuelva a intentarlo.`);
    process.exit(1);
  }
  console.log(`  ${statSync(ruta).size} bytes`);
}
writeFileSync(join(carpeta, "LEEME.txt"), LEEME);
registrar("hecho");
console.log(`Listo: ${carpeta}/ (roles.sql, schema.sql, data.sql y LEEME.txt).`);
