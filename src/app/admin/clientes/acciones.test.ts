// R-01: la acción del servidor del alta de clientes, con la capa de acceso simulada (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { crearCliente, requerirAdministrador } = vi.hoisted(() => ({
  crearCliente: vi.fn(),
  requerirAdministrador: vi.fn(),
}));
vi.mock("@/lib/servidor/clientes", () => ({ crearCliente }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));

import { crearClienteAccion } from "./acciones";

const INICIAL = { estado: "inicial" } as const;

function formulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

const BUENO = {
  cedula: "1.053.456.789",
  nombre: "  Rosa   Benítez ",
  telefono: "+57 300 123 4567",
  direccion: "Calle 10 # 4-20",
  barrio: "La Esperanza",
};

beforeEach(() => {
  crearCliente.mockReset();
  requerirAdministrador.mockReset();
});

describe("R-01: crearClienteAccion", () => {
  it("R-01: con datos inválidos devuelve los errores y no llama a crearCliente", async () => {
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, cedula: "12", barrio: "" }));
    expect(r).toEqual({
      estado: "error",
      errores: {
        cedula: "La cédula tiene entre 4 y 12 números.",
        barrio: "Escribe el barrio.",
      },
    });
    expect(crearCliente).not.toHaveBeenCalled();
  });

  it("R-01: un formulario vacío no llama a crearCliente", async () => {
    const r = await crearClienteAccion(INICIAL, new FormData());
    expect(r.estado).toBe("error");
    if (r.estado === "error") expect(Object.keys(r.errores)).toHaveLength(5);
    expect(crearCliente).not.toHaveBeenCalled();
  });

  it("R-01: guarda los datos limpios (no los del formulario)", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-1" });
    await crearClienteAccion(INICIAL, formulario(BUENO));
    expect(crearCliente).toHaveBeenCalledTimes(1);
    expect(crearCliente).toHaveBeenCalledWith({
      cedula: "1053456789",
      nombre: "Rosa Benítez",
      telefono: "3001234567",
      direccion: "Calle 10 # 4-20",
      barrio: "La Esperanza",
    });
  });

  it("R-01: cédula repetida → error en el campo cédula, sin mensaje general", async () => {
    crearCliente.mockResolvedValue({ ok: false, motivo: "cedula-repetida" });
    const r = await crearClienteAccion(INICIAL, formulario(BUENO));
    expect(r).toEqual({ estado: "error", errores: { cedula: "Esa cédula ya está registrada." } });
  });

  it("R-01: una falla al guardar → mensaje general, sin errores de campo", async () => {
    crearCliente.mockResolvedValue({ ok: false, motivo: "falla" });
    const r = await crearClienteAccion(INICIAL, formulario(BUENO));
    expect(r).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se pudo guardar el cliente. Intenta de nuevo en un momento.",
    });
  });

  it("R-01: éxito → creado con id, nombre limpio y PIN de los últimos 4 dígitos", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-1" });
    const r = await crearClienteAccion(INICIAL, formulario(BUENO));
    expect(r).toEqual({ estado: "creado", id: "id-1", nombre: "Rosa Benítez", pin: "6789" });
  });

  it("R-01: el PIN conserva los ceros a la izquierda", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-2" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, cedula: "98.760.012" }));
    expect(r).toMatchObject({ estado: "creado", pin: "0012" });
  });

  it("R-01: no depende del estado anterior", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-3" });
    const anterior = { estado: "creado", id: "viejo", nombre: "Otro", pin: "0000" } as const;
    const r = await crearClienteAccion(anterior, formulario(BUENO));
    expect(r).toEqual({ estado: "creado", id: "id-3", nombre: "Rosa Benítez", pin: "6789" });
  });

  it("R-01: si la capa de acceso lanza (p. ej. sin administrador), el error sube", async () => {
    crearCliente.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(crearClienteAccion(INICIAL, formulario(BUENO))).rejects.toThrow("NEXT_REDIRECT");
  });

  it("R-01 · R-12: sin administrador no valida ni guarda: el error del acceso sube primero", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(crearClienteAccion(INICIAL, formulario({}))).rejects.toThrow("NEXT_REDIRECT");
    expect(crearCliente).not.toHaveBeenCalled();
  });
});
