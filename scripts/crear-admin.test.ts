// T-08a (R-12, R-13): scripts/crear-admin.mjs probado como proceso aparte, contra un Supabase
// FALSO (servidor HTTP en 127.0.0.x dentro de esta prueba). No toca ninguna base real. Cada prueba
// corre el script en una carpeta temporal propia (ahí queda su .registros/).
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = resolve(__dirname, "crear-admin.mjs");
const CORREO = "Ana.Perez@Correo.com";
const CONTRASENA = "contrasena-secreta-123";
const SECRETA = "sb_secret_clave_de_prueba_xyz";
// auth-js exige ids con forma de UUID.
const U1 = "11111111-1111-4111-8111-111111111111";
const NUEVO = "22222222-2222-4222-8222-222222222222";

type Usuario = { id: string; email: string };
type Peticion = { metodo: string; ruta: string; cuerpo: unknown };

/** Supabase falso: Auth admin (listar, crear, cambiar contraseña) y PostgREST de `perfiles`. */
class SupabaseFalso {
  usuarios: Usuario[] = [];
  perfiles = new Map<string, { rol: string; nombre?: string }>();
  fallaPerfil = false;
  peticiones: Peticion[] = [];
  private servidor?: Server;
  url = "";

  async iniciar(host = "127.0.0.1") {
    this.servidor = createServer((req, res) => this.atender(req, res));
    await new Promise<void>((ok) => this.servidor!.listen(0, host, ok));
    const { port } = this.servidor.address() as AddressInfo;
    this.url = `http://${host}:${port}`;
  }

  async parar() {
    await new Promise<void>((ok) => this.servidor?.close(() => ok()));
  }

  get escrituras() {
    return this.peticiones.filter((p) => p.metodo !== "GET");
  }

  private atender(req: IncomingMessage, res: ServerResponse) {
    let texto = "";
    req.on("data", (c) => (texto += c));
    req.on("end", () => {
      const u = new URL(req.url ?? "/", "http://x");
      const cuerpo = texto ? JSON.parse(texto) : null;
      this.peticiones.push({ metodo: req.method ?? "", ruta: u.pathname, cuerpo });
      const json = (estado: number, datos: unknown) => {
        res.writeHead(estado, { "content-type": "application/json" });
        res.end(datos === undefined ? "" : JSON.stringify(datos));
      };
      if (u.pathname === "/auth/v1/admin/users" && req.method === "GET") {
        const pagina = Number(u.searchParams.get("page"));
        const porPagina = Number(u.searchParams.get("per_page"));
        const users = this.usuarios.slice((pagina - 1) * porPagina, pagina * porPagina);
        return json(200, { users, aud: "authenticated" });
      }
      if (u.pathname === "/auth/v1/admin/users" && req.method === "POST") {
        const nuevo = { id: NUEVO, email: cuerpo.email };
        this.usuarios.push(nuevo);
        return json(200, nuevo);
      }
      if (u.pathname.startsWith("/auth/v1/admin/users/") && req.method === "PUT") {
        const id = u.pathname.split("/").pop()!;
        return json(200, this.usuarios.find((x) => x.id === id) ?? { id });
      }
      if (u.pathname === "/rest/v1/perfiles" && req.method === "GET") {
        const id = (u.searchParams.get("id") ?? "").replace(/^eq\./, "");
        const p = this.perfiles.get(id);
        return json(200, p ? [{ rol: p.rol }] : []);
      }
      if (u.pathname === "/rest/v1/perfiles" && req.method === "POST") {
        if (this.fallaPerfil) {
          return json(400, { code: "23514", message: "falla simulada", details: null, hint: null });
        }
        const fila = Array.isArray(cuerpo) ? cuerpo[0] : cuerpo;
        this.perfiles.set(fila.id, { rol: fila.rol, nombre: fila.nombre });
        return json(201, undefined);
      }
      json(404, { message: "ruta no simulada" });
    });
  }
}

type Resultado = { codigo: number; salida: string; errores: string; registro: string[] };

let carpeta: string;
let falso: SupabaseFalso;

beforeEach(async () => {
  carpeta = mkdtempSync(join(tmpdir(), "prueba-crear-admin-"));
  falso = new SupabaseFalso();
  await falso.iniciar();
});

afterEach(async () => {
  await falso.parar();
  rmSync(carpeta, { recursive: true, force: true });
});

