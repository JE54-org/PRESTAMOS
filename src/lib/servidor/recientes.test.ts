// T-32 · R-16: el trabajador ve todo lo pendiente y lo último que le respondieron, también los rechazos,
// aunque tenga muchos aprobados. Supabase falso que filtra, ordena y corta como la base.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { supabaseConSesion } = vi.hoisted(() => ({ supabaseConSesion: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("./sesion", () => ({
  requerirAdministrador: vi.fn(),
  requerirTrabajador: vi.fn().mockResolvedValue({ trabajadorId: "t" }),
}));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import { listarMisSolicitudes, SOLICITUDES_RECIENTES } from "./area-trabajador";
import { COBROS_RECIENTES, listarMisCobros } from "./cobros-trabajador";
import { pendientesYResueltas } from "./recientes";
import { CAMBIOS_RECIENTES, listarMisCambios } from "./solicitudes-cambio";

type Fila = Record<string, unknown>;

function baseFalsa(filas: Fila[]) {
  supabaseConSesion.mockResolvedValue({
    from() {
      let vistas = [...filas];
      let count = 0;
      const ordenes: [string, boolean][] = [];
      const consulta = {
        select: () => consulta,
        returns: () => consulta,
        in: () => ((vistas = []), consulta),
        eq: (c: string, v: unknown) => ((vistas = vistas.filter((f) => f[c] === v)), consulta),
        neq: (c: string, v: unknown) => ((vistas = vistas.filter((f) => f[c] !== v)), consulta),
        order(c: string, o?: { ascending: boolean }) {
          ordenes.push([c, o?.ascending ?? true]);
          vistas.sort((a, b) => {
            for (const [col, asc] of ordenes) {
              const d = String(a[col]).localeCompare(String(b[col]));
              if (d !== 0) return asc ? d : -d;
            }
            return 0;
          });
          return consulta;
        },
        limit: (n: number) => ((vistas = vistas.slice(0, n)), consulta),
        range(desde: number, hasta: number) {
          count = vistas.length;
          vistas = vistas.slice(desde, hasta + 1);
          return consulta;
        },
        then: (ok: (r: unknown) => unknown) =>
          Promise.resolve({ data: vistas, error: null, count }).then(ok),
      };
      return consulta;
    },
  });
}

const fecha = (dia: number) => new Date(Date.UTC(2026, 0, dia)).toISOString();

describe.each([
  ["créditos", listarMisSolicitudes, SOLICITUDES_RECIENTES, "aprobada", "rechazada"],
  ["pagos", listarMisCobros, COBROS_RECIENTES, "aprobado", "rechazado"],
  ["cambios", listarMisCambios, CAMBIOS_RECIENTES, "aprobada", "rechazada"],
])("T-32 · R-16: %s del trabajador", (_que, listar, limite, aprobada, rechazada) => {
  const fila = (id: string, estado: string, creado: number, resuelto: number | null): Fila => ({
    id,
    estado,
    tipo: "anular_abono",
    creado_en: fecha(creado),
    resuelto_en: resuelto && fecha(resuelto),
    motivo_rechazo: estado === rechazada ? "No es así" : null,
    abono_id: null,
    valor: 1,
  });
  // Más aprobadas y más pendientes que el límite; la rechazada se pidió de primera y se respondió de última.
  const aprobadas = Array.from({ length: limite + 5 }, (_, i) =>
    fila(`a${i}`, aprobada, 10 + i, 100 + i),
  );
  const pendientes = Array.from({ length: limite + 5 }, (_, i) =>
    fila(`p${i}`, "pendiente", 10 + i, null),
  );

  beforeEach(() => baseFalsa([...aprobadas, fila("r", rechazada, 1, 300), ...pendientes]));

  it("salen todas las pendientes y después las últimas respondidas, con el rechazo", async () => {
    const lista = await listar();
    expect(lista).toHaveLength(pendientes.length + limite);
    expect(lista.slice(0, pendientes.length).every((f) => f.estado === "pendiente")).toBe(true);
    expect(lista[pendientes.length]).toMatchObject({ id: "r", motivoRechazo: "No es así" });
    expect(lista[pendientes.length + 1].id).toBe(`a${limite + 4}`);
  });
});

describe("T-32: pendientesYResueltas", () => {
  it("si una se responde entre las dos lecturas, sale una vez y ya respondida", async () => {
    const r = await pendientesYResueltas(
      async () => ({ data: [{ id: "x", e: "p" }], error: null, count: 1 }),
      async () => ({ data: [{ id: "x", e: "r" }], error: null }),
      "tus pagos",
    );
    expect(r).toEqual([{ id: "x", e: "r" }]);
  });

  it("lee primero las pendientes: al revés, la que se responde entre las dos no saldría en ninguna", async () => {
    const orden: string[] = [];
    await pendientesYResueltas(
      async () => (orden.push("pendientes"), { data: [], error: null, count: 0 }),
      async () => (orden.push("resueltas"), { data: [], error: null }),
      "tus pagos",
    );
    expect(orden).toEqual(["pendientes", "resueltas"]);
  });

  it("si falla la segunda lectura, falla (no muestra la lista a medias)", async () => {
    await expect(
      pendientesYResueltas(
        async () => ({ data: [], error: null, count: 0 }),
        async () => ({ data: null, error: { code: "x" } }),
        "tus pagos",
      ),
    ).rejects.toThrow("No se pudieron leer tus pagos");
  });
});
