// R-17: la acción del servidor de las metas, con la capa de acceso simulada (sin base).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { crearMeta, editarMeta, fechaDeMeta, requerirAdministrador, refresh } = vi.hoisted(() => ({
  crearMeta: vi.fn(),
  editarMeta: vi.fn(),
  fechaDeMeta: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/metas", () => ({ crearMeta, editarMeta, fechaDeMeta }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { guardarMetaAccion } from "./acciones";

const INICIAL = { estado: "inicial" } as const;
const ID = "0a1b2c3d-0000-4000-a000-000000000001";

function formulario(datos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

const BUENA = { nombre: " Arranque  2027 ", monto: "10.000.000", fechaLimite: "2027-01-01" };
const LIMPIA = { nombre: "Arranque 2027", monto: 10_000_000, fechaLimite: "2027-01-01" };

beforeEach(() => {
  // 10 de diciembre de 2026, mediodía en Colombia.
  vi.useFakeTimers({ now: new Date("2026-12-10T17:00:00Z"), toFake: ["Date"] });
  for (const f of [crearMeta, editarMeta, fechaDeMeta, requerirAdministrador, refresh]) {
    f.mockReset();
  }
});

afterEach(() => {
  vi.useRealTimers();
});

describe("R-17: guardarMetaAccion (crear)", () => {
  it("R-17: crea con los datos limpios, refresca y cuenta los guardados", async () => {
    crearMeta.mockResolvedValue({ ok: true });
    const r = await guardarMetaAccion(INICIAL, formulario(BUENA));
    expect(crearMeta).toHaveBeenCalledWith(LIMPIA);
    expect(editarMeta).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ estado: "guardada", nombre: "Arranque 2027", vez: 1 });
    expect(await guardarMetaAccion(r, formulario(BUENA))).toMatchObject({ vez: 2 });
  });

  it("R-17: con datos inválidos devuelve los errores y no guarda", async () => {
    const r = await guardarMetaAccion(
      INICIAL,
      formulario({ nombre: "", monto: "0", fechaLimite: "2026-12-09" }),
    );
    expect(r).toMatchObject({
      estado: "error",
      errores: {
        nombre: expect.any(String),
        monto: expect.any(String),
        fechaLimite: expect.any(String),
      },
    });
    expect(crearMeta).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-17: la fecha de hoy en Colombia se acepta", async () => {
    crearMeta.mockResolvedValue({ ok: true });
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, fechaLimite: "2026-12-10" }));
    expect(r.estado).toBe("guardada");
  });

  it("R-17: si la base rechaza la fecha, el error va en el campo", async () => {
    crearMeta.mockResolvedValue({ ok: false, motivo: "fecha-pasada" });
    expect(await guardarMetaAccion(INICIAL, formulario(BUENA))).toEqual({
      estado: "error",
      errores: { fechaLimite: expect.any(String) },
    });
  });

  it("R-17: una falla al guardar → mensaje general, sin refrescar", async () => {
    crearMeta.mockResolvedValue({ ok: false, motivo: "falla" });
    const r = await guardarMetaAccion(INICIAL, formulario(BUENA));
    expect(r).toMatchObject({ estado: "error", errores: {}, mensaje: expect.any(String) });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12 · R-17: sin administrador no valida ni guarda", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(guardarMetaAccion(INICIAL, formulario(BUENA))).rejects.toThrow("NEXT_REDIRECT");
    expect(crearMeta).not.toHaveBeenCalled();
    expect(fechaDeMeta).not.toHaveBeenCalled();
  });
});

describe("R-17: guardarMetaAccion (editar)", () => {
  it("R-17: con id edita esa meta", async () => {
    fechaDeMeta.mockResolvedValue("2027-01-01");
    editarMeta.mockResolvedValue({ ok: true });
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }));
    expect(editarMeta).toHaveBeenCalledWith(ID, LIMPIA);
    expect(crearMeta).not.toHaveBeenCalled();
    expect(r.estado).toBe("guardada");
  });

  it("R-17: una meta vencida se edita sin cambiarle la fecha, pero no se mueve a otra pasada", async () => {
    fechaDeMeta.mockResolvedValue("2026-11-01");
    editarMeta.mockResolvedValue({ ok: true });
    const misma = await guardarMetaAccion(
      INICIAL,
      formulario({ ...BUENA, id: ID, fechaLimite: "2026-11-01" }),
    );
    expect(misma.estado).toBe("guardada");
    const otra = await guardarMetaAccion(
      INICIAL,
      formulario({ ...BUENA, id: ID, fechaLimite: "2026-11-02" }),
    );
    expect(otra).toMatchObject({ estado: "error", errores: { fechaLimite: expect.any(String) } });
    expect(editarMeta).toHaveBeenCalledTimes(1);
  });

  it("R-17: un id mal formado no llega a la base", async () => {
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: "1 or 1=1" }));
    expect(r).toMatchObject({ estado: "error", mensaje: expect.any(String) });
    expect(fechaDeMeta).not.toHaveBeenCalled();
    expect(editarMeta).not.toHaveBeenCalled();
  });

  it("R-17: si la meta ya no existe, lo dice y no guarda", async () => {
    fechaDeMeta.mockResolvedValue(null);
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }));
    expect(r).toMatchObject({ estado: "error", mensaje: expect.stringContaining("ya no existe") });
    expect(editarMeta).not.toHaveBeenCalled();
  });

  it("R-17: si al editar no se actualizó nada → ya no existe", async () => {
    fechaDeMeta.mockResolvedValue("2027-01-01");
    editarMeta.mockResolvedValue({ ok: false, motivo: "no-existe" });
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }));
    expect(r).toMatchObject({ estado: "error", mensaje: expect.stringContaining("ya no existe") });
    expect(refresh).not.toHaveBeenCalled();
  });
});

