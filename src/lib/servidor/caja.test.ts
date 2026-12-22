// R-14 (probador T-12): capa de acceso de la caja con Supabase y la sesión simulados (sin base).
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import {
  cajaParaPrestar,
  FILAS_POR_PAGINA,
  leerDatosCierre,
  leerDeudasConTrabajadores,
  leerResumenCaja,
  leerTodas,
  listarMovimientos,
  listarPagos,
  registrarMovimiento,
  registrarPago,
} from "./caja";

type Respuesta = { data: unknown; error: unknown; count?: number | null };

/** Cliente de Supabase falso: cada tabla responde lo que se le diga y se anotan las llamadas. */
function clienteFalso(respuestas: Record<string, Respuesta>) {
  const llamadas: { tabla: string; metodo: string; args: unknown[] }[] = [];
  const cliente = {
    from(tabla: string) {
      const base = respuestas[tabla] ?? { data: null, error: { code: "falta" } };
      // Con count: "exact", PostgREST también dice cuántas filas hay en total.
      const resultado = {
        count: Array.isArray(base.data) ? base.data.length : null,
        ...base,
      };
      const consulta: Record<string, unknown> = {};
      for (const metodo of ["select", "order", "limit", "range", "returns", "insert"]) {
        consulta[metodo] = (...args: unknown[]) => {
          llamadas.push({ tabla, metodo, args });
          return consulta;
        };
      }
      consulta.then = (ok: (r: Respuesta) => unknown, mal: (e: unknown) => unknown) =>
        Promise.resolve(resultado).then(ok, mal);
      return consulta;
    },
  };
  supabaseConSesion.mockResolvedValue(cliente);
  return llamadas;
}

const CICLOS = [
  // PostgREST puede entregar bigint como texto: la capa los convierte a número.
  {
    prestamo_id: "a",
    estado: "activo",
    ciclo: 1,
    total: "1300000",
    abonado: "130000",
    entregado: "1000000",
    en_caja: true,
    abonado_en_caja: "130000",
    trabajador_id: null,
    interes_trabajador: "0",
  },
  {
    prestamo_id: "x",
    estado: "anulado",
    ciclo: 1,
    total: 330000,
    abonado: 0,
    entregado: null,
    en_caja: true,
    abonado_en_caja: 0,
    trabajador_id: null,
    interes_trabajador: 0,
  },
];
const MOVIMIENTOS = [
  { tipo: "ingreso", valor: "2000000", fecha: "2026-11-05" },
  { tipo: "retiro", valor: 100000, fecha: "2026-11-01" },
];

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("R-14: leerResumenCaja (probador T-12)", () => {
  it("R-14: lee la vista y los movimientos y calcula el resumen con números", async () => {
    const llamadas = clienteFalso({
      ciclos_caja: { data: CICLOS, error: null },
      movimientos_caja: { data: MOVIMIENTOS, error: null },
      pagos_trabajadores: { data: [], error: null },
    });
    const r = await leerResumenCaja();
    expect(r).toMatchObject({
      ingresos: 2_000_000,
      retiros: 100_000,
      entregado: 1_000_000,
      cobrado: 130_000,
      disponible: 1_030_000,
      capitalEnCalle: 900_000,
      porCobrar: 1_170_000,
      prestamosActivos: 1,
    });
    expect([...new Set(llamadas.map((l) => l.tabla))].sort()).toEqual([
      "ciclos_caja",
      "movimientos_caja",
      "pagos_trabajadores",
    ]);
  });

  it("R-12: exige el administrador antes de leer", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(leerResumenCaja()).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-14: una falla al leer la vista o los movimientos no da cifras falsas", async () => {
    clienteFalso({
      ciclos_caja: { data: null, error: { code: "42501" } },
      movimientos_caja: { data: MOVIMIENTOS, error: null },
    });
    await expect(leerResumenCaja()).rejects.toThrow("No se pudieron leer los préstamos de la caja");
    clienteFalso({
      ciclos_caja: { data: CICLOS, error: null },
      movimientos_caja: { data: null, error: { code: "42501" } },
    });
    await expect(leerResumenCaja()).rejects.toThrow("No se pudieron leer los movimientos de caja");
  });
});

