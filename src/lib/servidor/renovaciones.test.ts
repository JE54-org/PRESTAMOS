// R-06 (T-04): capa de acceso de las renovaciones, con Supabase y la sesión simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));
vi.mock("next/server", () => ({ connection: vi.fn() }));

import { validarRenovacion } from "@/lib/renovacion";
import {
  anularRenovacion,
  aPrestamoParaRenovar,
  corregirRenovacion,
  leerPrestamoParaRenovar,
  renovarPrestamo,
} from "./renovaciones";

type Respuesta = { data: unknown; error: unknown };

function clienteFalso(respuesta: Respuesta) {
  const llamadas: { funcion: string; args: Record<string, unknown> }[] = [];
  supabaseConSesion.mockResolvedValue({
    rpc(funcion: string, args: Record<string, unknown>) {
      llamadas.push({ funcion, args });
      return Promise.resolve(respuesta);
    },
  });
  return llamadas;
}

const ID = "00000000-0000-4000-9000-000000000801";

const FILA: Parameters<typeof aPrestamoParaRenovar>[0] = {
  id: ID,
  ciclo: 2,
  estado: "activo",
  meses: 1,
  frecuencia: "semanal" as const,
  tasa: 1000,
  tasa_dueno: null,
  interes: "20000",
  interes_dueno: "20000",
  interes_trabajador_arrastrado: "0",
  desembolso: "2026-12-10",
  cliente: { nombre: "Ana", cedula: "1", barrio: "Centro" },
  trabajador: null,
  cuotas: [
    { ciclo: 1, numero: 1, vence: "2026-11-01", valor: "330000" },
    { ciclo: 2, numero: 1, vence: "2026-12-17", valor: "110000" },
    { ciclo: 2, numero: 2, vence: "2026-12-24", valor: "110000" },
  ],
  abonos: [{ ciclo: 1, valor: "160000", fecha: "2026-11-01" }],
  eventos: [
    { id: 1, tipo: "creacion", datos: {} },
    { id: 5, tipo: "renovacion", datos: { ciclo: 2, desembolso: "2026-12-01", entregado: 1 } },
    {
      id: 9,
      tipo: "renovacion",
      datos: {
        ciclo: 2,
        desembolso: "2026-12-10",
        entregado: 30000,
        saldo_anterior: 170000,
        anterior: { ciclo: 1, desembolso: "2026-10-25" },
      },
    },
  ],
};

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("R-06: aPrestamoParaRenovar", () => {
  it("R-06: solo cuenta el ciclo vigente y ofrece deshacer su última renovación", () => {
    const p = aPrestamoParaRenovar(FILA);
    expect(p.saldo).toBe(220_000);
    expect(p.ciclo).toBe(2);
    expect(p.deshacer).toEqual({
      eventoId: 9,
      fecha: "2026-12-10",
      entregado: 30_000,
      saldoAnterior: 170_000,
      limite: { desde: "2026-11-01", motivo: "abono" },
      interesTrabajadorArrastrado: 0,
    });
  });

  it("R-06 (T-31): renovar se limita por el ciclo vigente; corregir, por el anterior", () => {
    const p = aPrestamoParaRenovar({ ...FILA, abonos: [], interes_trabajador_arrastrado: "15000" });
    expect(p.limite).toEqual({ desde: "2026-12-10", motivo: "desembolso" });
    expect(p.deshacer?.limite).toEqual({ desde: "2026-10-25", motivo: "desembolso" });
    expect(p.deshacer?.interesTrabajadorArrastrado).toBe(15_000);
    // El abono del ciclo 1 no limita renovar el ciclo 2; el del ciclo 2, sí.
    const conAbono = aPrestamoParaRenovar({
      ...FILA,
      abonos: [...FILA.abonos, { ciclo: 2, valor: "10000", fecha: "2026-12-11" }],
    });
    expect(conAbono.limite).toEqual({ desde: "2026-12-11", motivo: "abono" });
  });

  it("R-06 (T-31): en la tercera renovación, corregir se limita por el ciclo anterior, no por otros", () => {
    const p = aPrestamoParaRenovar({
      ...FILA,
      ciclo: 3,
      cuotas: FILA.cuotas.filter((c) => c.ciclo === 2).map((c) => ({ ...c, ciclo: 3 })),
      abonos: [
        { ciclo: 1, valor: "10000", fecha: "2026-12-09" },
        { ciclo: 2, valor: "10000", fecha: "2026-12-05" },
      ],
      eventos: [
        {
          id: 20,
          tipo: "renovacion",
          datos: {
            ciclo: 3,
            desembolso: "2026-12-10",
            entregado: 1,
            saldo_anterior: 1,
            anterior: { desembolso: "2026-12-01" },
          },
        },
      ],
    });
    expect(p.deshacer?.limite).toEqual({ desde: "2026-12-05", motivo: "abono" });
  });

  it("R-06: con abonos en el ciclo vigente ya no se ofrece deshacer", () => {
    const p = aPrestamoParaRenovar({
      ...FILA,
      abonos: [...FILA.abonos, { ciclo: 2, valor: "10000", fecha: "2026-12-11" }],
    });
    expect(p.saldo).toBe(210_000);
    expect(p.deshacer).toBeNull();
  });

  it("R-06: una renovación sin la copia del ciclo anterior no se ofrece deshacer", () => {
    const p = aPrestamoParaRenovar({ ...FILA, eventos: FILA.eventos.slice(0, 2) });
    expect(p.deshacer).toBeNull();
  });

  it("R-15: un préstamo del dueño no tiene interés del trabajador pendiente", () => {
    expect(aPrestamoParaRenovar(FILA).interesTrabajadorPendiente).toBe(0);
  });

  // T-24, el ejemplo del responsable: 300.000 al 20 % (dueño 10 %), total 360.000, del trabajador
  // 30.000; pagó 180.000 → le quedan 15.000 que pasan al préstamo nuevo.
  const DEL_TRABAJADOR: Parameters<typeof aPrestamoParaRenovar>[0] = {
    ...FILA,
    ciclo: 1,
    tasa: 2000,
    tasa_dueno: 1000,
    interes: 60000,
    interes_dueno: "30000",
    interes_trabajador_arrastrado: "0",
    trabajador: { id: "00000000-0000-4000-b000-000000000081", nombre: "Luis", activo: true },
    cuotas: [1, 2, 3, 4].map((numero) => ({
      ciclo: 1,
      numero,
      vence: "2026-12-20",
      valor: "90000",
    })),
    abonos: [{ ciclo: 1, valor: "180000", fecha: "2026-12-01" }],
    eventos: [],
  };

  it("R-15 (T-24): calcula el interés del trabajador que pasa al préstamo nuevo", () => {
    const p = aPrestamoParaRenovar(DEL_TRABAJADOR);
    expect(p.saldo).toBe(180_000);
    expect(p.interesTrabajadorPendiente).toBe(15_000);
  });

  it("R-15 (T-24): cuenta lo que el ciclo ya traía arrastrado", () => {
    // Ciclo con 45.000 del trabajador (30.000 + 15.000 arrastrados); pagó 100.000 → 32.500.
    const p = aPrestamoParaRenovar({
      ...DEL_TRABAJADOR,
      interes_trabajador_arrastrado: "15000",
      abonos: [{ ciclo: 1, valor: "100000", fecha: "2026-12-01" }],
    });
    expect(p.interesTrabajadorPendiente).toBe(32_500);
  });

  it("R-06: un préstamo sin renovar no tiene qué deshacer", () => {
    const p = aPrestamoParaRenovar({ ...FILA, ciclo: 1 });
    expect(p.saldo).toBe(170_000);
    expect(p.deshacer).toBeNull();
  });
});