// Probador T-16 ---------------------------------------------------------------------------------

describe("R-17: guardarMetaAccion, bordes (probador T-16)", () => {
  it("R-17: un id vacío crea una meta nueva", async () => {
    crearMeta.mockResolvedValue({ ok: true });
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: "" }));
    expect(r.estado).toBe("guardada");
    expect(crearMeta).toHaveBeenCalledWith(LIMPIA);
    expect(fechaDeMeta).not.toHaveBeenCalled();
    expect(editarMeta).not.toHaveBeenCalled();
  });

  it("R-12 · R-17: al editar sin administrador no lee ni guarda la meta", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(fechaDeMeta).not.toHaveBeenCalled();
    expect(editarMeta).not.toHaveBeenCalled();
  });

  it("R-17: al editar, la fecha rechazada por la base va en el campo", async () => {
    fechaDeMeta.mockResolvedValue("2027-01-01");
    editarMeta.mockResolvedValue({ ok: false, motivo: "fecha-pasada" });
    expect(await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }))).toEqual({
      estado: "error",
      errores: { fechaLimite: "La fecha límite no puede ser antes de hoy." },
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-17: al editar, una falla da el mensaje general (no 'ya no existe')", async () => {
    fechaDeMeta.mockResolvedValue("2027-01-01");
    editarMeta.mockResolvedValue({ ok: false, motivo: "falla" });
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }));
    expect(r).toMatchObject({ estado: "error", mensaje: expect.stringContaining("No se pudo") });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-17: si leer la meta falla, mensaje general y no se guarda (revisor T-16)", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    fechaDeMeta.mockRejectedValue(new Error("No se pudo leer la meta"));
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }));
    expect(r).toEqual({
      estado: "error",
      errores: {},
      mensaje: expect.stringContaining("No se pudo"),
    });
    expect(editarMeta).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    consola.mockRestore();
  });

  it("R-12 · R-17: un redirect de Next al leer la meta sube", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/;307;",
    });
    fechaDeMeta.mockRejectedValue(redirect);
    await expect(guardarMetaAccion(INICIAL, formulario({ ...BUENA, id: ID }))).rejects.toBe(
      redirect,
    );
  });

  it("R-17: la fecha anterior sale de la base, no del formulario", async () => {
    fechaDeMeta.mockResolvedValue("2027-01-01");
    const r = await guardarMetaAccion(
      INICIAL,
      formulario({ ...BUENA, id: ID, fechaLimite: "2026-11-01", fechaAnterior: "2026-11-01" }),
    );
    expect(r).toMatchObject({ estado: "error", errores: { fechaLimite: expect.any(String) } });
    expect(fechaDeMeta).toHaveBeenCalledWith(ID);
    expect(editarMeta).not.toHaveBeenCalled();
  });

  it("R-17: después de un error, el siguiente guardado vuelve a contar desde 1", async () => {
    crearMeta.mockResolvedValue({ ok: true });
    const r = await guardarMetaAccion(
      { estado: "error", errores: { monto: "x" } },
      formulario(BUENA),
    );
    expect(r).toEqual({ estado: "guardada", nombre: "Arranque 2027", vez: 1 });
  });

  it("R-17: hoy es el de Colombia aunque en UTC ya sea mañana", async () => {
    // 11 de dic 03:30 UTC = 10 de dic 22:30 en Colombia.
    vi.setSystemTime(new Date("2026-12-11T03:30:00Z"));
    crearMeta.mockResolvedValue({ ok: true });
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, fechaLimite: "2026-12-10" }));
    expect(r.estado).toBe("guardada");
  });

  it("R-17: justo antes de medianoche en Colombia, su día todavía vale", async () => {
    // 10 de dic 03:00 UTC = 9 de dic 22:00 en Colombia: el 9 todavía vale.
    vi.setSystemTime(new Date("2026-12-10T03:00:00Z"));
    crearMeta.mockResolvedValue({ ok: true });
    const r = await guardarMetaAccion(INICIAL, formulario({ ...BUENA, fechaLimite: "2026-12-09" }));
    expect(r.estado).toBe("guardada");
  });
});
