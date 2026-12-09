// R-15: la acción del servidor del alta de trabajadores, con la capa de acceso simulada (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { crearTrabajador, requerirAdministrador, refresh } = vi.hoisted(() => ({
  crearTrabajador: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/trabajadores", () => ({ crearTrabajador }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { crearTrabajadorAccion } from "./acciones";

const INICIAL = { estado: "inicial" } as const;

function formulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

const BUENO = { nombre: "  Pedro  Gómez ", telefono: "300 123 4567" };

beforeEach(() => {
  crearTrabajador.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
});

describe("R-15: crearTrabajadorAccion", () => {
  it("R-15: guarda los datos limpios, refresca la lista y cuenta los guardados", async () => {
    crearTrabajador.mockResolvedValue({ ok: true, id: "t1" });
    const r = await crearTrabajadorAccion(INICIAL, formulario(BUENO));
    expect(crearTrabajador).toHaveBeenCalledWith({ nombre: "Pedro Gómez", telefono: "3001234567" });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ estado: "creado", nombre: "Pedro Gómez", vez: 1 });
    const otro = await crearTrabajadorAccion(r, formulario(BUENO));
    expect(otro).toEqual({ estado: "creado", nombre: "Pedro Gómez", vez: 2 });
  });

  it("R-15: con datos inválidos devuelve los errores y no guarda", async () => {
    const r = await crearTrabajadorAccion(INICIAL, formulario({ nombre: "", telefono: "12" }));
    expect(r).toMatchObject({ estado: "error", errores: { nombre: expect.any(String) } });
    expect(crearTrabajador).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-15: nombre repetido → error en el campo nombre", async () => {
    crearTrabajador.mockResolvedValue({ ok: false, motivo: "nombre-repetido" });
    const r = await crearTrabajadorAccion(INICIAL, formulario(BUENO));
    expect(r).toEqual({
      estado: "error",
      errores: { nombre: "Ya hay un trabajador con ese nombre." },
    });
  });

  it("R-15: una falla al guardar → mensaje general", async () => {
    crearTrabajador.mockResolvedValue({ ok: false, motivo: "falla" });
    const r = await crearTrabajadorAccion(INICIAL, formulario(BUENO));
    expect(r).toMatchObject({ estado: "error", errores: {}, mensaje: expect.any(String) });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12 · R-15: sin administrador no valida ni guarda", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(crearTrabajadorAccion(INICIAL, formulario(BUENO))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(crearTrabajador).not.toHaveBeenCalled();
  });
});
