// R-02, R-12 (T-33): acción de eliminar un crédito, con la capa de acceso simulada (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { eliminarPrestamo, requerirAdministrador, refresh } = vi.hoisted(() => ({
  eliminarPrestamo: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/eliminar-prestamo", () => ({ eliminarPrestamo }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { eliminarPrestamoAccion } from "./acciones-eliminar";

const PRESTAMO = "00000000-0000-4000-9000-000000003301";
const INICIAL = { estado: "inicial" } as const;

function formulario(extra: Record<string, string> = {}): FormData {
  const f = new FormData();
  const datos = {
    prestamo: PRESTAMO,
    ciclo: "2",
    abonado: "80000",
    pendiente: "15000",
    evento: "41",
    motivo: " Repetido ",
    confirmar: "si",
    ...extra,
  };
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  eliminarPrestamo.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
  eliminarPrestamo.mockResolvedValue({ ok: true });
});

describe("T-33: eliminarPrestamoAccion", () => {
  it("R-02: elimina con lo visto y el motivo limpio, y refresca la ficha", async () => {
    expect(await eliminarPrestamoAccion(INICIAL, formulario())).toEqual({ estado: "eliminado" });
    expect(eliminarPrestamo).toHaveBeenCalledExactlyOnceWith({
      prestamoId: PRESTAMO,
      cicloVisto: 2,
      abonadoVisto: 80_000,
      pendienteVisto: 15_000,
      eventoVisto: 41,
      motivo: "Repetido",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("R-02: datos inválidos o sin confirmar no llegan a la base", async () => {
    const malos: Record<string, string>[] = [
      { prestamo: "nada" },
      { abonado: "x" },
      { pendiente: "" },
      { evento: "" },
      { motivo: "" },
      { confirmar: "" },
    ];
    for (const malo of malos) {
      expect(await eliminarPrestamoAccion(INICIAL, formulario(malo))).toMatchObject({
        estado: "error",
        prestamoId: malo.prestamo ?? PRESTAMO,
      });
    }
    expect(eliminarPrestamo).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-02: el mensaje de la base sale en ese crédito; sin mensaje, uno general", async () => {
    eliminarPrestamo.mockResolvedValue({ ok: false, mensaje: "El crédito cambió." });
    expect(await eliminarPrestamoAccion(INICIAL, formulario())).toEqual({
      estado: "error",
      prestamoId: PRESTAMO,
      mensaje: "El crédito cambió.",
    });
    eliminarPrestamo.mockResolvedValue({ ok: false });
    expect(await eliminarPrestamoAccion(INICIAL, formulario())).toMatchObject({
      mensaje: "No se pudo eliminar el crédito. Intenta de nuevo en un momento.",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no elimina", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(eliminarPrestamoAccion(INICIAL, formulario())).rejects.toThrow("NEXT_REDIRECT");
    expect(eliminarPrestamo).not.toHaveBeenCalled();
  });
});