describe("R-14: cajaParaPrestar, el aviso no impide prestar (probador T-12, T-27)", () => {
  it("R-14: devuelve lo disponible y el día del primer ingreso (un retiro no abre la caja)", async () => {
    clienteFalso({
      ciclos_caja: { data: CICLOS, error: null },
      movimientos_caja: { data: MOVIMIENTOS, error: null },
      pagos_trabajadores: { data: [], error: null },
    });
    expect(await cajaParaPrestar()).toEqual({ disponible: 1_030_000, inicio: "2026-11-05" });
  });

  it("R-14: si la caja no se puede leer o calcular devuelve null y lo anota sin datos", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({
      ciclos_caja: { data: null, error: { code: "XX000", message: "secreto" } },
      movimientos_caja: { data: [], error: null },
    });
    expect(await cajaParaPrestar()).toBeNull();
    // Un ciclo activo sin dinero entregado: resumenCaja lanza ErrorCaja.
    clienteFalso({
      ciclos_caja: { data: [{ ...CICLOS[0], entregado: null }], error: null },
      movimientos_caja: { data: [], error: null },
    });
    expect(await cajaParaPrestar()).toBeNull();
    expect(consola).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(consola.mock.calls)).not.toContain("secreto");
  });

  it("R-12: el redirect de Next (sin sesión) no se convierte en null", async () => {
    requerirAdministrador.mockImplementationOnce(() => redirect("/"));
    await expect(cajaParaPrestar()).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
  });
});