describe("R-06: leerPrestamoParaRenovar", () => {
  it("R-12: un id que no es de préstamo no llega a la base", async () => {
    const r = await leerPrestamoParaRenovar("x");
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(supabaseConSesion).not.toHaveBeenCalled();
    expect(r.prestamo).toBeNull();
  });

  it("T-32 · R-16: cuenta los pagos del trabajador por aprobar, solo del ciclo vigente", async () => {
    const filtros: unknown[][] = [];
    const consulta = {
      select: () => consulta,
      eq: (...a: unknown[]) => (filtros.push(a), consulta),
      maybeSingle: () =>
        Promise.resolve({
          data: {
            ...FILA,
            cobros_trabajador: [
              { ciclo: 2, estado: "pendiente" },
              { ciclo: 2, estado: "aprobado" },
              { ciclo: 1, estado: "pendiente" },
            ],
          },
          error: null,
        }),
    };
    supabaseConSesion.mockResolvedValue({ from: () => consulta });
    const r = await leerPrestamoParaRenovar(ID);
    expect(r.pagosPorAprobar).toBe(1);
    expect(r.prestamo?.ciclo).toBe(2);
    // Solo el pedido, y solo si sigue activo.
    expect(filtros).toEqual([
      ["id", ID],
      ["estado", "activo"],
    ]);
  });
});

