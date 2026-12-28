// R-16, R-04 (T-14b): el trabajador registra el pago de un cliente suyo. La acción valida otra vez lo
// que manda el navegador (con el día de hoy en Colombia) y traduce lo que responde la base. Capa de
// acceso y sesión simuladas (sin base).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { registrarCobro, requerirTrabajador, refresh } = vi.hoisted(() => ({
  registrarCobro: vi.fn(),
  requerirTrabajador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/cobros-trabajador", () => ({ registrarCobro }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirTrabajador }));
vi.mock("next/cache", () => ({ refresh }));

import { registrarPagoAccion } from "./acciones";

const PRESTAMO = "00000000-0000-4000-d000-0000000e0001";
const INICIAL = { estado: "inicial" } as const;

function formulario(cambios: Record<string, string> = {}): FormData {
  const f = new FormData();
  const datos = { prestamo: PRESTAMO, monto: "50.000", fecha: "2026-12-22", nota: "", ...cambios };
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  for (const f of [registrarCobro, requerirTrabajador, refresh]) f.mockReset();
  vi.useFakeTimers();
  // 22/12/2026 a las 10 a. m. en Colombia.
  vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("registrarPagoAccion", () => {
  it("R-16: exige trabajador, guarda el pago limpio y refresca", async () => {
    registrarCobro.mockResolvedValue({ ok: true });
    expect(await registrarPagoAccion(INICIAL, formulario({ nota: " Efectivo " }))).toEqual({
      estado: "registrado",
      vez: 1,
    });
    expect(requerirTrabajador).toHaveBeenCalled();
    expect(registrarCobro).toHaveBeenCalledWith({
      prestamoId: PRESTAMO,
      valor: 50000,
      fecha: "2026-12-22",
      nota: "Efectivo",
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("R-16: cada envío cuenta una vez más (el formulario se limpia con cada uno)", async () => {
    registrarCobro.mockResolvedValue({ ok: true });
    expect(await registrarPagoAccion({ estado: "registrado", vez: 4 }, formulario())).toEqual({
      estado: "registrado",
      vez: 5,
    });
  });

  it("R-16: sin sesión de trabajador no llega a la base", async () => {
    requerirTrabajador.mockRejectedValue(new Error("redirige"));
    await expect(registrarPagoAccion(INICIAL, formulario())).rejects.toThrow("redirige");
    expect(registrarCobro).not.toHaveBeenCalled();
  });

  it("R-04: lo inválido (monto con decimales, sin préstamo) no llega a la base", async () => {
    const r = await registrarPagoAccion(INICIAL, formulario({ monto: "50.000,50", prestamo: "x" }));
    expect(r).toMatchObject({ estado: "error" });
    expect(r.estado === "error" && Object.keys(r.errores).sort()).toEqual(["monto", "prestamo"]);
    expect(registrarCobro).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-16: la fecha de mañana en Colombia no pasa, aunque en UTC ya sea mañana", async () => {
    // 22/12/2026 a las 9 p. m. en Colombia = 23/12 02:00 UTC.
    vi.setSystemTime(new Date("2026-12-23T02:00:00Z"));
    const manana = await registrarPagoAccion(INICIAL, formulario({ fecha: "2026-12-23" }));
    expect(manana).toEqual({
      estado: "error",
      errores: { fecha: "La fecha del pago no puede ser después de hoy." },
    });
    registrarCobro.mockResolvedValue({ ok: true });
    expect(await registrarPagoAccion(INICIAL, formulario({ fecha: "2026-12-22" }))).toMatchObject({
      estado: "registrado",
    });
  });

  it("R-16: préstamo ajeno o trabajador inactivo (42501) marca el campo del préstamo", async () => {
    registrarCobro.mockResolvedValue({ ok: false, motivo: "prestamo-no-disponible" });
    expect(await registrarPagoAccion(INICIAL, formulario())).toEqual({
      estado: "error",
      errores: { prestamo: "Ese préstamo no está disponible. Recarga la página." },
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-16: el tope de la base (PR001) llega con su mensaje; otra falla, con uno genérico", async () => {
    const mensaje =
      "El pago pasa de lo que falta por cobrar: saldo $120.000 menos $50.000 por aprobar = $70.000.";
    registrarCobro.mockResolvedValue({ ok: false, motivo: "falla", mensaje });
    expect(await registrarPagoAccion(INICIAL, formulario())).toEqual({
      estado: "error",
      errores: {},
      mensaje,
    });
    registrarCobro.mockResolvedValue({ ok: false, motivo: "falla" });
    expect(await registrarPagoAccion(INICIAL, formulario())).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se pudo registrar el pago. Intenta de nuevo en un momento.",
    });
    expect(refresh).not.toHaveBeenCalled();
  });
});
