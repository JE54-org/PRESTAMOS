// R-16 (T-14b): aprobar y rechazar los pagos de los trabajadores desde Trabajadores. Capa de acceso
// simulada (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { aprobarCobro, rechazarCobro, requerirAdministrador, refresh } = vi.hoisted(() => ({
  aprobarCobro: vi.fn(),
  rechazarCobro: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/cobros-trabajador", () => ({ aprobarCobro, rechazarCobro }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { aprobarCobroAccion, rechazarCobroAccion } from "./acciones-cobros";

const COBRO = "00000000-0000-4000-e000-0000000e14b0";
const INICIAL = { estado: "inicial" } as const;

function formulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  for (const f of [aprobarCobro, rechazarCobro, requerirAdministrador, refresh]) f.mockReset();
});

describe("aprobarCobroAccion", () => {
  it("R-16: exige administrador, aprueba y refresca", async () => {
    aprobarCobro.mockResolvedValue({ ok: true });
    expect(await aprobarCobroAccion(INICIAL, formulario({ cobro: COBRO }))).toEqual({
      estado: "resuelto",
      aprobado: true,
    });
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(aprobarCobro).toHaveBeenCalledWith(COBRO);
    expect(refresh).toHaveBeenCalled();
  });

  it("R-16: un id que no es uuid no llega a la base", async () => {
    expect(await aprobarCobroAccion(INICIAL, formulario({ cobro: "x" }))).toMatchObject({
      estado: "error",
    });
    expect(aprobarCobro).not.toHaveBeenCalled();
  });

  it("R-16: ya resuelto (doble aprobación) pide recargar; PR001 muestra el mensaje de la base", async () => {
    aprobarCobro.mockResolvedValue({ ok: false, motivo: "ya-resuelto" });
    expect(await aprobarCobroAccion(INICIAL, formulario({ cobro: COBRO }))).toEqual({
      estado: "error",
      mensaje: "Este pago ya fue resuelto. Recarga la página.",
    });
    aprobarCobro.mockResolvedValue({
      ok: false,
      motivo: "falla",
      mensaje: "El préstamo se renovó…",
    });
    expect(await aprobarCobroAccion(INICIAL, formulario({ cobro: COBRO }))).toEqual({
      estado: "error",
      mensaje: "El préstamo se renovó…",
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("rechazarCobroAccion", () => {
  it("R-16: sin motivo no se rechaza", async () => {
    expect(await rechazarCobroAccion(INICIAL, formulario({ cobro: COBRO, motivo: " " }))).toEqual({
      estado: "error",
      errorMotivo: "Escribe por qué rechazas el pago.",
    });
    expect(rechazarCobro).not.toHaveBeenCalled();
  });

  it("R-16: rechaza con el motivo limpio y refresca", async () => {
    rechazarCobro.mockResolvedValue({ ok: true });
    expect(
      await rechazarCobroAccion(INICIAL, formulario({ cobro: COBRO, motivo: " Fueron 60.000 " })),
    ).toEqual({ estado: "resuelto", aprobado: false });
    expect(rechazarCobro).toHaveBeenCalledWith(COBRO, "Fueron 60.000");
    expect(refresh).toHaveBeenCalled();
  });
});
