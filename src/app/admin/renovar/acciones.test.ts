// R-06 (T-04): acciones de renovar y deshacer la renovación, con la capa de acceso simulada (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrestamoParaRenovar } from "@/lib/renovacion";

const {
  leerPrestamoParaRenovar,
  renovarPrestamo,
  corregirRenovacion,
  anularRenovacion,
  requerirAdministrador,
  refresh,
} = vi.hoisted(() => ({
  leerPrestamoParaRenovar: vi.fn(),
  renovarPrestamo: vi.fn(),
  corregirRenovacion: vi.fn(),
  anularRenovacion: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/renovaciones", () => ({
  leerPrestamoParaRenovar,
  renovarPrestamo,
  corregirRenovacion,
  anularRenovacion,
}));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { corregirRenovacionAccion, deshacerRenovacionAccion, renovarAccion } from "./acciones";

const PRESTAMO = "00000000-0000-4000-9000-000000000801";
const TRABAJADOR = "00000000-0000-4000-b000-000000000081";
const OTRO_TRABAJADOR = "00000000-0000-4000-b000-000000000099";
const HOY = "2026-12-15";
const INICIAL = { estado: "inicial" } as const;

const DEL_DUENO: PrestamoParaRenovar = {
  id: PRESTAMO,
  ciclo: 1,
  cliente: { nombre: "Ana", cedula: "1", barrio: "Centro" },
  trabajador: null,
  saldo: 170_000,
  interesTrabajadorPendiente: 0,
  meses: 1,
  frecuencia: "semanal",
  tasa: 1000,
  tasaDueno: null,
  desembolso: "2026-11-25",
  limite: { desde: "2026-12-01", motivo: "abono" },
  deshacer: null,
};

const DE_TRABAJADOR: PrestamoParaRenovar = {
  ...DEL_DUENO,
  trabajador: { id: TRABAJADOR, nombre: "Beto", activo: true },
  tasa: 2000,
  tasaDueno: 1000,
};

/** Formulario de la pantalla: caso de referencia E-01 (170.000 + 130.000). */
function formulario(cambios: Record<string, string> = {}): FormData {
  const datos: Record<string, string> = {
    prestamo: PRESTAMO,
    saldo: "170000",
    entregado: "130.000",
    fecha: HOY,
    meses: "1",
    frecuencia: "semanal",
    tasa: "10",
    tasaDueno: "",
    ...cambios,
  };
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  leerPrestamoParaRenovar.mockReset();
  renovarPrestamo.mockReset();
  corregirRenovacion.mockReset();
  anularRenovacion.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
  leerPrestamoParaRenovar.mockResolvedValue({ hoy: HOY, prestamo: DEL_DUENO });
});

