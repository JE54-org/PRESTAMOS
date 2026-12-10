// R-17: capa de acceso de las metas con Supabase y la sesión simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import { crearMeta, editarMeta, fechaDeMeta, listarMetas } from "./metas";

type Respuesta = { data: unknown; error: unknown };

/** Cliente de Supabase falso: responde lo que se le diga y anota las llamadas. */
function clienteFalso(respuesta: Respuesta) {
  const llamadas: { metodo: string; args: unknown[] }[] = [];
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      llamadas.push({ metodo: "from", args: [tabla] });
      const consulta: Record<string, unknown> = {};
      for (const metodo of ["select", "eq", "order", "returns", "insert", "update"]) {
        consulta[metodo] = (...args: unknown[]) => {
          llamadas.push({ metodo, args });
          return consulta;
        };
      }
      consulta.maybeSingle = () => Promise.resolve(respuesta);
      consulta.then = (ok: (r: Respuesta) => unknown, mal: (e: unknown) => unknown) =>
        Promise.resolve(respuesta).then(ok, mal);
      return consulta;
    },
  });
  return llamadas;
}

const DATOS = { nombre: "Arranque 2027", monto: 10_000_000, fechaLimite: "2027-01-01" };

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("R-17: listarMetas", () => {
  it("R-17: lee las metas por fecha límite y convierte el monto a número", async () => {
    const llamadas = clienteFalso({
      data: [{ id: "m1", nombre: "Meta", monto: "10000000", fecha_limite: "2027-01-01" }],
      error: null,
    });
    expect(await listarMetas()).toEqual([
      { id: "m1", nombre: "Meta", monto: 10_000_000, fechaLimite: "2027-01-01" },
    ]);
    expect(llamadas[0]).toEqual({ metodo: "from", args: ["metas"] });
    expect(llamadas.filter((l) => l.metodo === "order").map((l) => l.args[0])).toEqual([
      "fecha_limite",
      "creada_en",
    ]);
  });

  it("R-17: si la base falla, lanza el error (el panel muestra el aviso)", async () => {
    clienteFalso({ data: null, error: { code: "XX000" } });
    await expect(listarMetas()).rejects.toThrow("No se pudieron leer las metas");
  });

  it("R-12 · R-17: sin administrador no toca la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(listarMetas()).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});

describe("R-17: crearMeta", () => {
  it("R-17: manda solo nombre, monto y fecha límite (con el nombre de la columna)", async () => {
    const llamadas = clienteFalso({ data: null, error: null });
    expect(await crearMeta(DATOS)).toEqual({ ok: true });
    expect(llamadas.find((l) => l.metodo === "insert")?.args).toEqual([
      { nombre: "Arranque 2027", monto: 10_000_000, fecha_limite: "2027-01-01" },
    ]);
  });

  it("R-17: la base rechaza la fecha (23514) → fecha-pasada; otro error → falla", async () => {
    clienteFalso({ data: null, error: { code: "23514" } });
    expect(await crearMeta(DATOS)).toEqual({ ok: false, motivo: "fecha-pasada" });
    clienteFalso({ data: null, error: { code: "42501" } });
    expect(await crearMeta(DATOS)).toEqual({ ok: false, motivo: "falla" });
  });

  it("R-12 · R-17: sin administrador no guarda", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(crearMeta(DATOS)).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});

describe("R-17: editarMeta", () => {
  it("R-17: actualiza la meta de ese id", async () => {
    const llamadas = clienteFalso({ data: [{ id: "m1" }], error: null });
    expect(await editarMeta("m1", DATOS)).toEqual({ ok: true });
    expect(llamadas.find((l) => l.metodo === "update")?.args).toEqual([
      { nombre: "Arranque 2027", monto: 10_000_000, fecha_limite: "2027-01-01" },
    ]);
    expect(llamadas.find((l) => l.metodo === "eq")?.args).toEqual(["id", "m1"]);
  });

  it("R-17: sin filas actualizadas → no-existe", async () => {
    clienteFalso({ data: [], error: null });
    expect(await editarMeta("m1", DATOS)).toEqual({ ok: false, motivo: "no-existe" });
  });

  it("R-17: la base rechaza la fecha → fecha-pasada", async () => {
    clienteFalso({ data: null, error: { code: "23514" } });
    expect(await editarMeta("m1", DATOS)).toEqual({ ok: false, motivo: "fecha-pasada" });
  });
});

describe("R-17: fechaDeMeta", () => {
  it("R-17: da la fecha guardada, o null si la meta no existe", async () => {
    clienteFalso({ data: { fecha_limite: "2026-11-01" }, error: null });
    expect(await fechaDeMeta("m1")).toBe("2026-11-01");
    clienteFalso({ data: null, error: null });
    expect(await fechaDeMeta("m1")).toBeNull();
  });

  it("R-17: si la base falla, lanza el error", async () => {
    clienteFalso({ data: null, error: { code: "XX000" } });
    await expect(fechaDeMeta("m1")).rejects.toThrow("No se pudo leer la meta");
  });
});

// Probador T-16 ---------------------------------------------------------------------------------

describe("R-17: capa de acceso de las metas, bordes (probador T-16)", () => {
  it("R-17: listarMetas pide solo las columnas que usa", async () => {
    const llamadas = clienteFalso({ data: [], error: null });
    expect(await listarMetas()).toEqual([]);
    expect(llamadas.find((l) => l.metodo === "select")?.args).toEqual([
      "id, nombre, monto, fecha_limite",
    ]);
  });

  it("R-17: fechaDeMeta busca por el id recibido", async () => {
    const llamadas = clienteFalso({ data: { fecha_limite: "2027-01-01" }, error: null });
    await fechaDeMeta("m9");
    expect(llamadas[0]).toEqual({ metodo: "from", args: ["metas"] });
    expect(llamadas.find((l) => l.metodo === "eq")?.args).toEqual(["id", "m9"]);
  });

  it("R-12 · R-17: fechaDeMeta y editarMeta sin administrador no tocan la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(fechaDeMeta("m1")).rejects.toThrow("NEXT_REDIRECT");
    await expect(editarMeta("m1", DATOS)).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-17: editarMeta con otro error de la base → falla", async () => {
    clienteFalso({ data: null, error: { code: "42501", message: "permiso" } });
    expect(await editarMeta("m1", DATOS)).toEqual({ ok: false, motivo: "falla" });
  });

  it("R-17: editarMeta pide de vuelta las filas cambiadas (para saber si existía)", async () => {
    const llamadas = clienteFalso({ data: [{ id: "m1" }], error: null });
    await editarMeta("m1", DATOS);
    const metodos = llamadas.map((l) => l.metodo);
    expect(metodos.indexOf("select")).toBeGreaterThan(metodos.indexOf("update"));
  });

  it("R-17: el log de una falla lleva solo el código, no el detalle de la base", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({ data: null, error: { code: "XX000", message: "detalle interno" } });
    await crearMeta(DATOS);
    await editarMeta("m1", DATOS);
    expect(log).toHaveBeenCalledTimes(2);
    for (const llamada of log.mock.calls) {
      expect(JSON.stringify(llamada)).not.toContain("detalle interno");
      expect(llamada).toContain("XX000");
    }
  });
});
