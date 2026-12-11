// R-14: la acción del servidor de ingresos y retiros, con la capa de acceso simulada (sin base).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  registrarMovimiento,
  registrarPago,
  leerDeudasConTrabajadores,
  requerirAdministrador,
  refresh,
} = vi.hoisted(() => ({
  registrarMovimiento: vi.fn(),
  registrarPago: vi.fn(),
  leerDeudasConTrabajadores: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/caja", () => ({
  registrarMovimiento,
  registrarPago,
  leerDeudasConTrabajadores,
}));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { formatearPesos } from "@/lib/prestamo";
import { registrarMovimientoAccion, registrarPagoAccion } from "./acciones";

const INICIAL = { estado: "inicial" } as const;

function formulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

const BUENO = { tipo: "ingreso", monto: "1.000.000", fecha: "2026-12-07", nota: " Capital " };

beforeEach(() => {
  registrarMovimiento.mockReset();
  registrarPago.mockReset();
  leerDeudasConTrabajadores.mockReset();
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

// R-18 (T-17): pagarle a un trabajador.
const PEDRO = "00000000-0000-4000-b000-000000000001";
const PAGO = { trabajador: PEDRO, monto: "5.000", fecha: "2026-12-07", nota: " Semana 1 " };

describe("R-18: registrarPagoAccion", () => {
  it("R-18: guarda el pago limpio si no pasa de lo que se le debe y refresca", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(new Map([[PEDRO, 5_000]]));
    registrarPago.mockResolvedValue({ ok: true });
    const r = await registrarPagoAccion(INICIAL, formulario(PAGO));
    expect(registrarPago).toHaveBeenCalledWith({
      trabajadorId: PEDRO,
      valor: 5_000,
      fecha: "2026-12-07",
      nota: "Semana 1",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ estado: "guardado", valor: 5_000, vez: 1 });
    expect(await registrarPagoAccion(r, formulario({ ...PAGO, monto: "1" }))).toEqual({
      estado: "guardado",
      valor: 1,
      vez: 2,
    });
  });

  it("R-18: no deja pagar más de lo que se le debe", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(new Map([[PEDRO, 4_999]]));
    const r = await registrarPagoAccion(INICIAL, formulario(PAGO));
    expect(r).toEqual({
      estado: "error",
      errores: { monto: `Se le deben ${formatearPesos(4_999)}: no le pagues más que eso.` },
    });
    expect(registrarPago).not.toHaveBeenCalled();
  });

  it("R-18: a quien no se le debe nada no se le paga", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(new Map());
    const r = await registrarPagoAccion(INICIAL, formulario(PAGO));
    expect(r).toEqual({
      estado: "error",
      errores: { monto: "A este trabajador no se le debe nada." },
    });
    expect(registrarPago).not.toHaveBeenCalled();
  });

  it("R-18: con datos inválidos no lee la deuda ni guarda", async () => {
    const r = await registrarPagoAccion(
      INICIAL,
      formulario({ ...PAGO, trabajador: "x", fecha: "2026-12-08" }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: {
        trabajador: "Elige a quién le pagas.",
        fecha: "La fecha no puede ser después de hoy.",
      },
    });
    expect(leerDeudasConTrabajadores).not.toHaveBeenCalled();
    expect(registrarPago).not.toHaveBeenCalled();
  });

  it("R-18: si la base no guarda, lo dice y no refresca", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(new Map([[PEDRO, 5_000]]));
    registrarPago.mockResolvedValue({ ok: false });
    expect(await registrarPagoAccion(INICIAL, formulario(PAGO))).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se pudo guardar el pago. Intenta de nuevo en un momento.",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no valida ni guarda", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(registrarPagoAccion(INICIAL, formulario(PAGO))).rejects.toThrow("NEXT_REDIRECT");
    expect(leerDeudasConTrabajadores).not.toHaveBeenCalled();
    expect(registrarPago).not.toHaveBeenCalled();
  });
});

describe("R-18: registrarPagoAccion, bordes (probador T-17)", () => {
  const OTRO = "00000000-0000-4000-b000-000000000002";

  it("R-18: revisa la deuda del trabajador elegido, no la de otro", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(
      new Map([
        [OTRO, 1_000_000],
        [PEDRO, 0],
      ]),
    );
    expect(await registrarPagoAccion(INICIAL, formulario(PAGO))).toEqual({
      estado: "error",
      errores: { monto: "A este trabajador no se le debe nada." },
    });
    expect(registrarPago).not.toHaveBeenCalled();
  });

  it("R-18: con la deuda en negativo (se le pagó de más) no se le paga", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(new Map([[PEDRO, -2_000]]));
    const r = await registrarPagoAccion(INICIAL, formulario({ ...PAGO, monto: "1" }));
    expect(r).toMatchObject({
      estado: "error",
      errores: { monto: "A este trabajador no se le debe nada." },
    });
    expect(registrarPago).not.toHaveBeenCalled();
  });

  it("R-18: la fecha de hoy es la de Colombia: a las 22:00 del 7 en Bogotá el 8 todavía es futuro", async () => {
    vi.setSystemTime(new Date("2026-12-08T03:00:00Z"));
    leerDeudasConTrabajadores.mockResolvedValue(new Map([[PEDRO, 5_000]]));
    registrarPago.mockResolvedValue({ ok: true });
    expect(
      await registrarPagoAccion(INICIAL, formulario({ ...PAGO, fecha: "2026-12-08" })),
    ).toEqual({
      estado: "error",
      errores: { fecha: "La fecha no puede ser después de hoy." },
    });
    expect(await registrarPagoAccion(INICIAL, formulario(PAGO))).toMatchObject({
      estado: "guardado",
    });
  });

  it("R-18: un pago de una fecha pasada (no registrado a tiempo) se acepta", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(new Map([[PEDRO, 5_000]]));
    registrarPago.mockResolvedValue({ ok: true });
    await registrarPagoAccion(INICIAL, formulario({ ...PAGO, fecha: "2025-01-31" }));
    expect(registrarPago).toHaveBeenCalledWith(expect.objectContaining({ fecha: "2025-01-31" }));
  });

  it("R-18: si no se puede leer la deuda, la falla sube y no se guarda nada", async () => {
    leerDeudasConTrabajadores.mockRejectedValue(
      new Error("No se pudieron leer los pagos a trabajadores"),
    );
    await expect(registrarPagoAccion(INICIAL, formulario(PAGO))).rejects.toThrow(
      "No se pudieron leer los pagos a trabajadores",
    );
    expect(registrarPago).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-18: tras un error, un pago guardado vuelve a contar desde 1", async () => {
    leerDeudasConTrabajadores.mockResolvedValue(new Map([[PEDRO, 5_000]]));
    registrarPago.mockResolvedValue({ ok: true });
    const r = await registrarPagoAccion(
      { estado: "error", errores: { monto: "x" } },
      formulario(PAGO),
    );
    expect(r).toEqual({ estado: "guardado", valor: 5_000, vez: 1 });
  });
});
