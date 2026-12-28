// T-32 · R-16: acciones con las que el dueño responde los cambios, con la capa de acceso simulada.
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  refresh: vi.fn(),
  requerirAdministrador: vi.fn(),
  leerPrestamoParaRenovar: vi.fn(),
  aprobarAnulacion: vi.fn(),
  aprobarCorreccion: vi.fn(),
  aprobarRenovacionPedida: vi.fn(),
  rechazarCambio: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: m.refresh }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador: m.requerirAdministrador }));
vi.mock("@/lib/servidor/renovaciones", () => ({
  leerPrestamoParaRenovar: m.leerPrestamoParaRenovar,
}));
vi.mock("@/lib/servidor/solicitudes-cambio", () => m);

import {
  aprobarAnulacionAccion,
  aprobarCorreccionAccion,
  aprobarRenovacionAccion,
  rechazarCambioAccion,
} from "./acciones-cambios";

const ID = "00000000-0000-4000-e000-0000000e3200";
const PRESTAMO = "00000000-0000-4000-d000-0000000e0001";
const INICIAL = { estado: "inicial" } as const;
const RENOVACION = {
  solicitud: ID,
  prestamo: PRESTAMO,
  saldo: "270000",
  entregado: "50.000",
  fecha: "2026-12-21",
  meses: "2",
  frecuencia: "quincenal",
  tasa: "20",
  tasaDueno: "10",
};

function datos(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  for (const f of [
    m.aprobarAnulacion,
    m.aprobarCorreccion,
    m.aprobarRenovacionPedida,
    m.rechazarCambio,
  ]) {
    f.mockResolvedValue({ ok: true });
  }
  m.leerPrestamoParaRenovar.mockResolvedValue({
    hoy: "2026-12-24",
    prestamo: {
      id: PRESTAMO,
      saldo: 180_000,
      limite: { desde: "2026-12-08", motivo: "abono" },
      trabajador: { id: "00000000-0000-4000-b000-0000000e0001", nombre: "Pedro", activo: true },
    },
  });
});

describe("T-32 · R-06, R-16: aprobar una renovación pedida", () => {
  it("manda lo ajustado, la tasa del dueño y el saldo que se vio (no el de ahora)", async () => {
    expect(await aprobarRenovacionAccion(INICIAL, datos(RENOVACION))).toEqual({ estado: "listo" });
    const [id, r] = m.aprobarRenovacionPedida.mock.calls[0];
    expect(id).toBe(ID);
    expect(r).toMatchObject({
      saldo: 270_000,
      entregado: 50_000,
      prestamo: { tasaDueno: 1000, desembolso: "2026-12-21" },
    });
    expect(m.refresh).toHaveBeenCalledOnce();
  });

  it("sin la tasa del dueño no aprueba", async () => {
    const r = await aprobarRenovacionAccion(INICIAL, datos({ ...RENOVACION, tasaDueno: "" }));
    expect(r).toMatchObject({ estado: "error", errores: { tasaDueno: expect.any(String) } });
    expect(m.aprobarRenovacionPedida).not.toHaveBeenCalled();
  });

  it("R-06: el dueño tampoco la aprueba con una fecha antes del último pago ni después de hoy", async () => {
    for (const fecha of ["2026-12-07", "2026-12-25"]) {
      const r = await aprobarRenovacionAccion(INICIAL, datos({ ...RENOVACION, fecha }));
      expect(r).toMatchObject({ estado: "error", errores: { fecha: expect.any(String) } });
    }
    expect(m.aprobarRenovacionPedida).not.toHaveBeenCalled();
  });

  it("si el préstamo ya no está activo, lo dice", async () => {
    m.leerPrestamoParaRenovar.mockResolvedValue({ hoy: "2026-12-24", prestamo: null });
    expect(await aprobarRenovacionAccion(INICIAL, datos(RENOVACION))).toMatchObject({
      mensaje: "El préstamo ya no está activo. Recarga la página.",
    });
  });
});

describe("T-32 · R-16: aprobar datos, anular y rechazar", () => {
  it("aprueba por id y refresca", async () => {
    const f = datos({ solicitud: ID });
    expect(await aprobarCorreccionAccion(INICIAL, f)).toEqual({ estado: "listo" });
    expect(await aprobarAnulacionAccion(INICIAL, f)).toEqual({ estado: "listo" });
    expect(m.aprobarCorreccion).toHaveBeenCalledWith(ID);
    expect(m.aprobarAnulacion).toHaveBeenCalledWith(ID);
    expect(m.refresh).toHaveBeenCalledTimes(2);
  });

  it("rechazar exige el motivo", async () => {
    const sin = await rechazarCambioAccion(INICIAL, datos({ solicitud: ID, motivo: " " }));
    expect(sin).toMatchObject({ estado: "error", errores: { motivo: expect.any(String) } });
    expect(m.rechazarCambio).not.toHaveBeenCalled();
    await rechazarCambioAccion(INICIAL, datos({ solicitud: ID, motivo: "No es así" }));
    expect(m.rechazarCambio).toHaveBeenCalledWith(ID, "No es así");
  });

  it("dice si ya estaba resuelta y muestra el mensaje de la base", async () => {
    const f = datos({ solicitud: ID });
    m.aprobarAnulacion.mockResolvedValue({ ok: false, motivo: "ya-resuelta" });
    expect(await aprobarAnulacionAccion(INICIAL, f)).toMatchObject({
      mensaje: expect.stringContaining("ya fue resuelta"),
    });
    m.aprobarAnulacion.mockResolvedValue({ ok: false, motivo: "falla", mensaje: "Cambió." });
    expect(await aprobarAnulacionAccion(INICIAL, f)).toMatchObject({ mensaje: "Cambió." });
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("un id inventado no llega a la base", async () => {
    const f = datos({ ...RENOVACION, solicitud: "1", motivo: "No es así" });
    for (const accion of [
      aprobarRenovacionAccion,
      aprobarCorreccionAccion,
      aprobarAnulacionAccion,
      rechazarCambioAccion,
    ]) {
      expect((await accion(INICIAL, f)).estado).toBe("error");
    }
    expect(m.aprobarCorreccion).not.toHaveBeenCalled();
    expect(m.rechazarCambio).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador ninguna acción guarda", async () => {
    m.requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    for (const accion of [
      aprobarRenovacionAccion,
      aprobarCorreccionAccion,
      aprobarAnulacionAccion,
      rechazarCambioAccion,
    ]) {
      await expect(accion(INICIAL, datos(RENOVACION))).rejects.toThrow("NEXT_REDIRECT");
    }
    expect(m.leerPrestamoParaRenovar).not.toHaveBeenCalled();
    expect(m.aprobarCorreccion).not.toHaveBeenCalled();
  });
});
