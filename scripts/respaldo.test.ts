// T-08a (R-13): scripts/respaldo.mjs probado como proceso aparte con un `npx` FALSO en el PATH, que
// anota sus argumentos y escribe el archivo pedido (o falla, si se le dice). No corre la CLI de
// Supabase ni toca ninguna base. Cada prueba corre en una carpeta temporal propia.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = resolve(__dirname, "respaldo.mjs");
const CADENA = "postgresql://postgres.abc:clave-db-secreta@aws-0.pooler.supabase.com:5432/postgres";

let carpeta: string;
let binarios: string;

beforeEach(() => {
  carpeta = mkdtempSync(join(tmpdir(), "prueba-respaldo-"));
  binarios = join(carpeta, "bin");
  mkdirSync(binarios);
  // npx falso: una línea JSON por llamada en npx.log; escribe el archivo de `-f`. Con
  // NPX_FALLA=<archivo> falla en ese paso y repite la cadena en stderr, como podría hacer la CLI.
  const npx = join(binarios, "npx");
  writeFileSync(
    npx,
    `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(carpeta, "npx.log"))}, JSON.stringify(args) + "\\n");
const ruta = args[args.indexOf("-f") + 1];
if (process.env.NPX_FALLA && ruta.endsWith(process.env.NPX_FALLA)) {
  process.stderr.write("error conectando a " + (args.find((a) => a.startsWith("--remote=")) || "local") + "\\n");
  process.exit(2);
}
fs.writeFileSync(ruta, "-- volcado falso\\n");
`,
  );
  chmodSync(npx, 0o755);
});

afterEach(() => {
  rmSync(carpeta, { recursive: true, force: true });
});

function correr(opciones: string[] = [], entorno: Record<string, string> = {}) {
  const env: Record<string, string> = { PATH: `${binarios}:${process.env.PATH ?? ""}`, ...entorno };
  const r = spawnSync(process.execPath, [SCRIPT, ...opciones], {
    cwd: carpeta,
    encoding: "utf8",
    env: env as NodeJS.ProcessEnv,
    timeout: 20_000,
  });
  const log = join(carpeta, "npx.log");
  const llamadas: string[][] = existsSync(log)
    ? readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l))
    : [];
  const registroRuta = join(carpeta, ".registros/respaldo.log");
  const registro = existsSync(registroRuta)
    ? readFileSync(registroRuta, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l))
    : [];
  const respaldos = existsSync(join(carpeta, "respaldos"))
    ? readdirSync(join(carpeta, "respaldos"))
    : [];
  return { codigo: r.status, salida: r.stdout, errores: r.stderr, llamadas, registro, respaldos };
}

describe("T-08a: respaldo, opciones y entorno", () => {
  it("R-13: una opción desconocida termina con error sin ejecutar nada", () => {
    const r = correr(["--simulacr"]);
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("Opción desconocida: --simulacr");
    expect(r.llamadas).toHaveLength(0);
    expect(r.respaldos).toHaveLength(0);
  });

  it("R-13: --produccion sin RESPALDO_DB_URL termina con error sin ejecutar nada", () => {
    const r = correr(["--produccion"], { RESPALDO_DB_URL: "   " });
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("Falta RESPALDO_DB_URL");
    expect(r.llamadas).toHaveLength(0);
    expect(r.respaldos).toHaveLength(0);
  });
});

describe("T-08a: respaldo, simulacro", () => {
  it("R-13: muestra los tres comandos con la cadena oculta y no ejecuta ni crea nada", () => {
    const r = correr(["--simulacro", "--produccion"], { RESPALDO_DB_URL: CADENA });
    expect(r.codigo).toBe(0);
    expect(r.llamadas).toHaveLength(0);
    expect(r.respaldos).toHaveLength(0);
    expect(r.salida).toContain("--remote=<RESPALDO_DB_URL> --role-only");
    expect(r.salida).toMatch(
      /dump --remote=<RESPALDO_DB_URL> -f respaldos\/produccion-.*\/schema\.sql/,
    );
    expect(r.salida).toContain(
      "--data-only --use-copy -x storage.buckets_vectors -x storage.vector_indexes",
    );
    expect(`${r.salida}${r.errores}${JSON.stringify(r.registro)}`).not.toContain(
      "clave-db-secreta",
    );
    expect(r.registro).toEqual([
      expect.objectContaining({ origen: "produccion", simulacro: true, resultado: "simulacro" }),
    ]);
  });

  it("R-13: en local no pasa --remote", () => {
    const r = correr(["--simulacro"]);
    expect(r.codigo).toBe(0);
    expect(r.salida).not.toContain("--remote");
    expect(r.salida).toContain("respaldos/local-");
  });
});

