// R-02, R-12, R-14 (T-33): capa de acceso para eliminar un crédito, con Supabase y la sesión simulados.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import { eliminarPrestamo, leerParaEliminar } from "./eliminar-prestamo";

const PRESTAMO = "00000000-0000-4000-9000-000000003301";
const VALIDO = {
  prestamoId: PRESTAMO,
  cicloVisto: 2,
  abonadoVisto: 80_000,
  pendienteVisto: 15_000,
  eventoVisto: 41,
  motivo: "Repetido",
};

const CICLO = {
  prestamo_id: PRESTAMO,
  estado: "activo",
  ciclo: 1,
  total: "120000",
  abonado: "70000",
  entregado: "100000",
  en_caja: true,
  abonado_en_caja: "70000",
  trabajador_id: null,
  interes_trabajador: "0",
  desembolso: "2026-12-01",
};
const PRESTAMOS = [
  {
    id: PRESTAMO,
    ciclo: 2,
    estado: "activo",
    abonos: [{ valor: "70000" }, { valor: "10000" }],
    cobros_trabajador: [
      { valor: "15000", estado: "pendiente" },
      { valor: "40000", estado: "aprobado" },
      { valor: "20000", estado: "rechazado" },
    ],
    solicitudes_cambio: [
      { tipo: "renovacion", estado: "pendiente" },
      { tipo: "anular_abono", estado: "rechazada" },
    ],
    eventos: [{ id: "9" }, { id: "41" }, { id: 12 }],
  },
];
const CICLOS = [
  CICLO,
  { ...CICLO, ciclo: 2, entregado: "50000", abonado: "10000", abonado_en_caja: "10000" },
];

/** Supabase falso: responde por tabla y anota los filtros `in`. */
function tablasFalsas(respuestas: Record<string, { data: unknown; error: unknown }>) {
  const filtros: [string, string, unknown][] = [];
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      const r = respuestas[tabla];
      const cadena = {
        select: () => cadena,
        in(columna: string, valores: unknown) {
          filtros.push([tabla, columna, valores]);
          return cadena;
        },
        order: () => cadena,
        range: () => cadena,
        returns: () =>
          Promise.resolve({ ...r, count: Array.isArray(r.data) ? r.data.length : null }),
      };
      return cadena;
    },
  });
  return filtros;
}

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("T-33: leerParaEliminar", () => {
  it("R-14: junta los ciclos de la caja, los abonos de todos los ciclos y los pagos por aprobar", async () => {
    const filtros = tablasFalsas({
      prestamos: { data: PRESTAMOS, error: null },
      ciclos_caja: { data: CICLOS, error: null },
    });
    expect(await leerParaEliminar([PRESTAMO])).toEqual({
      [PRESTAMO]: {
        ciclo: 2,
        abonado: 80_000,
        evento: 41,
        entregado: 150_000,
        caja: { vuelve: 150_000, sale: 80_000 },
        porAprobar: { cantidad: 1, valor: 15_000 },
        cambios: { renovaciones: 1, anulaciones: 0 },
      },
    });
    expect(filtros).toEqual([
      ["prestamos", "id", [PRESTAMO]],
      ["ciclos_caja", "prestamo_id", [PRESTAMO]],
    ]);
  });

  it("R-14: con dos créditos, cada uno muestra solo sus ciclos", async () => {
    const OTRO = "00000000-0000-4000-9000-000000003302";
    tablasFalsas({
      prestamos: { data: [...PRESTAMOS, { ...PRESTAMOS[0], id: OTRO }], error: null },
      ciclos_caja: {
        data: [
          ...CICLOS,
          { ...CICLO, prestamo_id: OTRO, entregado: "900000", abonado_en_caja: "0" },
        ],
        error: null,
      },
    });
    const r = await leerParaEliminar([PRESTAMO, OTRO]);
    expect(r?.[PRESTAMO]).toMatchObject({
      entregado: 150_000,
      caja: { vuelve: 150_000, sale: 80_000 },
    });
    expect(r?.[OTRO]).toMatchObject({ entregado: 900_000, caja: { vuelve: 900_000, sale: 0 } });
  });

  it("R-02: un crédito sin eventos ni pagos queda en 0; lo que se compara se lee antes que la caja", async () => {
    const filtros = tablasFalsas({
      prestamos: {
        data: [{ ...PRESTAMOS[0], eventos: [], cobros_trabajador: [] }],
        error: null,
      },
      ciclos_caja: { data: CICLOS, error: null },
    });
    expect((await leerParaEliminar([PRESTAMO]))?.[PRESTAMO]).toMatchObject({
      evento: 0,
      porAprobar: { cantidad: 0, valor: 0 },
    });
    expect(filtros.map(([tabla]) => tabla)).toEqual(["prestamos", "ciclos_caja"]);
  });

  it("R-02: sin préstamos no consulta la base", async () => {
    expect(await leerParaEliminar([])).toEqual({});
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });

  it("R-02: si falla una lectura devuelve null y registra sin el mensaje de la base", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const falla = { data: null, error: { code: "XX000", message: "detalle interno" } };
    tablasFalsas({ prestamos: falla, ciclos_caja: { data: CICLOS, error: null } });
    expect(await leerParaEliminar([PRESTAMO])).toBeNull();
    tablasFalsas({ prestamos: { data: PRESTAMOS, error: null }, ciclos_caja: falla });
    expect(await leerParaEliminar([PRESTAMO])).toBeNull();
    expect(registro).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(registro.mock.calls)).not.toContain("detalle interno");
  });

  it("R-12: sin administrador no lee nada", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(leerParaEliminar([PRESTAMO])).rejects.toThrow("NEXT_REDIRECT");
    expect(supabaseConSesion).not.toHaveBeenCalled();
  });
});

describe("T-33: eliminarPrestamo", () => {
  function rpcFalso(error: unknown) {
    const rpc = vi.fn().mockResolvedValue({ data: null, error });
    supabaseConSesion.mockResolvedValue({ rpc });
    return rpc;
  }

  it("R-02: llama a eliminar_prestamo con lo que se vio y el motivo", async () => {
    const rpc = rpcFalso(null);
    expect(await eliminarPrestamo(VALIDO)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("eliminar_prestamo", {
      p_prestamo_id: PRESTAMO,
      p_ciclo_visto: 2,
      p_abonado_visto: 80_000,
      p_pendiente_visto: 15_000,
      p_evento_visto: 41,
      p_motivo: "Repetido",
    });
  });

  it("R-02: PR001 trae el mensaje de la base; otro error no lo muestra", async () => {
    rpcFalso({ code: "PR001", message: "El crédito cambió mientras lo revisabas." });
    expect(await eliminarPrestamo(VALIDO)).toEqual({
      ok: false,
      mensaje: "El crédito cambió mientras lo revisabas.",
    });
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    rpcFalso({ code: "23503", message: "detalle interno" });
    expect(await eliminarPrestamo(VALIDO)).toEqual({ ok: false });
    expect(JSON.stringify(registro.mock.calls)).not.toContain("detalle interno");
  });

  it("R-12: sin administrador no llama a la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    const rpc = rpcFalso(null);
    await expect(eliminarPrestamo(VALIDO)).rejects.toThrow("NEXT_REDIRECT");
    expect(rpc).not.toHaveBeenCalled();
  });
});
