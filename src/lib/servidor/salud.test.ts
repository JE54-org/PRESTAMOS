// T-08a (R-13): chequeo de salud con Supabase simulado (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { supabaseServidor } = vi.hoisted(() => ({ supabaseServidor: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./supabase", () => ({ supabaseServidor }));

import { baseResponde, ESPERA_BASE_MS } from "./salud";

type Respuesta = { data: unknown; error: unknown };

/** Cliente falso: anota la consulta y responde lo que se le diga (o rechaza). */
function clienteFalso(respuesta: Respuesta | Error) {
  const llamadas: { metodo: string; args: unknown[] }[] = [];
  const consulta: Record<string, unknown> = {};
  for (const metodo of ["select", "limit", "abortSignal"]) {
    consulta[metodo] = (...args: unknown[]) => {
      llamadas.push({ metodo, args });
      return consulta;
    };
  }
  consulta.then = (ok: (r: Respuesta) => unknown, mal: (e: unknown) => unknown) =>
    (respuesta instanceof Error ? Promise.reject(respuesta) : Promise.resolve(respuesta)).then(
      ok,
      mal,
    );
  supabaseServidor.mockReturnValue({
    from(tabla: string) {
      llamadas.push({ metodo: "from", args: [tabla] });
      return consulta;
    },
  });
  return llamadas;
}

let errores: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  supabaseServidor.mockReset();
  errores = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("T-08a: baseResponde", () => {
  it("R-13: da verdadero si la base responde, con una consulta sin filas ni conteo", async () => {
    const llamadas = clienteFalso({ data: null, error: null });
    expect(await baseResponde()).toBe(true);
    expect(llamadas[0]).toEqual({ metodo: "from", args: ["perfiles"] });
    const select = llamadas.find((l) => l.metodo === "select");
    expect(select?.args[1]).toEqual({ head: true });
    expect(llamadas.some((l) => l.metodo === "abortSignal")).toBe(true);
    expect(errores).not.toHaveBeenCalled();
  });

  it("R-13: da falso si la base devuelve error y registra solo el código", async () => {
    clienteFalso({ data: null, error: { code: "PGRST000", message: "clave sb_secret_xyz" } });
    expect(await baseResponde()).toBe(false);
    expect(errores).toHaveBeenCalledWith(expect.any(String), "PGRST000");
    expect(JSON.stringify(errores.mock.calls)).not.toContain("sb_secret_xyz");
  });

  it("R-13: da falso si la consulta se cae (red o espera agotada) sin registrar el mensaje", async () => {
    clienteFalso(
      Object.assign(new Error("fetch failed https://x.supabase.co"), { name: "TimeoutError" }),
    );
    expect(await baseResponde()).toBe(false);
    expect(JSON.stringify(errores.mock.calls)).not.toContain("supabase.co");
  });

  it("R-13 (probador): la consulta lleva una señal que se corta a los 5 s", async () => {
    const senal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(senal);
    try {
      const llamadas = clienteFalso({ data: null, error: null });
      await baseResponde();
      expect(ESPERA_BASE_MS).toBe(5000);
      expect(timeout).toHaveBeenCalledWith(5000);
      expect(llamadas.find((l) => l.metodo === "abortSignal")?.args[0]).toBe(senal);
    } finally {
      timeout.mockRestore();
    }
  });

  it("R-13 (probador): sin código de error registra 'sin código', nunca el mensaje", async () => {
    clienteFalso({ data: null, error: { code: "", message: "detalle interno" } });
    expect(await baseResponde()).toBe(false);
    expect(errores).toHaveBeenCalledWith(expect.any(String), "sin código");
    expect(JSON.stringify(errores.mock.calls)).not.toContain("detalle interno");
  });

  it("R-13: da falso si faltan las variables de entorno (sin lanzar)", async () => {
    supabaseServidor.mockImplementation(() => {
      throw new Error("Falta la variable de entorno SUPABASE_URL");
    });
    expect(await baseResponde()).toBe(false);
  });
});