describe("T-08a: respaldo real (con npx falso)", () => {
  it("R-13: produccion: tres volcados con --remote, carpeta 700, LEEME y registro, sin imprimir la cadena", () => {
    const r = correr(["--produccion"], { RESPALDO_DB_URL: CADENA });
    expect(r.codigo).toBe(0);
    expect(r.respaldos).toHaveLength(1);
    const destino = join(carpeta, "respaldos", r.respaldos[0]);
    expect(r.respaldos[0]).toMatch(/^produccion-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}$/);
    expect(statSync(destino).mode & 0o777).toBe(0o700);
    expect(readdirSync(destino).sort()).toEqual([
      "LEEME.txt",
      "data.sql",
      "roles.sql",
      "schema.sql",
    ]);
    // La cadena sí le llega a la CLI (por argumento), pero nunca a la consola ni al registro.
    expect(r.llamadas.map((a) => a.slice(0, 4))).toEqual([
      ["supabase", "db", "dump", `--remote=${CADENA}`],
      ["supabase", "db", "dump", `--remote=${CADENA}`],
      ["supabase", "db", "dump", `--remote=${CADENA}`],
    ]);
    expect(r.llamadas[0]).toContain("--role-only");
    expect(r.llamadas[2]).toEqual(expect.arrayContaining(["--data-only", "--use-copy"]));
    expect(`${r.salida}${r.errores}${JSON.stringify(r.registro)}`).not.toContain(
      "clave-db-secreta",
    );
    expect(readFileSync(join(destino, "LEEME.txt"), "utf8")).not.toContain("clave-db-secreta");
    expect(r.registro).toEqual([expect.objectContaining({ simulacro: false, resultado: "hecho" })]);
  });

  it("R-13: local: no pasa --remote aunque haya RESPALDO_DB_URL en el entorno", () => {
    const r = correr([], { RESPALDO_DB_URL: CADENA });
    expect(r.codigo).toBe(0);
    expect(r.llamadas).toHaveLength(3);
    expect(r.llamadas.flat().some((a) => a.startsWith("--remote"))).toBe(false);
  });

  it("R-13: si un paso falla, para, avisa que quedó incompleto y oculta la cadena del error de la CLI", () => {
    const r = correr(["--produccion"], { RESPALDO_DB_URL: CADENA, NPX_FALLA: "schema.sql" });
    expect(r.codigo).toBe(1);
    expect(r.llamadas).toHaveLength(2); // roles y schema; data no se intenta
    expect(r.errores).toContain("Falló schema.sql (código 2)");
    expect(r.errores).toContain("--remote=<RESPALDO_DB_URL>");
    expect(r.errores).toContain("quedó incompleto");
    expect(`${r.salida}${r.errores}`).not.toContain("clave-db-secreta");
    const destino = join(carpeta, "respaldos", r.respaldos[0]);
    expect(existsSync(join(destino, "LEEME.txt"))).toBe(false);
    expect(r.registro).toEqual([expect.objectContaining({ resultado: "error en schema.sql" })]);
  });

  it("R-13: nunca sobrescribe un respaldo existente", () => {
    // Se crean de antemano las carpetas de este segundo y los dos siguientes, por si el reloj avanza.
    const ahora = Date.now();
    for (const d of [0, 1000, 2000]) {
      const sello = new Date(ahora + d).toISOString().slice(0, 19).replace(/[:T]/g, "-");
      mkdirSync(join(carpeta, "respaldos", `local-${sello}`), { recursive: true });
      writeFileSync(join(carpeta, "respaldos", `local-${sello}`, "schema.sql"), "anterior");
    }
    const r = correr();
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("Ya existe");
    expect(r.llamadas).toHaveLength(0);
  });
});
