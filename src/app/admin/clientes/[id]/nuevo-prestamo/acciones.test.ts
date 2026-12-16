// R-02, R-03, R-15 (T-07d): acción del préstamo nuevo para un cliente que ya existe, con la capa de
// acceso simulada (sin base).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { leerClienteParaPrestamo, crearPrestamoDeCliente, requerirAdministrador, refresh } =
  vi.hoisted(() => ({
    leerClienteParaPrestamo: vi.fn(),
    crearPrestamoDeCliente: vi.fn(),
    requerirAdministrador: vi.fn(),
    refresh: vi.fn(),
  }));
vi.mock("@/lib/servidor/clientes", () => ({ leerClienteParaPrestamo, crearPrestamoDeCliente }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import type { ClienteParaPrestamo } from "@/lib/servidor/clientes";
import { crearPrestamoAccion as accion } from "./acciones";

const CLIENTE = "00000000-0000-4000-8000-000000000d11";
const TRABAJADOR = "00000000-0000-4000-b000-000000000d11";
const OTRO_TRABAJADOR = "00000000-0000-4000-b000-000000000d99";
const INICIAL = { estado: "inicial" } as const;

/** El dueño que vio la pantalla (T-25): el del cliente que devuelve la base, salvo que se cambie. */
let duenoVisto: string | null = null;

/** Como la usa el formulario: con el id del cliente y el dueño visto atados (`bind`). */
const crearPrestamoAccion = (anterior: Parameters<typeof accion>[2], f: FormData) =>
  accion(CLIENTE, duenoVisto, anterior, f);

/** El cliente que devuelve la base; la pantalla lo vio con ese mismo dueño. */
function clienteEnBase(c: ClienteParaPrestamo | null) {
  leerClienteParaPrestamo.mockResolvedValue(c);
  duenoVisto = c?.trabajador?.id ?? null;
}

const DEL_DUENO = { id: CLIENTE, nombre: "Ana", cedula: "1", barrio: "Centro", trabajador: null };
const DE_TRABAJADOR = {
  ...DEL_DUENO,
  trabajador: { id: TRABAJADOR, nombre: "Beto", activo: true },
};

/** Formulario del paso de confirmar: 100.000 a 1 mes, mensual, desde el 1 de diciembre. */
function formulario(cambios: Record<string, string> = {}): FormData {
  const datos: Record<string, string> = {
    monto: "100.000",
    meses: "1",
    frecuencia: "mensual",
    tasa: "10",
    tasaDueno: "",
    desembolso: "2026-12-01",
    ...cambios,
  };
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  vi.useFakeTimers();
  // 15 de diciembre de 2026 a mediodía en Colombia (17:00 UTC).
  vi.setSystemTime(new Date("2026-12-15T17:00:00Z"));
  leerClienteParaPrestamo.mockReset();
  crearPrestamoDeCliente.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
  clienteEnBase(DEL_DUENO);
  crearPrestamoDeCliente.mockResolvedValue({ ok: true, id: "p-nuevo" });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("T-07d: crearPrestamoAccion", () => {
  it("R-02: guarda el préstamo del dueño, refresca y devuelve el resumen del motor", async () => {
    const r = await crearPrestamoAccion(INICIAL, formulario());
    expect(requerirAdministrador).toHaveBeenCalled();
    expect(leerClienteParaPrestamo).toHaveBeenCalledWith(CLIENTE);
    expect(crearPrestamoDeCliente).toHaveBeenCalledOnce();
    const [clienteId, visto, prestamo] = crearPrestamoDeCliente.mock.calls[0];
    expect(clienteId).toBe(CLIENTE);
    expect(visto).toBeNull();
    expect(prestamo).toMatchObject({
      desembolso: "2026-12-01",
      trabajadorId: null,
      tasaDueno: null,
      calculo: { capital: 100_000, total: 110_000, numeroCuotas: 1 },
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(r).toEqual({
      estado: "creado",
      prestamoId: "p-nuevo",
      resumen: {
        total: 110_000,
        numeroCuotas: 1,
        valorCuota: 110_000,
        ultimaCuota: 110_000,
        frecuencia: "mensual",
        primeraCuota: "2027-01-01",
      },
    });
  });

  it("R-15: el préstamo es del trabajador del cliente, leído de la base, no del navegador", async () => {
    clienteEnBase(DE_TRABAJADOR);
    const r = await crearPrestamoAccion(
      INICIAL,
      formulario({ trabajador: OTRO_TRABAJADOR, tasa: "20", tasaDueno: "10" }),
    );
    const prestamo = crearPrestamoDeCliente.mock.calls[0][2];
    expect(prestamo).toMatchObject({ trabajadorId: TRABAJADOR, tasaDueno: 1000 });
    expect(r).toMatchObject({
      estado: "creado",
      resumen: { total: 120_000, reparto: { interesDueno: 10_000, interesTrabajador: 10_000 } },
    });
  });

  it("R-15: si el cliente es del dueño, un trabajador o una tasa del dueño enviados se ignoran", async () => {
    await crearPrestamoAccion(INICIAL, formulario({ trabajador: OTRO_TRABAJADOR, tasaDueno: "5" }));
    expect(crearPrestamoDeCliente.mock.calls[0][2]).toMatchObject({
      trabajadorId: null,
      tasaDueno: null,
    });
  });

  it("R-15: en un cliente de un trabajador la tasa del dueño es obligatoria y no pasa la del cliente", async () => {
    clienteEnBase(DE_TRABAJADOR);
    const sin = await crearPrestamoAccion(INICIAL, formulario({ tasa: "20", tasaDueno: "" }));
    expect(sin).toMatchObject({ estado: "error", errores: { tasaDueno: expect.any(String) } });
    const mayor = await crearPrestamoAccion(INICIAL, formulario({ tasa: "20", tasaDueno: "25" }));
    expect(mayor).toMatchObject({ estado: "error", errores: { tasaDueno: expect.any(String) } });
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });

  it("R-15: no da préstamos a un cliente de un trabajador inactivo", async () => {
    clienteEnBase({
      ...DE_TRABAJADOR,
      trabajador: { id: TRABAJADOR, nombre: "Beto", activo: false },
    });
    const r = await crearPrestamoAccion(INICIAL, formulario({ tasa: "20", tasaDueno: "10" }));
    expect(r).toEqual({
      estado: "error",
      errores: {},
      mensaje:
        "Beto ya no está activo: para darle un préstamo nuevo, pasa el cliente a ti o a otro trabajador en «Cambiar dueño».",
    });
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });

  it("R-01: un cliente que no existe no se guarda", async () => {
    clienteEnBase(null);
    const r = await crearPrestamoAccion(INICIAL, formulario());
    expect(r).toEqual({ estado: "error", errores: {}, mensaje: "No se encontró el cliente." });
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });

  it("R-01: un id atado mal formado (o que no es texto) no llega a la base", async () => {
    const malos: unknown[] = [
      "nada",
      "",
      ` ${CLIENTE} `,
      CLIENTE.toUpperCase(),
      `${CLIENTE}' or 1=1`,
      null,
      undefined,
      42,
      { id: CLIENTE },
    ];
    for (const id of malos) {
      const r = await accion(id, null, INICIAL, formulario());
      expect(r).toEqual({ estado: "error", errores: {}, mensaje: "No se encontró el cliente." });
    }
    expect(requerirAdministrador).toHaveBeenCalledTimes(malos.length);
    expect(leerClienteParaPrestamo).not.toHaveBeenCalled();
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });

  it("R-01: un campo `cliente` en el formulario no cambia el cliente atado", async () => {
    const otro = "00000000-0000-4000-8000-000000000d99";
    await crearPrestamoAccion(INICIAL, formulario({ cliente: otro }));
    expect(leerClienteParaPrestamo).toHaveBeenCalledWith(CLIENTE);
    expect(leerClienteParaPrestamo).not.toHaveBeenCalledWith(otro);
  });

  it("R-03: el desembolso puede ser de antes pero no de mañana (hoy en Colombia)", async () => {
    const manana = await crearPrestamoAccion(INICIAL, formulario({ desembolso: "2026-12-16" }));
    expect(manana).toMatchObject({ estado: "error", errores: { desembolso: expect.any(String) } });
    const hoy = await crearPrestamoAccion(INICIAL, formulario({ desembolso: "2026-12-15" }));
    expect(hoy).toMatchObject({ estado: "creado" });
    const antes = await crearPrestamoAccion(INICIAL, formulario({ desembolso: "2026-06-01" }));
    expect(antes).toMatchObject({ estado: "creado" });
  });

  it("R-03: a las 9 p. m. de Colombia, hoy sigue siendo el mismo día (no la fecha UTC)", async () => {
    vi.setSystemTime(new Date("2026-12-16T02:00:00Z"));
    const r = await crearPrestamoAccion(INICIAL, formulario({ desembolso: "2026-12-16" }));
    expect(r).toMatchObject({ estado: "error", errores: { desembolso: expect.any(String) } });
  });

  it("R-02: valida en el servidor lo que manda el navegador", async () => {
    const r = await crearPrestamoAccion(
      INICIAL,
      formulario({ monto: "", meses: "13", frecuencia: "diaria", tasa: "abc" }),
    );
    expect(r).toMatchObject({
      estado: "error",
      errores: {
        monto: expect.any(String),
        meses: expect.any(String),
        frecuencia: expect.any(String),
        tasa: expect.any(String),
      },
    });
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-15: si la base dice que el cliente o el trabajador ya no está, lo avisa sin refrescar", async () => {
    crearPrestamoDeCliente.mockResolvedValue({ ok: false, motivo: "no-disponible" });
    const r = await crearPrestamoAccion(INICIAL, formulario());
    expect(r).toEqual({
      estado: "error",
      errores: {},
      mensaje: "El cliente o su trabajador ya no está disponible. Recarga la ficha.",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-02: otra falla de la base da un mensaje general", async () => {
    crearPrestamoDeCliente.mockResolvedValue({ ok: false, motivo: "falla" });
    expect(await crearPrestamoAccion(INICIAL, formulario())).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se pudo guardar el préstamo. Intenta de nuevo en un momento.",
    });
  });

  it("R-12: sin administrador no lee ni guarda nada", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(crearPrestamoAccion(INICIAL, formulario())).rejects.toThrow("NEXT_REDIRECT");
    await expect(accion("nada", null, INICIAL, formulario())).rejects.toThrow("NEXT_REDIRECT");
    expect(leerClienteParaPrestamo).not.toHaveBeenCalled();
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });
});

describe("T-07d (probador): crearPrestamoAccion, bordes", () => {
  it("R-15: aunque el navegador mande el trabajador vacío, el préstamo es del trabajador del cliente", async () => {
    clienteEnBase(DE_TRABAJADOR);
    await crearPrestamoAccion(INICIAL, formulario({ trabajador: "", tasa: "20", tasaDueno: "10" }));
    expect(crearPrestamoDeCliente.mock.calls[0][2]).toMatchObject({
      trabajadorId: TRABAJADOR,
      tasaDueno: 1000,
    });
  });

  it("R-15: el préstamo se guarda para el id del cliente leído de la base", async () => {
    clienteEnBase({ ...DEL_DUENO, id: "id-de-la-base" });
    await crearPrestamoAccion(INICIAL, formulario());
    expect(crearPrestamoDeCliente.mock.calls[0][0]).toBe("id-de-la-base");
  });

  it("R-03: un desembolso de hace un año o con otro formato", async () => {
    const viejo = await crearPrestamoAccion(INICIAL, formulario({ desembolso: "2025-12-15" }));
    expect(viejo).toMatchObject({ estado: "creado" });
    const raro = await crearPrestamoAccion(INICIAL, formulario({ desembolso: "15/12/2026" }));
    expect(raro).toMatchObject({ estado: "error", errores: { desembolso: expect.any(String) } });
  });
});

describe("T-25: el dueño no cambió desde que se revisó el préstamo", () => {
  const CAMBIO =
    "El dueño de este cliente cambió mientras revisabas el préstamo. Vuelve a la ficha y revísalo otra vez.";

  it("R-15: si el cliente pasó a otro trabajador, no guarda y lo dice", async () => {
    leerClienteParaPrestamo.mockResolvedValue(DE_TRABAJADOR);
    const r = await accion(CLIENTE, null, INICIAL, formulario({ tasa: "20", tasaDueno: "10" }));
    expect(r).toEqual({ estado: "error", errores: {}, mensaje: CAMBIO });
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });

  it("R-15: si el cliente pasó al dueño, no guarda el préstamo revisado para el trabajador", async () => {
    const r = await accion(
      CLIENTE,
      TRABAJADOR,
      INICIAL,
      formulario({ tasa: "20", tasaDueno: "10" }),
    );
    expect(r).toEqual({ estado: "error", errores: {}, mensaje: CAMBIO });
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });

  it("R-15: manda a la base el dueño visto para que lo compare otra vez", async () => {
    clienteEnBase(DE_TRABAJADOR);
    await crearPrestamoAccion(INICIAL, formulario({ tasa: "20", tasaDueno: "10" }));
    expect(crearPrestamoDeCliente.mock.calls[0][1]).toBe(TRABAJADOR);
  });

  it("R-01: un dueño visto mal formado no llega a la base", async () => {
    for (const malo of [42, "nada", { id: TRABAJADOR }, undefined, TRABAJADOR.toUpperCase()]) {
      const r = await accion(CLIENTE, malo, INICIAL, formulario());
      expect(r).toEqual({ estado: "error", errores: {}, mensaje: CAMBIO });
    }
    expect(leerClienteParaPrestamo).not.toHaveBeenCalled();
    expect(crearPrestamoDeCliente).not.toHaveBeenCalled();
  });

  it("R-15: si la base dice que el dueño cambió (carrera), muestra su mensaje sin refrescar", async () => {
    crearPrestamoDeCliente.mockResolvedValue({ ok: false, motivo: "rechazado", mensaje: CAMBIO });
    const r = await crearPrestamoAccion(INICIAL, formulario());
    expect(r).toEqual({ estado: "error", errores: {}, mensaje: CAMBIO });
    expect(refresh).not.toHaveBeenCalled();
  });
});
