// R-04 (T-07c): acciones de abonar y anular, con la capa de acceso simulada (sin base).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { registrarAbono, anularAbono, requerirAdministrador, refresh } = vi.hoisted(() => ({
  registrarAbono: vi.fn(),
  anularAbono: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/abonos", () => ({ registrarAbono, anularAbono }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { anularAbonoAccion, registrarAbonoAccion } from "./acciones";

const PRESTAMO = "00000000-0000-4000-9000-000000000701";
const ABONO = "00000000-0000-4000-9000-0000000007aa";
const INICIAL = { estado: "inicial" } as const;

function formulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  registrarAbono.mockReset();
  anularAbono.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
  vi.useFakeTimers();
  // 11 de diciembre de 2026, 10:00 en Colombia.
  vi.setSystemTime(new Date("2026-12-11T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("R-04: registrarAbonoAccion", () => {
  it("R-04: guarda el abono limpio, refresca y cuenta los guardados", async () => {
    registrarAbono.mockResolvedValue({ ok: true, saldo: 247_500 });
    const datos = { prestamo: PRESTAMO, monto: "82.500", fecha: "2026-12-11" };
    const r = await registrarAbonoAccion(INICIAL, formulario(datos));
    expect(registrarAbono).toHaveBeenCalledWith({
      prestamoId: PRESTAMO,
      valor: 82_500,
      fecha: "2026-12-11",
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(r).toEqual({ estado: "guardado", valor: 82_500, saldo: 247_500, vez: 1 });
    expect(await registrarAbonoAccion(r, formulario(datos))).toMatchObject({ vez: 2 });
  });

  it("R-04: datos inválidos no llegan a la base (fecha futura en hora de Colombia)", async () => {
    const r = await registrarAbonoAccion(
      INICIAL,
      formulario({ prestamo: PRESTAMO, monto: "1.000", fecha: "2026-12-12" }),
    );
    expect(r).toMatchObject({ estado: "error", errores: { fecha: expect.any(String) } });
    expect(registrarAbono).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-04: el mensaje de la base se muestra; sin mensaje, uno genérico", async () => {
    const datos = formulario({ prestamo: PRESTAMO, monto: "1.000", fecha: "2026-12-11" });
    registrarAbono.mockResolvedValue({ ok: false, mensaje: "Este préstamo ya está pagado." });
    expect(await registrarAbonoAccion(INICIAL, datos)).toEqual({
      estado: "error",
      errores: {},
      mensaje: "Este préstamo ya está pagado.",
    });
    registrarAbono.mockResolvedValue({ ok: false });
    expect(await registrarAbonoAccion(INICIAL, datos)).toMatchObject({
      mensaje: expect.stringMatching(/No se pudo guardar/),
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no valida ni guarda", async () => {
    requerirAdministrador.mockRejectedValue(new Error("redirect"));
    await expect(
      registrarAbonoAccion(
        INICIAL,
        formulario({ prestamo: PRESTAMO, monto: "1", fecha: "2026-12-11" }),
      ),
    ).rejects.toThrow("redirect");
    expect(registrarAbono).not.toHaveBeenCalled();
  });
});

describe("R-04: anularAbonoAccion", () => {
  it("R-04: anula con el motivo limpio y refresca", async () => {
    anularAbono.mockResolvedValue({ ok: true, saldo: 330_000 });
    const r = await anularAbonoAccion(INICIAL, formulario({ abono: ABONO, motivo: " Repetido " }));
    expect(anularAbono).toHaveBeenCalledWith(ABONO, "Repetido");
    expect(refresh).toHaveBeenCalledOnce();
    expect(r).toEqual({ estado: "anulado", saldo: 330_000 });
  });

  it("R-04: sin motivo no llega a la base", async () => {
    const r = await anularAbonoAccion(INICIAL, formulario({ abono: ABONO, motivo: "" }));
    expect(r).toMatchObject({ estado: "error" });
    expect(anularAbono).not.toHaveBeenCalled();
  });

  it("R-04: el mensaje de la base se muestra", async () => {
    anularAbono.mockResolvedValue({ ok: false, mensaje: "Ese abono no existe o ya se anuló." });
    expect(
      await anularAbonoAccion(INICIAL, formulario({ abono: ABONO, motivo: "Repetido" })),
    ).toEqual({ estado: "error", mensaje: "Ese abono no existe o ya se anuló." });
    expect(refresh).not.toHaveBeenCalled();
  });
});