function correr(
  opciones: string[] = [],
  entorno: Record<string, string | undefined> = {},
): Promise<Resultado> {
  const env: Record<string, string> = { PATH: process.env.PATH ?? "" };
  const base = {
    SUPABASE_URL: falso.url,
    SUPABASE_SECRET_KEY: SECRETA,
    ADMIN_CORREO: CORREO,
    ADMIN_CONTRASENA: CONTRASENA,
    ADMIN_NOMBRE: "Dueño",
    ...entorno,
  };
  for (const [k, v] of Object.entries(base)) if (v !== undefined) env[k] = v;
  return new Promise((ok) => {
    // execFile es asíncrono: el Supabase falso vive en este mismo proceso y debe seguir atendiendo.
    execFile(
      process.execPath,
      [SCRIPT, ...opciones],
      { cwd: carpeta, env: env as NodeJS.ProcessEnv, encoding: "utf8", timeout: 20_000 },
      (error, salida, errores) => {
        let registro: string[] = [];
        try {
          registro = readFileSync(join(carpeta, ".registros/crear-admin.log"), "utf8")
            .trim()
            .split("\n");
        } catch {
          registro = [];
        }
        const codigo = error ? Number((error as { code?: number }).code ?? 1) : 0;
        ok({ codigo, salida: String(salida), errores: String(errores), registro });
      },
    );
  });
}

/** Lo que el script dice (consola y registro) nunca lleva la contraseña, la clave ni el correo. */
function sinSecretos(r: Resultado) {
  const todo = `${r.salida}${r.errores}${r.registro.join("\n")}`;
  expect(todo).not.toContain(CONTRASENA);
  expect(todo).not.toContain(SECRETA);
  expect(todo.toLowerCase()).not.toContain(CORREO.toLowerCase());
}

describe("T-08a: crear-admin, validaciones antes de tocar la base", () => {
  it("R-12: una opción desconocida termina con error sin conectarse", async () => {
    const r = await correr(["--produccio"]);
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("Opción desconocida: --produccio");
    expect(falso.peticiones).toHaveLength(0);
  });

  it.each(["SUPABASE_URL", "SUPABASE_SECRET_KEY", "ADMIN_CORREO"])(
    "R-12: si falta %s termina con error sin conectarse",
    async (variable) => {
      const r = await correr([], { [variable]: undefined });
      expect(r.codigo).toBe(1);
      expect(r.errores).toContain(`Falta ${variable}`);
      expect(falso.peticiones).toHaveLength(0);
    },
  );

  it("R-12: una variable con solo espacios cuenta como faltante", async () => {
    const r = await correr([], { SUPABASE_SECRET_KEY: "   " });
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("Falta SUPABASE_SECRET_KEY");
  });

  it("R-12: una SUPABASE_URL inválida termina con error", async () => {
    const r = await correr([], { SUPABASE_URL: "no es una url" });
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("no es una dirección válida");
    expect(falso.peticiones).toHaveLength(0);
  });

  it("R-12: un correo sin @ termina con error sin conectarse", async () => {
    const r = await correr([], { ADMIN_CORREO: "administrador" });
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("no parece un correo");
    expect(falso.peticiones).toHaveLength(0);
  });

  it("R-13: una URL que no es la local sin --produccion se rechaza sin conectarse", async () => {
    // 127.0.0.2 es de bucle local en Linux, pero el script solo da por local 127.0.0.1 y localhost.
    const remoto = new SupabaseFalso();
    await remoto.iniciar("127.0.0.2");
    try {
      const r = await correr([], { SUPABASE_URL: remoto.url });
      expect(r.codigo).toBe(1);
      expect(r.errores).toContain("127.0.0.2");
      expect(r.errores).toContain("db:admin:produccion");
      expect(remoto.peticiones).toHaveLength(0);
      sinSecretos(r);
    } finally {
      await remoto.parar();
    }
  });

  it("R-13: con --produccion sí escribe en una URL que no es la local", async () => {
    const remoto = new SupabaseFalso();
    await remoto.iniciar("127.0.0.2");
    try {
      const r = await correr(["--produccion"], { SUPABASE_URL: remoto.url });
      expect(r.codigo).toBe(0);
      expect(remoto.usuarios).toHaveLength(1);
    } finally {
      await remoto.parar();
    }
  });

  it("R-13: localhost cuenta como local (no exige --produccion)", async () => {
    const r = await correr(["--simulacro"], {
      SUPABASE_URL: falso.url.replace("127.0.0.1", "localhost"),
    });
    expect(r.errores).not.toContain("no es la base local");
  });
});

