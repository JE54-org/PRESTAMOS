// T-32 · R-16: acciones con las que el trabajador pide y cancela, con la capa de acceso simulada.
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  refresh: vi.fn(),
  requerirTrabajador: vi.fn(),
  cancelarSolicitud: vi.fn(),
  leerMiCliente: vi.fn(),
  leerMiPrestamoParaRenovar: vi.fn(),
  pedirAnulacion: vi.fn(),
  pedirCorreccion: vi.fn(),
  pedirRenovacion: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: m.refresh }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirTrabajador: m.requerirTrabajador }));
vi.mock("@/lib/servidor/solicitudes-cambio", () => m);

import {
  cancelarSolicitudAccion,
  pedirAnulacionAccion,
  pedirCorreccionAccion,
  pedirRenovacionAccion,
} from "./acciones-cambios";

const ID = "00000000-0000-4000-e000-0000000e3200";
const INICIAL = { estado: "inicial" } as const;
const ANA = {
  cedula: "1053456789",
  nombre: "Ana Prueba",
  telefono: "3001112233",
  direccion: "Calle 1 # 2-3",
  barrio: "Centro",
};

function datos(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  for (const f of [m.cancelarSolicitud, m.pedirAnulacion, m.pedirCorreccion, m.pedirRenovacion]) {
    f.mockResolvedValue({ ok: true });
  }
  m.leerMiCliente.mockResolvedValue({ id: ID, ...ANA });
  m.leerMiPrestamoParaRenovar.mockResolvedValue({
    hoy: "2026-12-24",
    prestamo: {
      id: ID,
      saldo: 270_000,
      limite: { desde: "2026-12-08", motivo: "abono" },
    },
  });
});

describe("T-32 · R-06, R-16: pedir una renovación", () => {
  const FORMULARIO = {
    prestamo: ID,
    // Lo que diga el navegador del saldo o de la tasa del dueño no cuenta.
    saldo: "1",
    tasaDueno: "1",
    entregado: "100.000",
    fecha: "2026-12-20",
    meses: "1",
    frecuencia: "semanal",
    tasa: "20",
    nota: "Urgente",
  };

  it("usa el saldo de la base, no lleva tasa del dueño y refresca", async () => {
    expect(await pedirRenovacionAccion(INICIAL, datos(FORMULARIO))).toEqual({ estado: "listo" });
    const [r, nota] = m.pedirRenovacion.mock.calls[0];
    expect(r).toMatchObject({ saldo: 270_000, entregado: 100_000, prestamo: { tasaDueno: null } });
    expect(nota).toBe("Urgente");
    expect(m.refresh).toHaveBeenCalledOnce();
  });

  it("con un dato malo no guarda y dice cuál", async () => {
    const r = await pedirRenovacionAccion(INICIAL, datos({ ...FORMULARIO, fecha: "2026-12-01" }));
    expect(r).toMatchObject({ estado: "error", errores: { fecha: expect.any(String) } });
    expect(m.pedirRenovacion).not.toHaveBeenCalled();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("un préstamo ajeno o ya pagado no está disponible", async () => {
    m.leerMiPrestamoParaRenovar.mockResolvedValue({ hoy: "2026-12-24", prestamo: null });
    expect(await pedirRenovacionAccion(INICIAL, datos(FORMULARIO))).toMatchObject({
      estado: "error",
      mensaje: expect.stringContaining("no está disponible"),
    });
    expect(m.pedirRenovacion).not.toHaveBeenCalled();
  });
});

describe("T-32 · R-01, R-16: pedir corregir datos", () => {
  it("guarda los datos limpios", async () => {
    const f = datos({ cliente: ID, ...ANA, telefono: "300 111 2234", nota: "" });
    expect(await pedirCorreccionAccion(INICIAL, f)).toEqual({ estado: "listo" });
    expect(m.pedirCorreccion).toHaveBeenCalledWith(ID, { ...ANA, telefono: "3001112234" }, null);
  });

  it("sin cambios o con un cliente ajeno no guarda", async () => {
    const f = datos({ cliente: ID, ...ANA });
    expect(await pedirCorreccionAccion(INICIAL, f)).toMatchObject({
      mensaje: "No cambiaste ningún dato del cliente.",
    });
    m.leerMiCliente.mockResolvedValue(null);
    expect(await pedirCorreccionAccion(INICIAL, f)).toMatchObject({ estado: "error" });
    expect(m.pedirCorreccion).not.toHaveBeenCalled();
  });
});

describe("T-32 · R-04, R-16: pedir anular un pago", () => {
  it("exige el motivo", async () => {
    const r = await pedirAnulacionAccion(INICIAL, datos({ abono: ID, motivo: " " }));
    expect(r).toMatchObject({ estado: "error", errores: { motivo: expect.any(String) } });
    expect(m.pedirAnulacion).not.toHaveBeenCalled();
  });

  it("guarda, y si la base dice que no, muestra su mensaje", async () => {
    const f = datos({ abono: ID, motivo: "Era de otro cliente" });
    expect(await pedirAnulacionAccion(INICIAL, f)).toEqual({ estado: "listo" });
    m.pedirAnulacion.mockResolvedValue({ ok: false, motivo: "falla", mensaje: "Ya lo pediste." });
    expect(await pedirAnulacionAccion(INICIAL, f)).toMatchObject({ mensaje: "Ya lo pediste." });
    m.pedirAnulacion.mockResolvedValue({ ok: false, motivo: "no-disponible" });
    expect(await pedirAnulacionAccion(INICIAL, f)).toMatchObject({
      mensaje: "Ese pago no está disponible. Recarga la página.",
    });
    expect(m.refresh).toHaveBeenCalledOnce();
  });
});

describe("T-32 · R-16: cancelar", () => {
  it.each(["credito", "pago", "cambio"])("cancela un %s y refresca", async (origen) => {
    const r = await cancelarSolicitudAccion(INICIAL, datos({ origen, id: ID }));
    expect(r).toEqual({ estado: "listo" });
    expect(m.cancelarSolicitud).toHaveBeenCalledWith(origen, ID);
    expect(m.refresh).toHaveBeenCalledOnce();
  });

  it("un origen o un id inventado no llega a la base", async () => {
    await cancelarSolicitudAccion(INICIAL, datos({ origen: "prestamo", id: ID }));
    const r = await cancelarSolicitudAccion(INICIAL, datos({ origen: "pago", id: "1" }));
    expect(r.estado).toBe("error");
    expect(m.cancelarSolicitud).not.toHaveBeenCalled();
  });
});

it("R-12: sin sesión de trabajador ninguna acción lee ni guarda", async () => {
  m.requerirTrabajador.mockRejectedValue(new Error("NEXT_REDIRECT"));
  for (const accion of [
    pedirRenovacionAccion,
    pedirCorreccionAccion,
    pedirAnulacionAccion,
    cancelarSolicitudAccion,
  ]) {
    await expect(accion(INICIAL, datos({ origen: "pago", id: ID }))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
  }
  expect(m.leerMiCliente).not.toHaveBeenCalled();
  expect(m.leerMiPrestamoParaRenovar).not.toHaveBeenCalled();
  expect(m.cancelarSolicitud).not.toHaveBeenCalled();
});
