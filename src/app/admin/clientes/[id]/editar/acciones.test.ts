// R-01, R-12 (T-27): acción de corregir los datos de un cliente desde su ficha, con la capa de
// acceso simulada (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { editarCliente, requerirAdministrador, revalidatePath, redirect } = vi.hoisted(() => ({
  editarCliente: vi.fn(),
  requerirAdministrador: vi.fn(),
  revalidatePath: vi.fn(),
  // Como el de Next: corta la ejecución lanzando.
  redirect: vi.fn((destino: string) => {
    throw new Error(`REDIRECT ${destino}`);
  }),
}));
vi.mock("@/lib/servidor/clientes", () => ({ editarCliente }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect }));

import { editarClienteAccion } from "./acciones";

const CLIENTE = "00000000-0000-4000-8000-000000000e27";
const INICIAL = { estado: "inicial" } as const;

function formulario(cambios: Record<string, string> = {}): FormData {
  const f = new FormData();
  const datos = {
    cedula: "1.053.451.234",
    nombre: "  Ana   María Pérez ",
    telefono: "+57 300 123 4567",
    direccion: "Calle 10 # 4-20",
    barrio: "Centro",
    // Campos que la acción no debe tocar aunque lleguen.
    trabajador: "00000000-0000-4000-b000-000000000001",
    ...cambios,
  };
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  editarCliente.mockReset();
  requerirAdministrador.mockReset();
  revalidatePath.mockReset();
  redirect.mockClear();
  editarCliente.mockResolvedValue({ ok: true });
});

describe("T-27: editarClienteAccion", () => {
  it("R-01: guarda los cinco datos limpios, sin el dueño, y vuelve a la ficha", async () => {
    await expect(editarClienteAccion(CLIENTE, INICIAL, formulario())).rejects.toThrow(
      `REDIRECT /admin/clientes/${CLIENTE}`,
    );
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(editarCliente).toHaveBeenCalledWith(CLIENTE, {
      cedula: "1053451234",
      nombre: "Ana María Pérez",
      telefono: "3001234567",
      direccion: "Calle 10 # 4-20",
      barrio: "Centro",
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/clientes/${CLIENTE}`);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/clientes");
  });

  it("R-01: valida en el servidor con las reglas del alta y no toca la base", async () => {
    const r = await editarClienteAccion(
      CLIENTE,
      INICIAL,
      formulario({ cedula: "12", telefono: "", nombre: " " }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: {
        cedula: "La cédula tiene entre 4 y 12 números.",
        nombre: "Escribe el nombre completo.",
        telefono: "Escribe el teléfono.",
      },
    });
    expect(editarCliente).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("R-01: una cédula de otro cliente se marca en el campo, como en el alta", async () => {
    editarCliente.mockResolvedValue({ ok: false, motivo: "cedula-repetida" });
    expect(await editarClienteAccion(CLIENTE, INICIAL, formulario())).toEqual({
      estado: "error",
      errores: { cedula: "Esa cédula ya está registrada." },
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("R-01: cliente que ya no existe o falla de la base: mensaje sin datos técnicos", async () => {
    editarCliente.mockResolvedValue({ ok: false, motivo: "no-existe" });
    expect(await editarClienteAccion(CLIENTE, INICIAL, formulario())).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se encontró ese cliente. Vuelve a la lista.",
    });
    editarCliente.mockResolvedValue({ ok: false, motivo: "falla" });
    expect(await editarClienteAccion(CLIENTE, INICIAL, formulario())).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se pudieron guardar los cambios. Intenta de nuevo en un momento.",
    });
  });

  it("R-01: un id que no es de cliente no llega a la base", async () => {
    for (const id of ["x", 7, null]) {
      const r = await editarClienteAccion(id, INICIAL, formulario());
      expect(r).toMatchObject({ estado: "error", errores: {} });
    }
    expect(editarCliente).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no valida ni guarda", async () => {
    requerirAdministrador.mockRejectedValue(new Error("no autorizado"));
    await expect(editarClienteAccion(CLIENTE, INICIAL, formulario())).rejects.toThrow(
      "no autorizado",
    );
    expect(editarCliente).not.toHaveBeenCalled();
  });
});