describe("T-08a: crear-admin, qué hace según el estado del usuario", () => {
  it("R-12: si el correo no existe, crea el usuario confirmado y su perfil de administrador", async () => {
    const r = await correr();
    expect(r.codigo).toBe(0);
    const creacion = falso.peticiones.find(
      (p) => p.metodo === "POST" && p.ruta.startsWith("/auth"),
    );
    // El correo se guarda en minúsculas.
    expect(creacion?.cuerpo).toEqual({
      email: CORREO.toLowerCase(),
      password: CONTRASENA,
      email_confirm: true,
    });
    expect(falso.perfiles.get(NUEVO)).toEqual({ rol: "admin", nombre: "Dueño" });
    expect(r.salida).toContain("an***@correo.com");
    sinSecretos(r);
  });

  it("R-12: sin ADMIN_NOMBRE el perfil se llama Administrador", async () => {
    const r = await correr([], { ADMIN_NOMBRE: "  " });
    expect(r.codigo).toBe(0);
    expect(falso.perfiles.get(NUEVO)?.nombre).toBe("Administrador");
  });

  it("R-12: idempotente: la segunda corrida no hace nada", async () => {
    expect((await correr()).codigo).toBe(0);
    const escriturasPrimera = falso.escrituras.length;
    const r = await correr();
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain("ya es administrador. No se hizo nada.");
    expect(falso.escrituras).toHaveLength(escriturasPrimera);
    expect(r.registro).toHaveLength(2);
    expect(JSON.parse(r.registro[1]).resultado).toBe("sin cambios");
  });

  it("R-12: a un administrador existente no le cambia la contraseña sin --cambiar-contrasena", async () => {
    falso.usuarios.push({ id: U1, email: CORREO.toLowerCase() });
    falso.perfiles.set(U1, { rol: "admin" });
    const r = await correr([], { ADMIN_CONTRASENA: "" });
    expect(r.codigo).toBe(0);
    expect(falso.escrituras).toHaveLength(0);
  });

  it("R-12: con --cambiar-contrasena sí le pone la contraseña nueva, y nada más", async () => {
    falso.usuarios.push({ id: U1, email: CORREO.toLowerCase() });
    falso.perfiles.set(U1, { rol: "admin" });
    const r = await correr(["--cambiar-contrasena"]);
    expect(r.codigo).toBe(0);
    expect(falso.escrituras).toEqual([
      { metodo: "PUT", ruta: `/auth/v1/admin/users/${U1}`, cuerpo: { password: CONTRASENA } },
    ]);
    sinSecretos(r);
  });

  it("R-12: --cambiar-contrasena con una contraseña corta se rechaza sin escribir", async () => {
    falso.usuarios.push({ id: U1, email: CORREO.toLowerCase() });
    falso.perfiles.set(U1, { rol: "admin" });
    const r = await correr(["--cambiar-contrasena"], { ADMIN_CONTRASENA: "corta" });
    expect(r.codigo).toBe(1);
    expect(falso.escrituras).toHaveLength(0);
  });

  it("R-12: si el usuario existe sin perfil y falta --cambiar-contrasena, se rechaza sin escribir", async () => {
    falso.usuarios.push({ id: U1, email: CORREO.toLowerCase() });
    const r = await correr();
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("--cambiar-contrasena");
    expect(falso.escrituras).toHaveLength(0);
    expect(falso.perfiles.has(U1)).toBe(false);
    expect(JSON.parse(r.registro[0]).resultado).toContain("rechazado");
  });

  it("R-12: si el usuario existe sin perfil, con --cambiar-contrasena cambia la contraseña y crea el perfil", async () => {
    falso.usuarios.push({ id: U1, email: CORREO.toLowerCase() });
    const r = await correr(["--cambiar-contrasena"]);
    expect(r.codigo).toBe(0);
    expect(falso.escrituras.map((p) => `${p.metodo} ${p.ruta}`)).toEqual([
      `PUT /auth/v1/admin/users/${U1}`,
      "POST /rest/v1/perfiles",
    ]);
    expect(falso.escrituras[0].cuerpo).toEqual({ password: CONTRASENA });
    expect(falso.perfiles.get(U1)?.rol).toBe("admin");
    sinSecretos(r);
  });

  it("R-12: el usuario de un trabajador (cobrador) no se convierte en administrador", async () => {
    falso.usuarios.push({ id: U1, email: CORREO.toLowerCase() });
    falso.perfiles.set(U1, { rol: "cobrador" });
    const r = await correr(["--cambiar-contrasena"]);
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain('rol "cobrador"');
    expect(falso.escrituras).toHaveLength(0);
    expect(falso.perfiles.get(U1)?.rol).toBe("cobrador");
    expect(JSON.parse(r.registro[0]).resultado).toContain("rechazado");
  });

  it("R-12: busca el correo en todas las páginas de usuarios (y sin importar mayúsculas)", async () => {
    for (let i = 0; i < 200; i += 1) falso.usuarios.push({ id: `o${i}`, email: `otro${i}@x.co` });
    falso.usuarios.push({ id: U1, email: CORREO });
    falso.perfiles.set(U1, { rol: "admin" });
    const r = await correr();
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain("ya es administrador");
    expect(falso.escrituras).toHaveLength(0);
  });

  it("R-12: una contraseña de menos de 12 caracteres se rechaza al crear, sin escribir", async () => {
    const r = await correr([], { ADMIN_CONTRASENA: "12345678901" });
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("al menos 12");
    expect(falso.escrituras).toHaveLength(0);
  });

  it("R-12: con exactamente 12 caracteres sí crea", async () => {
    const r = await correr([], { ADMIN_CONTRASENA: "123456789012" });
    expect(r.codigo).toBe(0);
    expect(falso.usuarios).toHaveLength(1);
  });

  it("R-12: si el perfil falla, termina con error y avisa que volver a correrlo lo completa", async () => {
    falso.fallaPerfil = true;
    const r = await correr();
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("23514");
    expect(r.errores).toContain("vuelva a correr el script con --cambiar-contrasena");
    sinSecretos(r);
    // Segunda corrida: el usuario ya existe sin perfil → con --cambiar-contrasena lo completa.
    falso.fallaPerfil = false;
    const antes = falso.usuarios.length;
    expect((await correr()).codigo).toBe(1);
    expect((await correr(["--cambiar-contrasena"])).codigo).toBe(0);
    expect(falso.usuarios).toHaveLength(antes);
    expect(falso.perfiles.get(NUEVO)?.rol).toBe("admin");
  });
});