describe("R-14: listarMovimientos y registrarMovimiento (probador T-12)", () => {
  it("R-14: lista los más recientes primero, con el límite y los montos como número", async () => {
    const llamadas = clienteFalso({
      movimientos_caja: {
        data: [{ id: "1", tipo: "ingreso", valor: "5000000", fecha: "2026-12-01", nota: null }],
        error: null,
      },
    });
    expect(await listarMovimientos(10)).toEqual([
      { id: "1", tipo: "ingreso", valor: 5_000_000, fecha: "2026-12-01", nota: null },
    ]);
    expect(llamadas.filter((l) => l.metodo === "order").map((l) => l.args)).toEqual([
      ["fecha", { ascending: false }],
      ["creado_en", { ascending: false }],
    ]);
    expect(llamadas.find((l) => l.metodo === "limit")?.args).toEqual([10]);
  });

  it("R-14: una falla al listar se informa", async () => {
    clienteFalso({ movimientos_caja: { data: null, error: { code: "42501" } } });
    await expect(listarMovimientos()).rejects.toThrow(
      "No se pudieron leer los movimientos de caja",
    );
  });

  it("R-14: guarda el movimiento tal cual y no manda autor (lo pone la base)", async () => {
    const llamadas = clienteFalso({ movimientos_caja: { data: null, error: null } });
    const movimiento = { tipo: "ingreso" as const, valor: 1000, fecha: "2026-12-01", nota: null };
    expect(await registrarMovimiento(movimiento)).toEqual({ ok: true });
    expect(llamadas).toEqual([{ tabla: "movimientos_caja", metodo: "insert", args: [movimiento] }]);
  });

  it("R-14: si la base rechaza, devuelve ok: false y solo anota el código", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({
      movimientos_caja: { data: null, error: { code: "23514", message: "detalle" } },
    });
    expect(
      await registrarMovimiento({ tipo: "retiro", valor: 1, fecha: "2026-12-01", nota: null }),
    ).toEqual({ ok: false });
    expect(consola).toHaveBeenCalledWith("Caja: falla al guardar el movimiento", "23514");
  });

  it("R-12: sin administrador no lista", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(listarMovimientos()).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no guarda", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(
      registrarMovimiento({ tipo: "retiro", valor: 1, fecha: "2026-12-01", nota: null }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});

describe("R-14: leerTodas, lectura por páginas (revisor T-12)", () => {
  /** Servidor falso con `total` filas que corta cada respuesta en `tope` (como max_rows). */
  function servidor(total: number, tope: number) {
    const filas = Array.from({ length: total }, (_, i) => i);
    const pedidos: [number, number][] = [];
    const pedir = async (desde: number, hasta: number) => {
      pedidos.push([desde, hasta]);
      return {
        data: filas.slice(desde, Math.min(hasta + 1, desde + tope)),
        error: null,
        count: total,
      };
    };
    return { pedir, pedidos };
  }

  it("R-14: con más de 1000 filas las lee todas, sin repetir ni saltar", async () => {
    const { pedir, pedidos } = servidor(2_500, FILAS_POR_PAGINA);
    const filas = await leerTodas(pedir, "x");
    expect(filas).toHaveLength(2_500);
    expect(filas.every((f, i) => f === i)).toBe(true);
    expect(pedidos).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("R-14: si el servidor corta en menos filas que la página, sigue pidiendo hasta tenerlas", async () => {
    const { pedir } = servidor(1_200, 500);
    const filas = await leerTodas(pedir, "x");
    expect(filas).toHaveLength(1_200);
    expect(new Set(filas).size).toBe(1_200);
  });

  it("R-14: exactamente 1000 o 0 filas se leen con un solo pedido", async () => {
    const mil = servidor(1_000, FILAS_POR_PAGINA);
    expect(await leerTodas(mil.pedir, "x")).toHaveLength(1_000);
    expect(mil.pedidos).toHaveLength(1);
    const cero = servidor(0, FILAS_POR_PAGINA);
    expect(await leerTodas(cero.pedir, "x")).toEqual([]);
    expect(cero.pedidos).toHaveLength(1);
  });

  it("R-14: una página vacía antes de completar el total falla en vez de dar totales cortados", async () => {
    const pedir = async (desde: number) => ({
      data: desde === 0 ? [1, 2] : [],
      error: null,
      count: 5,
    });
    await expect(leerTodas(pedir, "los movimientos")).rejects.toThrow(
      "Se leyeron 2 de 5 filas de los movimientos",
    );
  });

  it("R-14: un error de la base o un conteo que no llega fallan", async () => {
    await expect(
      leerTodas(async () => ({ data: null, error: { code: "x" }, count: null }), "los ciclos"),
    ).rejects.toThrow("No se pudieron leer los ciclos");
    await expect(
      leerTodas(async () => ({ data: [1], error: null, count: null }), "los ciclos"),
    ).rejects.toThrow("No se pudo contar los ciclos");
  });

  it("R-14: leerResumenCaja pide con conteo exacto, orden fijo y por rangos", async () => {
    const llamadas = clienteFalso({
      ciclos_caja: { data: [], error: null },
      movimientos_caja: { data: [], error: null },
      pagos_trabajadores: { data: [], error: null },
    });
    await leerResumenCaja();
    const de = (tabla: string, metodo: string) =>
      llamadas.filter((l) => l.tabla === tabla && l.metodo === metodo).map((l) => l.args);
    expect(de("ciclos_caja", "select")[0][1]).toEqual({ count: "exact" });
    expect(de("ciclos_caja", "order")).toEqual([["prestamo_id"], ["ciclo"]]);
    expect(de("ciclos_caja", "range")).toEqual([[0, 999]]);
    expect(de("movimientos_caja", "select")[0][1]).toEqual({ count: "exact" });
    expect(de("movimientos_caja", "order")).toEqual([["id"]]);
    expect(de("pagos_trabajadores", "select")[0][1]).toEqual({ count: "exact" });
    expect(de("pagos_trabajadores", "order")).toEqual([["id"]]);
  });
});

// R-18 (T-17): pagos a trabajadores, deuda y datos de los cierres.
const CICLO_TRABAJADOR = {
  prestamo_id: "b",
  estado: "activo",
  ciclo: 1,
  total: "120000",
  abonado: "60000",
  entregado: "100000",
  en_caja: true,
  abonado_en_caja: "60000",
  trabajador_id: "t1",
  interes_trabajador: "10000",
  desembolso: "2026-12-03",
};

/** El mismo ciclo con el préstamo ya pagado (desde T-23, abierto o pagado, su parte es deuda con el trabajador). */
const CERRADO = { ...CICLO_TRABAJADOR, estado: "pagado" };

describe("R-18: pagos a trabajadores en la caja", () => {
  it("R-18: la caja resta los pagos y separa la deuda con los trabajadores", async () => {
    clienteFalso({
      ciclos_caja: { data: [CERRADO], error: null },
      movimientos_caja: { data: [{ tipo: "ingreso", valor: "500000" }], error: null },
      pagos_trabajadores: {
        data: [{ trabajador_id: "t1", valor: "2000", fecha: "2026-12-09" }],
        error: null,
      },
    });
    const r = await leerResumenCaja();
    // Abono de 60.000: 55.000 tuyos y 5.000 del trabajador (se le debe desde el abono: T-23); se le pagaron 2.000.
    expect(r).toMatchObject({
      efectivo: 458_000,
      deudaTrabajadores: 3_000,
      disponible: 455_000,
      pagadoTrabajadores: 2_000,
    });
  });

  it("R-18: si no se pueden leer los pagos no hay cifras", async () => {
    clienteFalso({
      ciclos_caja: { data: [], error: null },
      movimientos_caja: { data: [], error: null },
      pagos_trabajadores: { data: null, error: { code: "42501" } },
    });
    await expect(leerResumenCaja()).rejects.toThrow("No se pudieron leer los pagos a trabajadores");
  });

  it("R-18: deuda por trabajador", async () => {
    clienteFalso({
      ciclos_caja: { data: [CERRADO], error: null },
      pagos_trabajadores: {
        data: [{ trabajador_id: "t1", valor: 1000, fecha: "2026-12-09" }],
        error: null,
      },
    });
    expect([...(await leerDeudasConTrabajadores())]).toEqual([["t1", 4_000]]);
  });

  it("R-18: datos del cierre: fechas, montos como número y apertura en el primer ingreso", async () => {
    const llamadas = clienteFalso({
      ciclos_caja: { data: [CICLO_TRABAJADOR], error: null },
      abonos: {
        data: [{ prestamo_id: "b", ciclo: "1", valor: "60000", fecha: "2026-12-08" }],
        error: null,
      },
      movimientos_caja: {
        data: [
          { tipo: "retiro", valor: "1000", fecha: "2026-11-01" },
          { tipo: "ingreso", valor: "500000", fecha: "2026-12-02" },
          { tipo: "ingreso", valor: "1000", fecha: "2026-12-01" },
        ],
        error: null,
      },
      pagos_trabajadores: { data: [], error: null },
    });
    const d = await leerDatosCierre();
    expect(d.inicioCaja).toBe("2026-12-01");
    expect(d.ciclos[0]).toMatchObject({
      desembolso: "2026-12-03",
      total: 120_000,
      trabajadorId: "t1",
    });
    expect(d.abonos).toEqual([{ prestamoId: "b", ciclo: 1, valor: 60_000, fecha: "2026-12-08" }]);
    expect(d.movimientos[1]).toEqual({ tipo: "ingreso", valor: 500_000, fecha: "2026-12-02" });
    const de = (tabla: string, metodo: string) =>
      llamadas.filter((l) => l.tabla === tabla && l.metodo === metodo).map((l) => l.args);
    expect(de("abonos", "select")[0][1]).toEqual({ count: "exact" });
    expect(de("abonos", "order")).toEqual([["id"]]);
  });

  it("R-18: sin ingresos la caja no ha abierto", async () => {
    clienteFalso({
      ciclos_caja: { data: [], error: null },
      abonos: { data: [], error: null },
      movimientos_caja: { data: [{ tipo: "retiro", valor: 1, fecha: "2026-12-01" }], error: null },
      pagos_trabajadores: { data: [], error: null },
    });
    expect((await leerDatosCierre()).inicioCaja).toBeNull();
  });

  it("R-18: si no se pueden leer los abonos el cierre falla", async () => {
    clienteFalso({
      ciclos_caja: { data: [], error: null },
      abonos: { data: null, error: { code: "42501" } },
      movimientos_caja: { data: [], error: null },
      pagos_trabajadores: { data: [], error: null },
    });
    await expect(leerDatosCierre()).rejects.toThrow("No se pudieron leer los abonos");
  });

  it("R-18: lista los pagos con el nombre del trabajador y los montos como número", async () => {
    clienteFalso({
      pagos_trabajadores: {
        data: [
          {
            id: "p1",
            trabajador_id: "t1",
            valor: "5000",
            fecha: "2026-12-09",
            nota: null,
            trabajadores: { nombre: "Pedro" },
          },
          {
            id: "p2",
            trabajador_id: "t2",
            valor: 1,
            fecha: "2026-12-08",
            nota: "x",
            trabajadores: null,
          },
        ],
        error: null,
      },
    });
    expect(await listarPagos()).toEqual([
      {
        id: "p1",
        trabajadorId: "t1",
        nombre: "Pedro",
        valor: 5_000,
        fecha: "2026-12-09",
        nota: null,
      },
      {
        id: "p2",
        trabajadorId: "t2",
        nombre: "Trabajador",
        valor: 1,
        fecha: "2026-12-08",
        nota: "x",
      },
    ]);
  });

  it("R-18: guarda el pago sin autor (lo pone la base) y una falla solo anota el código", async () => {
    const llamadas = clienteFalso({ pagos_trabajadores: { data: null, error: null } });
    const pago = { trabajadorId: "t1", valor: 5_000, fecha: "2026-12-09", nota: null };
    expect(await registrarPago(pago)).toEqual({ ok: true });
    expect(llamadas.find((l) => l.metodo === "insert")?.args[0]).toEqual({
      trabajador_id: "t1",
      valor: 5_000,
      fecha: "2026-12-09",
      nota: null,
    });
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({
      pagos_trabajadores: { data: null, error: { code: "23503", message: "detalle" } },
    });
    expect(await registrarPago(pago)).toEqual({ ok: false });
    expect(consola).toHaveBeenCalledWith("Caja: falla al guardar el pago al trabajador", "23503");
  });

  it("R-12: sin administrador no lee ni guarda pagos", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(leerDatosCierre()).rejects.toThrow("NEXT_REDIRECT");
    await expect(leerDeudasConTrabajadores()).rejects.toThrow("NEXT_REDIRECT");
    await expect(listarPagos()).rejects.toThrow("NEXT_REDIRECT");
    await expect(
      registrarPago({ trabajadorId: "t1", valor: 1, fecha: "2026-12-09", nota: null }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});

describe("R-18: capa de acceso de pagos y cierres, bordes (probador T-17)", () => {
  it("R-18: listarPagos pide los más recientes primero (fecha y hora de registro) con el límite", async () => {
    const llamadas = clienteFalso({ pagos_trabajadores: { data: [], error: null } });
    expect(await listarPagos(7)).toEqual([]);
    const de = (metodo: string) => llamadas.filter((l) => l.metodo === metodo).map((l) => l.args);
    expect(de("order")).toEqual([
      ["fecha", { ascending: false }],
      ["creado_en", { ascending: false }],
    ]);
    expect(de("limit")).toEqual([[7]]);
  });

  it("R-18: si no se pueden listar los pagos, la falla sube", async () => {
    clienteFalso({ pagos_trabajadores: { data: null, error: { code: "42501" } } });
    await expect(listarPagos()).rejects.toThrow("No se pudieron leer los pagos a trabajadores");
  });

  it("R-18: datos del cierre: ciclo sin fecha queda en null y los pagos llegan con su fecha y en número", async () => {
    clienteFalso({
      ciclos_caja: {
        data: [{ ...CICLO_TRABAJADOR, desembolso: null, en_caja: false }],
        error: null,
      },
      abonos: { data: [], error: null },
      movimientos_caja: { data: [{ tipo: "ingreso", valor: 1, fecha: "2026-12-01" }], error: null },
      pagos_trabajadores: {
        data: [{ trabajador_id: "t1", valor: "2500", fecha: "2026-12-09" }],
        error: null,
      },
    });
    const d = await leerDatosCierre();
    expect(d.ciclos[0].desembolso).toBeNull();
    expect(d.ciclos[0].enCaja).toBe(false);
    expect(d.pagos).toEqual([{ trabajadorId: "t1", valor: 2_500, fecha: "2026-12-09" }]);
  });

  it("R-18: la deuda leída descuenta los pagos de cada trabajador y no cuenta los anulados", async () => {
    clienteFalso({
      ciclos_caja: {
        data: [
          CERRADO,
          { ...CICLO_TRABAJADOR, prestamo_id: "z", estado: "anulado", trabajador_id: "t2" },
        ],
        error: null,
      },
      pagos_trabajadores: {
        data: [
          { trabajador_id: "t1", valor: "1000", fecha: "2026-12-09" },
          { trabajador_id: "t1", valor: "500", fecha: "2026-12-10" },
        ],
        error: null,
      },
    });
    expect([...(await leerDeudasConTrabajadores())]).toEqual([["t1", 3_500]]);
  });
});

describe("R-14: cajaParaPrestar, día de inicio de la caja (probador T-27)", () => {
  it("R-14: sin ingresos (solo retiros o nada) el inicio es null", async () => {
    clienteFalso({
      ciclos_caja: { data: [], error: null },
      movimientos_caja: {
        data: [{ tipo: "retiro", valor: 50_000, fecha: "2026-11-01" }],
        error: null,
      },
      pagos_trabajadores: { data: [], error: null },
    });
    expect(await cajaParaPrestar()).toEqual({ disponible: -50_000, inicio: null });
    clienteFalso({
      ciclos_caja: { data: [], error: null },
      movimientos_caja: { data: [], error: null },
      pagos_trabajadores: { data: [], error: null },
    });
    expect(await cajaParaPrestar()).toEqual({ disponible: 0, inicio: null });
  });

  it("R-14: con varios ingresos en desorden el inicio es el más antiguo", async () => {
    clienteFalso({
      ciclos_caja: { data: [], error: null },
      movimientos_caja: {
        data: [
          { tipo: "ingreso", valor: "300000", fecha: "2026-12-10" },
          { tipo: "ingreso", valor: "200000", fecha: "2026-12-02" },
          { tipo: "retiro", valor: "1000", fecha: "2026-11-15" },
        ],
        error: null,
      },
      pagos_trabajadores: { data: [], error: null },
    });
    expect(await cajaParaPrestar()).toEqual({ disponible: 499_000, inicio: "2026-12-02" });
  });
});
