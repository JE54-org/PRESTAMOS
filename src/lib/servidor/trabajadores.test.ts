// R-15: capa de acceso de los trabajadores con Supabase y la sesión simulados (sin base).
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import {
  crearTrabajador,
  listarTrabajadores,
  listarTrabajadoresConResumen,
  opcionesTrabajadores,
} from "./trabajadores";

type Respuesta = { data: unknown; error: unknown };

/** Cliente de Supabase falso: cada tabla responde lo que se le diga y se anotan las llamadas. */
function clienteFalso(respuestas: Record<string, Respuesta>) {
  const llamadas: { tabla: string; metodo: string; args: unknown[] }[] = [];
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      const base = respuestas[tabla] ?? { data: null, error: { code: "falta" } };
      const resultado = { count: Array.isArray(base.data) ? base.data.length : null, ...base };
      const consulta: Record<string, unknown> = {};
      for (const metodo of ["select", "eq", "order", "range", "returns", "insert", "single"]) {
        consulta[metodo] = (...args: unknown[]) => {
          llamadas.push({ tabla, metodo, args });
          return consulta;
        };
      }
      consulta.then = (ok: (r: Respuesta) => unknown, mal: (e: unknown) => unknown) =>
        Promise.resolve(resultado).then(ok, mal);
      return consulta;
    },
  });
  return llamadas;
}

const PEDRO = { id: "t1", nombre: "Pedro", telefono: "3001234567", activo: true };
const LUIS = { id: "t2", nombre: "Luis", telefono: "3007654321", activo: true };

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("R-15: listarTrabajadores", () => {
  it("R-15: por nombre; con soloActivos filtra los activos", async () => {
    const llamadas = clienteFalso({ trabajadores: { data: [PEDRO], error: null } });
    expect(await listarTrabajadores(true)).toEqual([PEDRO]);
    expect(llamadas.filter((l) => l.metodo === "eq").map((l) => l.args)).toEqual([
      ["activo", true],
    ]);
    expect(llamadas.find((l) => l.metodo === "order")?.args).toEqual(["nombre"]);
    expect(requerirAdministrador).toHaveBeenCalled();
  });

  it("R-15: sin soloActivos no filtra", async () => {
    const llamadas = clienteFalso({ trabajadores: { data: [], error: null } });
    await listarTrabajadores();
    expect(llamadas.some((l) => l.metodo === "eq")).toBe(false);
  });

  it("R-15: un error de la base sube con mensaje claro", async () => {
    clienteFalso({ trabajadores: { data: null, error: { code: "x" } } });
    await expect(listarTrabajadores()).rejects.toThrow("No se pudo leer la lista de trabajadores");
  });
});

describe("R-15: listarTrabajadoresConResumen", () => {
  it("R-15: junta cada trabajador con sus préstamos; sin préstamos, todo en cero", async () => {
    clienteFalso({
      trabajadores: { data: [PEDRO, LUIS], error: null },
      ciclos_caja: {
        data: [
          {
            prestamo_id: "p",
            estado: "activo",
            ciclo: 1,
            total: "120000",
            abonado: "60000",
            entregado: "100000",
            en_caja: true,
            abonado_en_caja: "60000",
            trabajador_id: "t1",
            interes_trabajador: "10000",
          },
        ],
        error: null,
      },
    });
    const r = await listarTrabajadoresConResumen();
    expect(r[0]).toMatchObject({
      id: "t1",
      resumen: {
        prestamosActivos: 1,
        porCobrarClientes: 60_000,
        capitalEnCalle: 50_000,
        gananciaDueno: 10_000,
        gananciaDuenoCobrada: 5_000,
        gananciaTrabajador: 10_000,
        gananciaTrabajadorCobrada: 5_000,
      },
    });
    expect(r[1]).toMatchObject({ id: "t2", resumen: { prestamosActivos: 0, gananciaDueno: 0 } });
  });

  it("R-12: sin administrador no lee nada", async () => {
    requerirAdministrador.mockImplementation(() => redirect("/"));
    clienteFalso({});
    await expect(listarTrabajadoresConResumen()).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});

describe("R-15: crearTrabajador", () => {
  it("R-15: guarda nombre y teléfono y devuelve el id", async () => {
    const llamadas = clienteFalso({ trabajadores: { data: { id: "t9" }, error: null } });
    expect(await crearTrabajador({ nombre: "Ana", telefono: "3001112233" })).toEqual({
      ok: true,
      id: "t9",
    });
    expect(llamadas.find((l) => l.metodo === "insert")?.args).toEqual([
      { nombre: "Ana", telefono: "3001112233" },
    ]);
  });

  it("R-15: nombre repetido (23505) y otras fallas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({ trabajadores: { data: null, error: { code: "23505" } } });
    expect(await crearTrabajador({ nombre: "Ana", telefono: "3001112233" })).toEqual({
      ok: false,
      motivo: "nombre-repetido",
    });
    clienteFalso({ trabajadores: { data: null, error: { code: "42501" } } });
    expect(await crearTrabajador({ nombre: "Ana", telefono: "3001112233" })).toEqual({
      ok: false,
      motivo: "falla",
    });
  });
});

describe("R-15: opcionesTrabajadores", () => {
  it("R-15: solo id y nombre de los activos", async () => {
    clienteFalso({ trabajadores: { data: [PEDRO], error: null } });
    expect(await opcionesTrabajadores()).toEqual([{ id: "t1", nombre: "Pedro" }]);
  });

  it("R-15: si no se puede leer devuelve null (el préstamo queda como del dueño)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({ trabajadores: { data: null, error: { code: "x" } } });
    expect(await opcionesTrabajadores()).toBeNull();
  });

  it("R-12: el redirect de requerirAdministrador sube", async () => {
    requerirAdministrador.mockImplementation(() => redirect("/"));
    await expect(opcionesTrabajadores()).rejects.toThrow("NEXT_REDIRECT");
  });
});