describe("R-06: renovarPrestamo y corregirRenovacion", () => {
  const r = validarRenovacion(
    {
      prestamo: ID,
      entregado: "130000",
      fecha: "2026-12-10",
      meses: "1",
      frecuencia: "semanal",
      tasa: "10",
      tasaDueno: "",
    },
    {
      saldo: 170_000,
      hoy: "2026-12-15",
      limite: { desde: "2026-11-25", motivo: "desembolso" },
      trabajadorId: null,
    },
  );
  if (!r.ok) throw new Error("la renovación de prueba debe ser válida");

  it("R-06: llama a renovar_prestamo con lo que se vio en pantalla", async () => {
    const llamadas = clienteFalso({
      data: { ciclo: 2, capital: 300000, total: 330000 },
      error: null,
    });
    expect(await renovarPrestamo(r.valor)).toEqual({ ok: true, ciclo: 2 });
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(llamadas).toEqual([
      {
        funcion: "renovar_prestamo",
        args: {
          p_prestamo_id: ID,
          p_entregado: 130_000,
          p_meses: 1,
          p_frecuencia: "semanal",
          p_tasa: 1000,
          p_tasa_dueno: null,
          p_saldo_visto: 170_000,
          p_total_visto: 330_000,
          p_fecha: "2026-12-10",
        },
      },
    ]);
  });

  it("R-06 (T-31): corregir manda lo mismo con el evento que se vio, en una sola llamada", async () => {
    const llamadas = clienteFalso({ data: { ciclo: 2 }, error: null });
    expect(await corregirRenovacion(r.valor, 9)).toEqual({ ok: true, ciclo: 2 });
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(llamadas).toEqual([
      {
        funcion: "corregir_renovacion",
        args: {
          p_prestamo_id: ID,
          p_evento_visto: 9,
          p_entregado: 130_000,
          p_meses: 1,
          p_frecuencia: "semanal",
          p_tasa: 1000,
          p_tasa_dueno: null,
          p_saldo_visto: 170_000,
          p_total_visto: 330_000,
          p_fecha: "2026-12-10",
        },
      },
    ]);
    clienteFalso({
      data: null,
      error: { code: "PR001", message: "La renovación ya tiene abonos" },
    });
    expect(await corregirRenovacion(r.valor, 9)).toEqual({
      ok: false,
      mensaje: "La renovación ya tiene abonos",
    });
  });

  it("R-06: los errores para el usuario (PR001) se muestran; los demás no", async () => {
    clienteFalso({ data: null, error: { code: "PR001", message: "El saldo cambió" } });
    expect(await renovarPrestamo(r.valor)).toEqual({ ok: false, mensaje: "El saldo cambió" });

    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({ data: null, error: { code: "42501", message: "permiso: detalle interno" } });
    expect(await renovarPrestamo(r.valor)).toEqual({ ok: false });
    expect(consola).toHaveBeenCalledWith("Renovaciones: falla al renovar el préstamo", "42501");
  });
});

describe("R-06: anularRenovacion", () => {
  it("R-06: llama a anular_renovacion con el motivo", async () => {
    const llamadas = clienteFalso({ data: { ciclo: 1 }, error: null });
    expect(await anularRenovacion(ID, "me equivoqué")).toEqual({ ok: true, ciclo: 1 });
    expect(llamadas).toEqual([
      { funcion: "anular_renovacion", args: { p_prestamo_id: ID, p_motivo: "me equivoqué" } },
    ]);
  });
});
