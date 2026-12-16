// R-16, R-15 (probador T-24): "Mis clientes" del trabajador lee su interés con lo arrastrado al
// renovar. Supabase, la sesión y la hora simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirTrabajador, supabaseConSesion, connection } = vi.hoisted(() => ({
  requerirTrabajador: vi.fn(),
  supabaseConSesion: vi.fn(),
  connection: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection }));
// Sin la caché de React: cada prueba vuelve a leer.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(f: T) => f,
}));
vi.mock("./sesion", () => ({ requerirTrabajador, requerirAdministrador: vi.fn() }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import { leerCarteraDelTrabajador, listarMisClientes } from "./area-trabajador";

type Respuesta = { data: unknown; error: unknown };

/** Cliente de Supabase falso: la tabla responde lo que se le diga y se anotan las llamadas. */
function clienteFalso(respuesta: Respuesta) {
  const llamadas: { tabla: string; metodo: string; args: unknown[] }[] = [];
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      const resultado = {
        count: Array.isArray(respuesta.data) ? respuesta.data.length : null,
        ...respuesta,
      };
      const consulta: Record<string, unknown> = {};
      for (const metodo of ["select", "eq", "order", "range", "returns"]) {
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

// El ejemplo del responsable ya renovado: ciclo 2 de 300.000 al 20 % (dueño 10 %), total 360.000 en
// 4 cuotas de 90.000; del trabajador 30.000 + 15.000 arrastrados = 45.000. PostgREST puede dar los
// bigint como texto. Lleva cuotas y abonos del ciclo 1, que no cuentan.
const RENOVADO = {
  id: "00000000-0000-4000-9000-000000000b01",
  ciclo: 2,
  interes: "60000",
  interes_dueno: "30000",
  interes_trabajador_arrastrado: "15000",
  cliente: { nombre: "Ana", telefono: "3000000000", barrio: "Centro" },
  cuotas: [
    ...[1, 2, 3, 4].map((numero) => ({ ciclo: 1, numero, vence: "2026-11-20", valor: "90000" })),
    ...[1, 2, 3, 4].map((numero) => ({ ciclo: 2, numero, vence: "2027-01-10", valor: "90000" })),
  ],
  abonos: [
    { ciclo: 1, valor: "180000", fecha: "2026-11-25" },
    { ciclo: 2, valor: "180000", fecha: "2026-12-12" },
  ],
};

beforeEach(() => {
  requerirTrabajador.mockReset();
  requerirTrabajador.mockResolvedValue({ id: "t1" });
  supabaseConSesion.mockReset();
  connection.mockReset();
});

describe("R-16 · T-24: leerCarteraDelTrabajador con interés arrastrado", () => {
  it("R-15: su ganancia del préstamo renovado incluye los 15.000 arrastrados (45.000)", async () => {
    clienteFalso({ data: [RENOVADO], error: null });
    const { cartera } = await leerCarteraDelTrabajador();
    expect(cartera.ganancia).toBe(45_000);
    // Del dueño floor(180.000 × 315.000 / 360.000) = 157.500; del trabajador 22.500.
    expect(cartera.gananciaCobrada).toBe(22_500);
    expect(cartera.porCobrar).toBe(180_000); // solo el ciclo vigente
  });

  it("R-16: pide la columna del arrastre y solo los préstamos activos", async () => {
    const llamadas = clienteFalso({ data: [RENOVADO], error: null });
    await leerCarteraDelTrabajador();
    const select = llamadas.find((l) => l.metodo === "select");
    expect(String(select?.args[0])).toContain("interes_trabajador_arrastrado");
    expect(llamadas.find((l) => l.metodo === "eq")?.args).toEqual(["estado", "activo"]);
    expect(requerirTrabajador).toHaveBeenCalled();
  });

  it("R-15: sin arrastre, su ganancia es interes − interes_dueno", async () => {
    clienteFalso({
      data: [{ ...RENOVADO, interes_trabajador_arrastrado: 0 }],
      error: null,
    });
    const { cartera } = await leerCarteraDelTrabajador();
    expect(cartera.ganancia).toBe(30_000);
    // Del dueño floor(180.000 × 330.000 / 360.000) = 165.000; del trabajador 15.000.
    expect(cartera.gananciaCobrada).toBe(15_000);
  });
});

describe("T-25: listarMisClientes", () => {
  it("R-16: solo los clientes que hoy son suyos, aunque RLS le deje ver los de sus préstamos viejos", async () => {
    requerirTrabajador.mockResolvedValue({ id: "u-1", nombre: "Ana", trabajadorId: "t-ana" });
    const llamadas = clienteFalso({
      data: [{ id: "c-1", nombre: "Uno", cedula: "1" }],
      error: null,
    });
    expect(await listarMisClientes()).toEqual([{ id: "c-1", nombre: "Uno", cedula: "1" }]);
    expect(llamadas).toContainEqual({
      tabla: "clientes",
      metodo: "eq",
      args: ["trabajador_id", "t-ana"],
    });
  });
});