describe("R-06: renovarAccion", () => {
  it("R-06 (E-01): renueva con fecha de hoy, refresca y devuelve el ciclo nuevo", async () => {
    renovarPrestamo.mockResolvedValue({ ok: true, ciclo: 2 });
    const r = await renovarAccion(INICIAL, formulario({ prestamo: ` ${PRESTAMO} ` }));
    expect(leerPrestamoParaRenovar).toHaveBeenCalledWith(PRESTAMO);
    expect(renovarPrestamo).toHaveBeenCalledOnce();
    const enviado = renovarPrestamo.mock.calls[0][0];
    expect(enviado).toMatchObject({ prestamoId: PRESTAMO, entregado: 130_000, saldo: 170_000 });
    expect(enviado.prestamo.desembolso).toBe(HOY);
    expect(enviado.prestamo.calculo).toMatchObject({ capital: 300_000, total: 330_000 });
    expect(enviado.prestamo.trabajadorId).toBeNull();
    expect(refresh).toHaveBeenCalledOnce();
    expect(r).toEqual({
      estado: "renovado",
      ciclo: 2,
      capital: 300_000,
      total: 330_000,
      fecha: HOY,
    });
  });

  it("R-06 (T-31): renueva con la fecha elegida", async () => {
    renovarPrestamo.mockResolvedValue({ ok: true, ciclo: 2 });
    const r = await renovarAccion(INICIAL, formulario({ fecha: "2026-12-01" }));
    const { prestamo } = renovarPrestamo.mock.calls[0][0];
    expect(prestamo.desembolso).toBe("2026-12-01");
    expect(prestamo.cuotas[0].vence).toBe("2026-12-08");
    expect(r).toMatchObject({ estado: "renovado", fecha: "2026-12-01" });
  });

  it.each([
    ["2026-12-16", /después de hoy/],
    ["2026-11-30", /antes del último abono/],
    ["", /Elige la fecha/],
  ])("R-06 (T-31): con fecha «%s» no llega a la base", async (fecha, error) => {
    const r = await renovarAccion(INICIAL, formulario({ fecha }));
    expect(r).toMatchObject({ estado: "error", errores: { fecha: expect.stringMatching(error) } });
    expect(renovarPrestamo).not.toHaveBeenCalled();
  });

  it("R-06: un préstamo que ya no está activo no se renueva", async () => {
    leerPrestamoParaRenovar.mockResolvedValue({ hoy: HOY, prestamo: null });
    const r = await renovarAccion(INICIAL, formulario());
    expect(r).toEqual({
      estado: "error",
      errores: {},
      mensaje: "Este préstamo ya no está activo.",
    });
    expect(renovarPrestamo).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([["0"], [""], ["-5000"]])(
    "R-06: sin dinero nuevo («%s») no llega a la base",
    async (entregado) => {
      const r = await renovarAccion(INICIAL, formulario({ entregado }));
      expect(r).toMatchObject({ estado: "error", errores: { entregado: expect.any(String) } });
      expect(renovarPrestamo).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it("R-06: sin saldo visto (pagado o campo manipulado) no se renueva: es un préstamo nuevo", async () => {
    const r = await renovarAccion(INICIAL, formulario({ saldo: "abc" }));
    expect(r).toMatchObject({ estado: "error", mensaje: expect.stringMatching(/préstamo nuevo/) });
    expect(renovarPrestamo).not.toHaveBeenCalled();
  });

  it("R-15: el dueño del préstamo sale de la base, no del navegador", async () => {
    leerPrestamoParaRenovar.mockResolvedValue({ hoy: HOY, prestamo: DE_TRABAJADOR });
    renovarPrestamo.mockResolvedValue({ ok: true, ciclo: 2 });
    await renovarAccion(
      INICIAL,
      formulario({ tasa: "20", tasaDueno: "10", trabajador: OTRO_TRABAJADOR }),
    );
    expect(renovarPrestamo).toHaveBeenCalledOnce();
    const enviado = renovarPrestamo.mock.calls[0][0];
    expect(enviado.prestamo.trabajadorId).toBe(TRABAJADOR);
    expect(enviado.prestamo.tasaDueno).toBe(1000);
  });

  it("R-15: el préstamo de un trabajador pide la tasa del dueño, no mayor que la del cliente", async () => {
    leerPrestamoParaRenovar.mockResolvedValue({ hoy: HOY, prestamo: DE_TRABAJADOR });
    expect(await renovarAccion(INICIAL, formulario({ tasa: "20", tasaDueno: "" }))).toMatchObject({
      estado: "error",
      errores: { tasaDueno: expect.any(String) },
    });
    expect(await renovarAccion(INICIAL, formulario({ tasa: "10", tasaDueno: "20" }))).toMatchObject(
      { estado: "error", errores: { tasaDueno: expect.any(String) } },
    );
    expect(renovarPrestamo).not.toHaveBeenCalled();
  });

  it("R-06: el mensaje de la base se muestra; sin mensaje, uno genérico", async () => {
    renovarPrestamo.mockResolvedValue({ ok: false, mensaje: "El saldo cambió: vuelve a cargar." });
    expect(await renovarAccion(INICIAL, formulario())).toEqual({
      estado: "error",
      errores: {},
      mensaje: "El saldo cambió: vuelve a cargar.",
    });
    renovarPrestamo.mockResolvedValue({ ok: false });
    expect(await renovarAccion(INICIAL, formulario())).toMatchObject({
      mensaje: expect.stringMatching(/No se pudo renovar/),
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no lee, no valida ni guarda", async () => {
    requerirAdministrador.mockRejectedValue(new Error("redirect"));
    await expect(renovarAccion(INICIAL, formulario())).rejects.toThrow("redirect");
    expect(leerPrestamoParaRenovar).not.toHaveBeenCalled();
    expect(renovarPrestamo).not.toHaveBeenCalled();
  });
});

describe("R-06 (T-31): corregirRenovacionAccion", () => {
  // El ciclo 2 se renovó el 10 con 130.000 cuando debía 170.000; el ciclo 1 tuvo un abono el 5.
  const RENOVADO: PrestamoParaRenovar = {
    ...DEL_DUENO,
    ciclo: 2,
    saldo: 330_000,
    desembolso: "2026-12-10",
    limite: { desde: "2026-12-10", motivo: "desembolso" },
    deshacer: {
      eventoId: 9,
      fecha: "2026-12-10",
      entregado: 130_000,
      saldoAnterior: 170_000,
      limite: { desde: "2026-12-05", motivo: "abono" },
      interesTrabajadorArrastrado: 0,
    },
  };
  const correccion = (cambios: Record<string, string> = {}) =>
    formulario({ evento: "9", entregado: "30.000", fecha: "2026-12-05", ...cambios });

  beforeEach(() => {
    leerPrestamoParaRenovar.mockResolvedValue({ hoy: HOY, prestamo: RENOVADO });
  });

  it("con la pantalla vieja va el evento que se vio, no el de ahora (la base lo compara)", async () => {
    corregirRenovacion.mockResolvedValue({ ok: true, ciclo: 2 });
    await corregirRenovacionAccion(INICIAL, correccion({ evento: "7" }));
    expect(corregirRenovacion.mock.calls[0][1]).toBe(7);
  });

  it("corrige monto y fecha con el límite del ciclo anterior, no el del vigente", async () => {
    corregirRenovacion.mockResolvedValue({ ok: true, ciclo: 2 });
    const r = await corregirRenovacionAccion(INICIAL, correccion());
    expect(corregirRenovacion).toHaveBeenCalledOnce();
    const [enviado, evento] = corregirRenovacion.mock.calls[0];
    expect(evento).toBe(9);
    expect(enviado).toMatchObject({ prestamoId: PRESTAMO, entregado: 30_000, saldo: 170_000 });
    expect(enviado.prestamo.desembolso).toBe("2026-12-05");
    expect(renovarPrestamo).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledOnce();
    expect(r).toEqual({
      estado: "corregido",
      ciclo: 2,
      capital: 200_000,
      total: 220_000,
      fecha: "2026-12-05",
    });
  });

  it("una fecha antes del último abono del ciclo anterior no llega a la base", async () => {
    const r = await corregirRenovacionAccion(INICIAL, correccion({ fecha: "2026-12-04" }));
    expect(r).toMatchObject({ errores: { fecha: expect.stringMatching(/último abono/) } });
    expect(corregirRenovacion).not.toHaveBeenCalled();
  });

  it("si ya no se puede deshacer (tiene abonos) tampoco se corrige", async () => {
    leerPrestamoParaRenovar.mockResolvedValue({
      hoy: HOY,
      prestamo: { ...RENOVADO, deshacer: null },
    });
    const r = await corregirRenovacionAccion(INICIAL, correccion());
    expect(r).toMatchObject({ estado: "error", mensaje: expect.stringMatching(/tiene abonos/) });
    leerPrestamoParaRenovar.mockResolvedValue({ hoy: HOY, prestamo: null });
    expect(await corregirRenovacionAccion(INICIAL, correccion())).toMatchObject({
      mensaje: "Este préstamo ya no está activo.",
    });
    expect(corregirRenovacion).not.toHaveBeenCalled();
  });

  it("el mensaje de la base se muestra; sin mensaje, uno genérico", async () => {
    corregirRenovacion.mockResolvedValue({ ok: false, mensaje: "La renovación cambió." });
    expect(await corregirRenovacionAccion(INICIAL, correccion())).toMatchObject({
      mensaje: "La renovación cambió.",
    });
    corregirRenovacion.mockResolvedValue({ ok: false });
    expect(await corregirRenovacionAccion(INICIAL, correccion())).toMatchObject({
      mensaje: expect.stringMatching(/No se pudo corregir/),
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no lee ni corrige", async () => {
    requerirAdministrador.mockRejectedValue(new Error("redirect"));
    await expect(corregirRenovacionAccion(INICIAL, correccion())).rejects.toThrow("redirect");
    expect(leerPrestamoParaRenovar).not.toHaveBeenCalled();
    expect(corregirRenovacion).not.toHaveBeenCalled();
  });
});

describe("R-06: deshacerRenovacionAccion", () => {
  function deshacer(datos: Record<string, string>): FormData {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return f;
  }

  it("R-06: deshace con el motivo limpio y refresca", async () => {
    anularRenovacion.mockResolvedValue({ ok: true, ciclo: 1 });
    const r = await deshacerRenovacionAccion(
      INICIAL,
      deshacer({ prestamo: PRESTAMO, motivo: "  Me equivoqué de cliente " }),
    );
    expect(anularRenovacion).toHaveBeenCalledWith(PRESTAMO, "Me equivoqué de cliente");
    expect(refresh).toHaveBeenCalledOnce();
    expect(r).toEqual({ estado: "deshecho" });
  });

  it.each([[""], ["  x "]])("R-06: sin motivo válido («%s») no llega a la base", async (motivo) => {
    const r = await deshacerRenovacionAccion(INICIAL, deshacer({ prestamo: PRESTAMO, motivo }));
    expect(r).toMatchObject({ estado: "error", mensaje: expect.stringMatching(/por qué/) });
    expect(anularRenovacion).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-06: el mensaje de la base se muestra (p. ej. ya tiene abonos); sin mensaje, uno genérico", async () => {
    const datos = deshacer({ prestamo: PRESTAMO, motivo: "fue un error" });
    const conAbonos = "La renovación ya tiene abonos: anúlalos primero si fueron un error.";
    anularRenovacion.mockResolvedValue({ ok: false, mensaje: conAbonos });
    expect(await deshacerRenovacionAccion(INICIAL, datos)).toEqual({
      estado: "error",
      mensaje: conAbonos,
    });
    anularRenovacion.mockResolvedValue({ ok: false });
    expect(await deshacerRenovacionAccion(INICIAL, datos)).toEqual({
      estado: "error",
      mensaje: expect.stringMatching(/No se pudo deshacer/),
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-12: sin administrador no deshace", async () => {
    requerirAdministrador.mockRejectedValue(new Error("redirect"));
    await expect(
      deshacerRenovacionAccion(INICIAL, deshacer({ prestamo: PRESTAMO, motivo: "fue un error" })),
    ).rejects.toThrow("redirect");
    expect(anularRenovacion).not.toHaveBeenCalled();
  });
});
