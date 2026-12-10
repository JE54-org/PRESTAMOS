// R-09 (T-15): capa de acceso del panel con Supabase, la sesión y la hora simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion, connection } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
  connection: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection }));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import { resumenPanel } from "@/lib/panel";
import { aPrestamoPanel, leerResumenPanel } from "./panel";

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

const CLIENTE = { id: "c1", nombre: "Ana Prueba", telefono: "3000000001", barrio: "Centro" };

// Préstamo renovado: el ciclo 1 es historial; el vigente es el 2 (2 cuotas de 165.000).
// PostgREST puede dar los bigint como texto: se convierten a número.
const FILA = {
  id: "p1",
  ciclo: 2,
  cliente: CLIENTE,
  cuotas: [
    { ciclo: 1, numero: 1, vence: "2026-11-01", valor: 330000 },
    { ciclo: 2, numero: 1, vence: "2026-12-08", valor: "165000" },
    { ciclo: 2, numero: 2, vence: "2026-12-15", valor: 165000 },
  ],
  abonos: [
    { ciclo: 1, valor: 160000, fecha: "2026-10-20" },
    { ciclo: 2, valor: "65000", fecha: "2026-12-08" },
  ],
};

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  connection.mockReset();
  vi.useFakeTimers();
  // 16 de diciembre de 2026 a las 10:00 en Bogotá (15:00 UTC).
  vi.setSystemTime(new Date("2026-12-16T15:00:00Z"));
});

describe("T-15 · R-09: aPrestamoPanel", () => {
  it("toma solo el ciclo vigente y convierte los números", () => {
    expect(aPrestamoPanel(FILA)).toEqual({
      id: "p1",
      clienteId: "c1",
      cliente: { nombre: "Ana Prueba", telefono: "3000000001", barrio: "Centro" },
      cuotas: [
        { numero: 1, vence: "2026-12-08", valor: 165_000 },
        { numero: 2, vence: "2026-12-15", valor: 165_000 },
      ],
      abonos: [{ valor: 65_000, fecha: "2026-12-08" }],
    });
  });

  it("un préstamo sin cliente es un error de datos, no se ignora", () => {
    expect(() => aPrestamoPanel({ ...FILA, cliente: null })).toThrow("no tiene cliente");
  });
});

describe("T-15 · R-09: leerResumenPanel", () => {
  it("exige administrador, lee solo los activos por páginas y calcula a la fecha de Colombia", async () => {
    const llamadas = clienteFalso({ data: [FILA], error: null });
    const { hoy, resumen } = await leerResumenPanel();
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(connection).toHaveBeenCalled();
    expect(llamadas.every((l) => l.tabla === "prestamos")).toBe(true);
    expect(llamadas.find((l) => l.metodo === "eq")?.args).toEqual(["estado", "activo"]);
    expect(llamadas.find((l) => l.metodo === "range")?.args).toEqual([0, 999]);
    expect(hoy).toBe("2026-12-16");
    // Vencidas el 8 y el 15 (330.000) menos lo abonado en el ciclo 2 (65.000).
    expect(resumen.deudores).toEqual({
      clientesConSaldo: 1,
      clientesEnMora: 1,
      valorVencido: 265_000,
      prestamosActivos: 1,
    });
    expect(resumen.alertas.atrasados.map((a) => a.creditoId)).toEqual(["p1"]);
  });

  it("si la base falla, sube el error en vez de mostrar cifras en cero", async () => {
    clienteFalso({ data: null, error: { code: "x" } });
    await expect(leerResumenPanel()).rejects.toThrow("No se pudieron leer los préstamos activos");
  });

  it("sin administrador no lee la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    clienteFalso({ data: [], error: null });
    await expect(leerResumenPanel()).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});

describe("T-15 · R-09: bordes de la capa de acceso (probador)", () => {
  it("R-09: hoy es la fecha de Colombia, no la UTC (23:59 en Bogotá ya es mañana en UTC)", async () => {
    clienteFalso({ data: [FILA], error: null });
    // 17 de diciembre 04:59 UTC = 16 de diciembre 23:59 en Bogotá.
    vi.setSystemTime(new Date("2026-12-17T04:59:00Z"));
    expect((await leerResumenPanel()).hoy).toBe("2026-12-16");
    // 05:00 UTC = medianoche en Bogotá: ya es el 17.
    vi.setSystemTime(new Date("2026-12-17T05:00:00Z"));
    expect((await leerResumenPanel()).hoy).toBe("2026-12-17");
  });

  it("R-09: un renovado no usa la última cuota del ciclo viejo para «por terminar»", () => {
    // Ciclo 1 terminaba el 20 de diciembre (dentro de la ventana); el vigente (2) termina el 30 de enero.
    const fila = {
      ...FILA,
      cuotas: [
        { ciclo: 1, numero: 1, vence: "2026-12-20", valor: 330000 },
        { ciclo: 2, numero: 1, vence: "2027-01-30", valor: 330000 },
      ],
      abonos: [],
    };
    const p = aPrestamoPanel(fila);
    expect(p.cuotas).toEqual([{ numero: 1, vence: "2027-01-30", valor: 330_000 }]);
    expect(resumenPanel([p], "2026-12-16").porTerminar).toEqual([]);
  });

  it("R-09: el ciclo puede llegar como texto y se compara como número", () => {
    const p = aPrestamoPanel({ ...FILA, ciclo: "2" as unknown as number });
    expect(p.cuotas.map((c) => c.vence)).toEqual(["2026-12-08", "2026-12-15"]);
    expect(p.abonos).toEqual([{ valor: 65_000, fecha: "2026-12-08" }]);
  });

  it("R-09: lee todas las páginas (más de 1000 préstamos activos) y los cuenta todos", async () => {
    const total = 1001;
    const filas = Array.from({ length: total }, (_, i) => ({
      ...FILA,
      id: `p${String(i).padStart(4, "0")}`,
      cliente: { ...CLIENTE, id: `c${i}` },
    }));
    const rangos: unknown[][] = [];
    supabaseConSesion.mockResolvedValue({
      from() {
        let desde = 0;
        let hasta = 0;
        const consulta: Record<string, unknown> = {};
        for (const metodo of ["select", "eq", "order", "returns"]) {
          consulta[metodo] = () => consulta;
        }
        consulta.range = (d: number, h: number) => {
          rangos.push([d, h]);
          desde = d;
          hasta = h;
          return consulta;
        };
        consulta.then = (ok: (r: unknown) => unknown) =>
          Promise.resolve({ data: filas.slice(desde, hasta + 1), error: null, count: total }).then(
            ok,
          );
        return consulta;
      },
    });
    const { resumen } = await leerResumenPanel();
    expect(rangos).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(resumen.deudores.prestamosActivos).toBe(total);
    expect(resumen.deudores.clientesConSaldo).toBe(total);
    expect(resumen.alertas.atrasados).toHaveLength(total);
  });
});