describe("T-08a: crear-admin, simulacro y registro", () => {
  it("R-13: el simulacro dice qué haría y no escribe nada", async () => {
    const r = await correr(["--simulacro"]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain("Simulacro: se haría crear el usuario");
    expect(falso.escrituras).toHaveLength(0);
    const linea = JSON.parse(r.registro[0]);
    expect(linea).toMatchObject({
      simulacro: true,
      correo: "an***@correo.com",
      servidor: "127.0.0.1",
    });
    sinSecretos(r);
  });

  it("R-13: el simulacro también rechaza el correo de un cobrador", async () => {
    falso.usuarios.push({ id: U1, email: CORREO.toLowerCase() });
    falso.perfiles.set(U1, { rol: "cobrador" });
    const r = await correr(["--simulacro"]);
    expect(r.codigo).toBe(1);
    expect(falso.escrituras).toHaveLength(0);
  });

  it("R-13: cada corrida deja una línea de registro con el correo enmascarado", async () => {
    const r = await correr();
    expect(r.registro).toHaveLength(1);
    const linea = JSON.parse(r.registro[0]);
    expect(linea).toMatchObject({ simulacro: false, correo: "an***@correo.com" });
    expect(linea.resultado).toMatch(/^hecho: crear el usuario/);
    expect(Number.isNaN(Date.parse(linea.fecha))).toBe(false);
  });

  it("R-13: si la base no responde, termina con error sin volcar secretos", async () => {
    await falso.parar();
    const r = await correr();
    expect(r.codigo).toBe(1);
    expect(r.errores).toContain("No se pudo crear el administrador");
    sinSecretos(r);
    // Se vuelve a abrir para que afterEach pueda cerrarlo sin error.
    await falso.iniciar();
  });
});
