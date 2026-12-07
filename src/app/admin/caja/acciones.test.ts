// R-14: la acción del servidor de ingresos y retiros, con la capa de acceso simulada (sin base).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { registrarMovimiento, requerirAdministrador, refresh } = vi.hoisted(() => ({
  registrarMovimiento: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/caja", () => ({ registrarMovimiento }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { registrarMovimientoAccion } from "./acciones";

const INICIAL = { estado: "inicial" } as const;

function formulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

const BUENO = { tipo: "ingreso", monto: "1.000.000", fecha: "2026-12-07", nota: " Capital " };

beforeEach(() => {
  registrarMovimiento.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
  vi.useFakeTimers();
  // 7 de diciembre de 2026, 10:00 en Colombia.
  vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("R-14: registrarMovimientoAccion", () => {
  it("R-14: guarda el movimiento limpio, refresca la pantalla y cuenta los guardados", async () => {
    registrarMovimiento.mockResolvedValue({ ok: true });
    const r = await registrarMovimientoAccion(INICIAL, formulario(BUENO));
    expect(registrarMovimiento).toHaveBeenCalledWith({
      tipo: "ingreso",
      valor: 1_000_000,
      fecha: "2026-12-07",
      nota: "Capital",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ estado: "guardado", tipo: "ingreso", valor: 1_000_000, vez: 1 });
    const otra = await registrarMovimientoAccion(r, formulario({ ...BUENO, tipo: "retiro" }));
    expect(otra).toEqual({ estado: "guardado", tipo: "retiro", valor: 1_000_000, vez: 2 });
  });

  it("R-14: con datos inválidos devuelve los errores y no guarda", async () => {
    const r = await registrarMovimientoAccion(
      INICIAL,
      formulario({ ...BUENO, monto: "", fecha: "2026-12-08" }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: { monto: "Escribe el monto.", fecha: "La fecha no puede ser después de hoy." },
    });
    expect(registrarMovimiento).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-14: la fecha de hoy es la de Colombia, no la de UTC", async () => {
    registrarMovimiento.mockResolvedValue({ ok: true });
    // 8 de diciembre 3:00 UTC = 7 de diciembre 22:00 en Colombia.
    vi.setSystemTime(new Date("2026-12-08T03:00:00Z"));
    const hoy = await registrarMovimientoAccion(INICIAL, formulario(BUENO));
    expect(hoy.estado).toBe("guardado");
    const manana = await registrarMovimientoAccion(
      INICIAL,
      formulario({ ...BUENO, fecha: "2026-12-08" }),
    );
    expect(manana.estado).toBe("error");
  });

  it("R-14: una falla al guardar → mensaje general, sin refrescar", async () => {
    registrarMovimiento.mockResolvedValue({ ok: false });
    const r = await registrarMovimientoAccion(INICIAL, formulario(BUENO));
    expect(r).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se pudo guardar el movimiento. Intenta de nuevo en un momento.",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-14 · R-12: sin administrador no valida ni guarda", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(registrarMovimientoAccion(INICIAL, formulario(BUENO))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(registrarMovimiento).not.toHaveBeenCalled();
  });
});

describe("R-14: registrarMovimientoAccion, bordes (probador T-12)", () => {
  it("R-12: exige el administrador antes de validar: sin sesión y con datos inválidos también falla", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(
      registrarMovimientoAccion(INICIAL, formulario({ tipo: "", monto: "", fecha: "", nota: "" })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(registrarMovimiento).not.toHaveBeenCalled();
  });

  it("R-12: pide el administrador antes de guardar", async () => {
    registrarMovimiento.mockResolvedValue({ ok: true });
    await registrarMovimientoAccion(INICIAL, formulario(BUENO));
    expect(requerirAdministrador).toHaveBeenCalledTimes(1);
    expect(requerirAdministrador.mock.invocationCallOrder[0]).toBeLessThan(
      registrarMovimiento.mock.invocationCallOrder[0],
    );
  });

  it("R-14: el contador de guardados empieza en 1 después de un error y sigue desde el anterior", async () => {
    registrarMovimiento.mockResolvedValue({ ok: true });
    const trasError = await registrarMovimientoAccion(
      { estado: "error", errores: { monto: "x" } },
      formulario(BUENO),
    );
    expect(trasError).toMatchObject({ estado: "guardado", vez: 1 });
    const siguiente = await registrarMovimientoAccion(
      { estado: "guardado", tipo: "retiro", valor: 5, vez: 7 },
      formulario(BUENO),
    );
    expect(siguiente).toMatchObject({ estado: "guardado", vez: 8 });
  });

  it("R-14: retiro sin nota se guarda con nota nula y el monto máximo exacto", async () => {
    registrarMovimiento.mockResolvedValue({ ok: true });
    const r = await registrarMovimientoAccion(
      INICIAL,
      formulario({ tipo: "retiro", monto: "1.000.000.000", fecha: "2026-11-30", nota: "   " }),
    );
    expect(registrarMovimiento).toHaveBeenCalledWith({
      tipo: "retiro",
      valor: 1_000_000_000,
      fecha: "2026-11-30",
      nota: null,
    });
    expect(r).toEqual({ estado: "guardado", tipo: "retiro", valor: 1_000_000_000, vez: 1 });
  });

  it("R-14: un formulario sin campos devuelve los errores de tipo, monto y fecha", async () => {
    const r = await registrarMovimientoAccion(INICIAL, new FormData());
    expect(r).toEqual({
      estado: "error",
      errores: {
        tipo: "Elige si es un ingreso o un retiro.",
        monto: "Escribe el monto.",
        fecha: "Elige la fecha.",
      },
    });
    expect(registrarMovimiento).not.toHaveBeenCalled();
  });

  it("R-14: un error inesperado al guardar no se traga ni refresca", async () => {
    registrarMovimiento.mockRejectedValueOnce(new Error("caída"));
    await expect(registrarMovimientoAccion(INICIAL, formulario(BUENO))).rejects.toThrow("caída");
    expect(refresh).not.toHaveBeenCalled();
  });
});
