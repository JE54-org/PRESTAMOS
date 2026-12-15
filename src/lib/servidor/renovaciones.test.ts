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

const FILA = {
  id: ID,
  ciclo: 2,
  estado: "activo",
  meses: 1,
  frecuencia: "semanal" as const,
  tasa: 1000,
  tasa_dueno: null,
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
        anterior: { ciclo: 1 },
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
    expect(p.deshacer).toEqual({ fecha: "2026-12-10", entregado: 30_000, saldoAnterior: 170_000 });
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
});

describe("R-06: renovarPrestamo", () => {
  const r = validarRenovacion(
    {
      prestamo: ID,
      entregado: "130000",
      meses: "1",
      frecuencia: "semanal",
      tasa: "10",
      tasaDueno: "",
    },
    { saldo: 170_000, hoy: "2026-12-15", trabajadorId: null },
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
        },
      },
    ]);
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
