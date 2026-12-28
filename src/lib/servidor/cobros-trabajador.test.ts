// R-16, R-04 (T-14b): la capa de acceso de los pagos del trabajador traduce los errores de la base a
// lo que muestra la pantalla y arma el saldo y el aviso de cada pago pendiente. Supabase y la sesión
// simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, requerirTrabajador, supabaseConSesion, connection } = vi.hoisted(
  () => ({
    requerirAdministrador: vi.fn(),
    requerirTrabajador: vi.fn(),
    supabaseConSesion: vi.fn(),
    connection: vi.fn(),
  }),
);
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection }));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: <T>(f: T) => f,
}));
vi.mock("./sesion", () => ({ requerirAdministrador, requerirTrabajador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import {
  aprobarCobro,
  leerCuadres,
  leerMiCuadre,
  leerPrestamosParaCobrar,
  listarCobrosPendientes,
  rechazarCobro,
  registrarCobro,
} from "./cobros-trabajador";

const COBRO = "00000000-0000-4000-e000-0000000e14b0";
const PRESTAMO = "00000000-0000-4000-d000-0000000e0001";
const TRABAJADOR = "00000000-0000-4000-b000-0000000e0001";

type Respuesta = { data: unknown; error: unknown };

/** Cliente falso: cada tabla responde lo suyo; insert y rpc devuelven `escritura`. */
function clienteFalso(
  tablas: Record<string, Respuesta>,
  escritura: Respuesta = { data: null, error: null },
) {
  const insertados: unknown[] = [];
  const llamadas: { fn: string; args: unknown }[] = [];
  supabaseConSesion.mockResolvedValue({
    from(tabla: string) {
      const r = tablas[tabla] ?? { data: [], error: null };
      const resultado = { count: Array.isArray(r.data) ? r.data.length : null, ...r };
      const consulta: Record<string, unknown> = {};
      for (const m of ["select", "eq", "neq", "order", "range", "limit", "returns"]) {
        consulta[m] = () => consulta;
      }
      consulta.insert = (fila: unknown) => {
        insertados.push(fila);
        return Promise.resolve(escritura);
      };
      consulta.then = (ok: (x: unknown) => unknown, mal: (e: unknown) => unknown) =>
        Promise.resolve(resultado).then(ok, mal);
      return consulta;
    },
    rpc(fn: string, args: unknown) {
      llamadas.push({ fn, args });
      return Promise.resolve(escritura);
    },
  });
  return { insertados, llamadas };
}

beforeEach(() => {
  vi.restoreAllMocks();
  requerirAdministrador.mockReset();
  requerirTrabajador
    .mockReset()
    .mockResolvedValue({ id: "u", nombre: "Pedro", trabajadorId: TRABAJADOR });
  supabaseConSesion.mockReset();
});

const NUEVO = { prestamoId: PRESTAMO, valor: 50000, fecha: "2026-12-21", nota: null };

describe("registrarCobro", () => {
  it("R-16: guarda a nombre del trabajador de la sesión (no del navegador)", async () => {
    const { insertados } = clienteFalso({});
    expect(await registrarCobro(NUEVO)).toEqual({ ok: true });
    expect(insertados).toEqual([
      {
        trabajador_id: TRABAJADOR,
        prestamo_id: PRESTAMO,
        valor: 50000,
        fecha: "2026-12-21",
        nota: null,
      },
    ]);
  });

  it("R-16: PR001 (tope, fecha, no activo) llega con el mensaje de la base", async () => {
    clienteFalso(
      {},
      {
        data: null,
        error: { code: "PR001", message: "El pago pasa del saldo del préstamo ($70.000)." },
      },
    );
    expect(await registrarCobro(NUEVO)).toEqual({
      ok: false,
      motivo: "falla",
      mensaje: "El pago pasa del saldo del préstamo ($70.000).",
    });
  });

  it("R-16: 42501 (préstamo ajeno o trabajador inactivo) es 'prestamo-no-disponible'", async () => {
    clienteFalso({}, { data: null, error: { code: "42501", message: "x" } });
    expect(await registrarCobro(NUEVO)).toEqual({ ok: false, motivo: "prestamo-no-disponible" });
  });

  it("otros errores no muestran el mensaje de la base", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({}, { data: null, error: { code: "XX000", message: "detalle interno" } });
    expect(await registrarCobro(NUEVO)).toEqual({ ok: false, motivo: "falla" });
  });
});

describe("aprobarCobro y rechazarCobro", () => {
  it("R-16: llaman a las funciones de la base con el id", async () => {
    const { llamadas } = clienteFalso({});
    expect(await aprobarCobro(COBRO)).toEqual({ ok: true });
    expect(await rechazarCobro(COBRO, "Fueron 60.000")).toEqual({ ok: true });
    expect(llamadas).toEqual([
      { fn: "aprobar_cobro_trabajador", args: { p_cobro_id: COBRO } },
      { fn: "rechazar_cobro_trabajador", args: { p_cobro_id: COBRO, p_motivo: "Fueron 60.000" } },
    ]);
    expect(requerirAdministrador).toHaveBeenCalledTimes(2);
  });

  it("R-16: 55000 y P0002 son 'ya-resuelto' (doble aprobación)", async () => {
    clienteFalso({}, { data: null, error: { code: "55000", message: "x" } });
    expect(await aprobarCobro(COBRO)).toEqual({ ok: false, motivo: "ya-resuelto" });
    clienteFalso({}, { data: null, error: { code: "P0002", message: "x" } });
    expect(await rechazarCobro(COBRO, "m")).toEqual({ ok: false, motivo: "ya-resuelto" });
  });

  it("R-16: PR001 (el préstamo cambió) llega con el mensaje claro de la base", async () => {
    const mensaje = "El préstamo se renovó después de este pago: no se puede aprobar.";
    clienteFalso({}, { data: null, error: { code: "PR001", message: mensaje } });
    expect(await aprobarCobro(COBRO)).toEqual({ ok: false, motivo: "falla", mensaje });
  });
});

describe("leerPrestamosParaCobrar", () => {
  it("R-16: el tope descuenta solo lo pendiente del ciclo vigente de cada préstamo", async () => {
    clienteFalso({
      prestamos: {
        data: [
          {
            id: PRESTAMO,
            ciclo: 2,
            desembolso: "2026-12-02",
            cliente: { nombre: "Ana", barrio: "Centro" },
            cuotas: [
              { ciclo: 1, valor: 999 },
              { ciclo: 2, valor: "60000" },
              { ciclo: 2, valor: 60000 },
            ],
            abonos: [
              { ciclo: 1, valor: 999 },
              { ciclo: 2, valor: 20000 },
            ],
          },
        ],
        error: null,
      },
      cobros_trabajador: {
        data: [
          { prestamo_id: PRESTAMO, ciclo: 2, valor: 30000 },
          { prestamo_id: PRESTAMO, ciclo: 1, valor: 5000 },
          { prestamo_id: "otro", ciclo: 2, valor: 7000 },
        ],
        error: null,
      },
    });
    const { opciones } = await leerPrestamosParaCobrar();
    expect(opciones).toEqual([
      {
        id: PRESTAMO,
        cliente: "Ana",
        barrio: "Centro",
        desembolso: "2026-12-02",
        saldo: 100000,
        pendiente: 30000,
        tope: 70000,
      },
    ]);
  });
});

describe("listarCobrosPendientes", () => {
  it("R-16: da el saldo de hoy del préstamo y avisa si ya no se puede aprobar", async () => {
    const fila = (id: string, ciclo: number, estadoPrestamo: string, cicloPrestamo: number) => ({
      id,
      trabajador_id: TRABAJADOR,
      trabajador: { nombre: "Pedro" },
      prestamo_id: PRESTAMO,
      ciclo,
      valor: "60000",
      fecha: "2026-12-21",
      nota: null,
      creado_en: "2026-12-22T01:00:00Z",
      prestamo: {
        estado: estadoPrestamo,
        ciclo: cicloPrestamo,
        cliente: { nombre: "Ana", cedula: "123" },
        cuotas: [{ ciclo: cicloPrestamo, valor: 120000 }],
        abonos: [{ ciclo: cicloPrestamo, valor: 50000 }],
      },
    });
    clienteFalso({
      cobros_trabajador: {
        data: [fila("a", 1, "activo", 1), fila("b", 1, "activo", 2)],
        error: null,
      },
    });
    const [a, b] = await listarCobrosPendientes();
    expect(a).toMatchObject({ valor: 60000, saldo: 70000, aviso: null, registrado: "2026-12-21" });
    expect(b.aviso).toMatch(/se renovó/);
    expect(requerirAdministrador).toHaveBeenCalled();
  });
});

describe("probador T-14b: avisos y cuadre", () => {
  const fila = (
    id: string,
    valor: number,
    prestamo: { estado: string; ciclo: number; abonado: number } | null,
  ) => ({
    id,
    trabajador_id: TRABAJADOR,
    trabajador: { nombre: "Pedro" },
    prestamo_id: PRESTAMO,
    ciclo: 1,
    valor,
    fecha: "2026-12-21",
    nota: null,
    creado_en: "2026-12-22T01:00:00Z",
    prestamo: prestamo && {
      estado: prestamo.estado,
      ciclo: prestamo.ciclo,
      cliente: { nombre: "Ana", cedula: "123" },
      cuotas: [{ ciclo: prestamo.ciclo, valor: 120000 }],
      abonos: [{ ciclo: prestamo.ciclo, valor: prestamo.abonado }],
    },
  });

  it("R-16: avisa si el préstamo se pagó antes, si el saldo bajó o si no se ve; igual al saldo no", async () => {
    clienteFalso({
      cobros_trabajador: {
        data: [
          fila("pagado", 60000, { estado: "pagado", ciclo: 1, abonado: 120000 }),
          fila("menor", 60000, { estado: "activo", ciclo: 1, abonado: 70000 }),
          fila("justo", 50000, { estado: "activo", ciclo: 1, abonado: 70000 }),
          fila("sin", 60000, null),
        ],
        error: null,
      },
    });
    const [pagado, menor, justo, sin] = await listarCobrosPendientes();
    expect(pagado.aviso).toMatch(/ya no está activo/);
    expect(menor).toMatchObject({ saldo: 50000 });
    expect(menor.aviso).toMatch(/saldo del préstamo ahora es/);
    expect(justo.aviso).toBeNull();
    expect(sin).toMatchObject({ saldo: 0, aviso: "No se pudo leer el préstamo de este pago." });
  });

  it("R-16: el trabajador recibe solo su cuadre (vacío si no tiene pagos)", async () => {
    clienteFalso({
      cuadre_cobros: {
        data: [{ trabajador_id: "otro", estado: "aprobado", cantidad: 1, valor: "90000" }],
        error: null,
      },
    });
    expect(await leerMiCuadre()).toMatchObject({ cobrado: 0, aprobado: 0 });
    clienteFalso({
      cuadre_cobros: {
        data: [
          { trabajador_id: TRABAJADOR, estado: "aprobado", cantidad: 1, valor: "50000" },
          { trabajador_id: TRABAJADOR, estado: "pendiente", cantidad: 2, valor: "70000" },
          { trabajador_id: TRABAJADOR, estado: "rechazado", cantidad: 1, valor: "70000" },
        ],
        error: null,
      },
    });
    expect(await leerMiCuadre()).toMatchObject({
      cobrado: 120000,
      aprobado: 50000,
      pendiente: 70000,
      rechazado: 70000,
    });
  });

  it("R-16: el cuadre del administrador exige administrador y falla si la base falla", async () => {
    clienteFalso({ cuadre_cobros: { data: null, error: { code: "XX000", message: "x" } } });
    await expect(leerCuadres()).rejects.toThrow("No se pudo leer el cuadre de los pagos");
    expect(requerirAdministrador).toHaveBeenCalled();
  });
});
