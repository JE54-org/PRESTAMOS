// R-15, R-12 (T-25): acción de cambiar el dueño de un cliente desde su ficha, con la capa de acceso
// simulada (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { cambiarDuenoCliente, requerirAdministrador, refresh } = vi.hoisted(() => ({
  cambiarDuenoCliente: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/clientes", () => ({ cambiarDuenoCliente }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { cambiarDuenoAccion } from "./acciones";

const CLIENTE = "00000000-0000-4000-8000-000000000e25";
const ANA = "00000000-0000-4000-b000-000000000e25";
const BETO = "00000000-0000-4000-b000-000000000e26";
const INICIAL = { estado: "inicial" } as const;
const RECARGA = {
  estado: "error",
  mensaje: "No se pudo leer el cambio. Recarga la ficha y vuelve a intentar.",
};

function formulario(dueno: string | null): FormData {
  const f = new FormData();
  if (dueno !== null) f.set("dueno", dueno);
  return f;
}

beforeEach(() => {
  cambiarDuenoCliente.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
  cambiarDuenoCliente.mockResolvedValue({ ok: true });
});

describe("T-25: cambiarDuenoAccion", () => {
  it("R-15: pasa el cliente de Ana a Beto con el dueño visto y refresca la ficha", async () => {
    const r = await cambiarDuenoAccion(CLIENTE, ANA, INICIAL, formulario(BETO));
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(cambiarDuenoCliente).toHaveBeenCalledWith(CLIENTE, BETO, ANA);
    expect(refresh).toHaveBeenCalledOnce();
    expect(r).toEqual({ estado: "cambiado" });
  });

  it('R-15: "" es el dueño (tú): el trabajador nuevo va vacío', async () => {
    await cambiarDuenoAccion(CLIENTE, ANA, INICIAL, formulario(""));
    expect(cambiarDuenoCliente).toHaveBeenCalledWith(CLIENTE, null, ANA);
  });

  it("R-15: un cliente tuyo pasa a un trabajador (dueño visto vacío)", async () => {
    await cambiarDuenoAccion(CLIENTE, null, INICIAL, formulario(BETO));
    expect(cambiarDuenoCliente).toHaveBeenCalledWith(CLIENTE, BETO, null);
  });

  it("R-15: si elige el mismo dueño, lo dice sin llamar a la base", async () => {
    expect(await cambiarDuenoAccion(CLIENTE, ANA, INICIAL, formulario(ANA))).toEqual({
      estado: "error",
      mensaje: "El cliente ya es de ese dueño: elige otro.",
    });
    expect(await cambiarDuenoAccion(CLIENTE, null, INICIAL, formulario(""))).toMatchObject({
      estado: "error",
    });
    expect(cambiarDuenoCliente).not.toHaveBeenCalled();
  });

  it("R-01: ids mal formados (cliente, dueño visto o dueño nuevo) no llegan a la base", async () => {
    const casos: [unknown, unknown, FormData][] = [
      ["nada", ANA, formulario(BETO)],
      [CLIENTE.toUpperCase(), ANA, formulario(BETO)],
      [42, ANA, formulario(BETO)],
      [CLIENTE, "nada", formulario(BETO)],
      [CLIENTE, undefined, formulario(BETO)],
      [CLIENTE, { id: ANA }, formulario(BETO)],
      [CLIENTE, ANA, formulario("nada")],
      [CLIENTE, ANA, formulario(`${BETO}' or 1=1`)],
      [CLIENTE, ANA, formulario(null)],
    ];
    for (const [cliente, visto, f] of casos) {
      expect(await cambiarDuenoAccion(cliente, visto, INICIAL, f)).toEqual(RECARGA);
    }
    expect(cambiarDuenoCliente).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-16: el mensaje de la base (solicitud pendiente, dueño cambiado…) llega tal cual, sin refrescar", async () => {
    const mensaje =
      "Este cliente tiene una solicitud de crédito pendiente de Ana: apruébala o recházala antes de cambiar el dueño.";
    cambiarDuenoCliente.mockResolvedValue({ ok: false, mensaje });
    expect(await cambiarDuenoAccion(CLIENTE, ANA, INICIAL, formulario(BETO))).toEqual({
      estado: "error",
      mensaje,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-15: otra falla da un mensaje general", async () => {
    cambiarDuenoCliente.mockResolvedValue({ ok: false });
    expect(await cambiarDuenoAccion(CLIENTE, ANA, INICIAL, formulario(BETO))).toEqual({
      estado: "error",
      mensaje: "No se pudo cambiar el dueño. Intenta de nuevo en un momento.",
    });
  });

  it("R-12: sin administrador no lee ni guarda nada", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(cambiarDuenoAccion(CLIENTE, ANA, INICIAL, formulario(BETO))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(cambiarDuenoCliente).not.toHaveBeenCalled();
  });
});
