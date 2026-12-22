// R-01, R-02: la acción del servidor del alta de clientes (con préstamo o sin él), con la capa de
// acceso simulada (sin base).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { crearCliente, crearClienteConPrestamo, requerirAdministrador } = vi.hoisted(() => ({
  crearCliente: vi.fn(),
  crearClienteConPrestamo: vi.fn(),
  requerirAdministrador: vi.fn(),
}));
vi.mock("@/lib/servidor/clientes", () => ({ crearCliente, crearClienteConPrestamo }));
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
  crearClienteConPrestamo.mockReset();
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
    expect(crearCliente).toHaveBeenCalledWith(
      {
        cedula: "1053456789",
        nombre: "Rosa Benítez",
        telefono: "3001234567",
        direccion: "Calle 10 # 4-20",
        barrio: "La Esperanza",
      },
      null,
    );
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

// Préstamo del caso E-01: 300.000 a 1 mes semanal al 10 %, entregado el 1 de diciembre.
const PRESTAMO = {
  con_prestamo: "si",
  monto: "300.000",
  meses: "1",
  frecuencia: "semanal",
  tasa: "10",
  desembolso: "2026-12-01",
};

describe("R-02: crearClienteAccion con préstamo", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 7 de diciembre de 2026, 10:00 en Colombia (UTC−5).
    vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("R-02: guarda cliente y préstamo juntos con el cálculo del motor y sus cuotas", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-p" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO }));
    expect(crearCliente).not.toHaveBeenCalled();
    expect(crearClienteConPrestamo).toHaveBeenCalledTimes(1);
    const [cliente, prestamo] = crearClienteConPrestamo.mock.calls[0];
    expect(cliente).toMatchObject({ cedula: "1053456789", nombre: "Rosa Benítez" });
    expect(prestamo).toMatchObject({
      datos: { capital: 300_000, meses: 1, frecuencia: "semanal", tasa: 1000 },
      desembolso: "2026-12-01",
      calculo: { total: 330_000, numeroCuotas: 4, valorCuota: 82_500, ultimaCuota: 82_500 },
    });
    expect(prestamo.cuotas.map((c: { vence: string }) => c.vence)).toEqual([
      "2026-12-08",
      "2026-12-15",
      "2026-12-22",
      "2026-12-29",
    ]);
    expect(r).toEqual({
      estado: "creado",
      id: "id-p",
      nombre: "Rosa Benítez",
      pin: "6789",
      prestamo: {
        total: 330_000,
        numeroCuotas: 4,
        valorCuota: 82_500,
        ultimaCuota: 82_500,
        frecuencia: "semanal",
        primeraCuota: "2026-12-08",
      },
    });
  });

  it("R-02: sin la casilla marcada no crea préstamo aunque lleguen sus campos", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-s" });
    const sinCasilla: Record<string, string> = { ...PRESTAMO };
    delete sinCasilla.con_prestamo;
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...sinCasilla }));
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
    expect(r).toEqual({ estado: "creado", id: "id-s", nombre: "Rosa Benítez", pin: "6789" });
  });

  it("R-02: errores del cliente y del préstamo juntos, sin guardar nada", async () => {
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, barrio: "", ...PRESTAMO, monto: "", meses: "13" }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: {
        barrio: "Escribe el barrio.",
        monto: "Escribe el monto a prestar.",
        meses: "El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).",
      },
    });
    expect(crearCliente).not.toHaveBeenCalled();
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
  });

  it("R-02: el desembolso no puede ser después de hoy en Colombia", async () => {
    // 8 de diciembre a las 3:00 UTC todavía es 7 de diciembre en Colombia.
    vi.setSystemTime(new Date("2026-12-08T03:00:00Z"));
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...PRESTAMO, desembolso: "2026-12-08" }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: { desembolso: "El desembolso no puede ser después de hoy." },
    });
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
  });

  it("R-01: con préstamo, la cédula repetida sigue siendo error de la cédula", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: false, motivo: "cedula-repetida" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO }));
    expect(r).toEqual({ estado: "error", errores: { cedula: "Esa cédula ya está registrada." } });
  });

  it("R-02: una falla al guardar dice que no quedó ni el cliente ni el préstamo", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: false, motivo: "falla" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO }));
    expect(r).toEqual({
      estado: "error",
      errores: {},
      mensaje: "No se pudo guardar el cliente ni el préstamo. Intenta de nuevo en un momento.",
    });
  });
});

describe("R-02: crearClienteAccion con préstamo, bordes (probador T-07b)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("R-02: la casilla solo cuenta con el valor 'si' (no 'on' ni 'no')", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-c" });
    for (const valor of ["on", "no", ""]) {
      await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO, con_prestamo: valor }));
    }
    expect(crearCliente).toHaveBeenCalledTimes(3);
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
  });

  it("R-02: guarda el cliente con todos sus datos limpios junto al préstamo", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-p" });
    await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO }));
    expect(crearClienteConPrestamo.mock.calls[0][0]).toEqual({
      cedula: "1053456789",
      nombre: "Rosa Benítez",
      telefono: "3001234567",
      direccion: "Calle 10 # 4-20",
      barrio: "La Esperanza",
    });
  });

  it("R-02 · E-01: el resumen distingue la cuota de la última ajustada (1.000.000 a 3 meses)", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-q" });
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...PRESTAMO, monto: "1.000.000", meses: "3" }),
    );
    expect(r).toMatchObject({
      estado: "creado",
      prestamo: {
        total: 1_300_000,
        numeroCuotas: 12,
        valorCuota: 108_400,
        ultimaCuota: 107_600,
        frecuencia: "semanal",
        primeraCuota: "2026-12-08",
      },
    });
  });

  it("R-02: el resumen lleva la frecuencia elegida (mensual)", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-m" });
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...PRESTAMO, frecuencia: "mensual" }),
    );
    expect(r).toMatchObject({
      prestamo: { frecuencia: "mensual", numeroCuotas: 1, primeraCuota: "2027-01-01" },
    });
  });

  it("R-02: cliente válido y préstamo inválido → solo errores del préstamo, sin guardar", async () => {
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...PRESTAMO, frecuencia: "diaria", tasa: "" }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: {
        frecuencia: "Elige la frecuencia de pago.",
        tasa: "Escribe el interés mensual.",
      },
    });
    expect(crearCliente).not.toHaveBeenCalled();
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
  });

  it("R-02: el desembolso de hoy en Colombia se acepta aunque en UTC ya sea mañana", async () => {
    vi.setSystemTime(new Date("2026-12-08T04:59:00Z"));
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-h" });
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...PRESTAMO, desembolso: "2026-12-07" }),
    );
    expect(r.estado).toBe("creado");
  });

  it("R-02: con préstamo, si la capa de acceso lanza el error sube", async () => {
    crearClienteConPrestamo.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(
      crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO })),
    ).rejects.toThrow("NEXT_REDIRECT");
  });

  it("R-02 · R-12: sin administrador no se guarda el préstamo", async () => {
    requerirAdministrador.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(
      crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
  });
});

// R-15 (T-13): alta de cliente con un préstamo de un trabajador.
describe("R-15: crearClienteAccion con trabajador", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const DE_TRABAJADOR = {
    ...PRESTAMO,
    monto: "100.000",
    frecuencia: "mensual",
    tasa: "20",
    trabajador: "00000000-0000-4000-b000-000000000001",
    tasaDueno: "10",
  };

  it("R-15: guarda el trabajador y la tasa del dueño, y el resumen trae el reparto", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-t" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...DE_TRABAJADOR }));
    expect(crearClienteConPrestamo.mock.calls[0][1]).toMatchObject({
      trabajadorId: "00000000-0000-4000-b000-000000000001",
      tasaDueno: 1000,
      interesDueno: 10_000,
      calculo: { total: 120_000 },
    });
    expect(r).toMatchObject({
      estado: "creado",
      prestamo: { total: 120_000, reparto: { interesDueno: 10_000, interesTrabajador: 10_000 } },
    });
  });

  it("R-15: un préstamo del dueño no trae reparto en el resumen", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-p" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...PRESTAMO }));
    expect(r.estado === "creado" && r.prestamo).not.toHaveProperty("reparto");
  });

  it("R-15: trabajador no disponible → error en el campo del trabajador", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: false, motivo: "trabajador-no-disponible" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, ...DE_TRABAJADOR }));
    expect(r).toEqual({
      estado: "error",
      errores: { trabajador: "Ese trabajador ya no está disponible. Elige otro." },
    });
  });

  it("R-15: la tasa del dueño mayor que la del cliente no se guarda", async () => {
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...DE_TRABAJADOR, tasaDueno: "30" }),
    );
    expect(r).toMatchObject({ estado: "error", errores: { tasaDueno: expect.any(String) } });
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
  });
});

describe("T-18: dueño del cliente en el alta sin préstamo (R-01, R-15)", () => {
  const TRABAJADOR = "00000000-0000-4000-b000-000000000001";

  it("T-18: sin el campo o vacío, el cliente es del dueño (null)", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-1" });
    await crearClienteAccion(INICIAL, formulario({ ...BUENO, trabajador: "" }));
    expect(crearCliente).toHaveBeenLastCalledWith(expect.any(Object), null);
  });

  it("T-18: con un trabajador, el cliente queda de él", async () => {
    crearCliente.mockResolvedValue({ ok: true, id: "id-1" });
    await crearClienteAccion(INICIAL, formulario({ ...BUENO, trabajador: ` ${TRABAJADOR} ` }));
    expect(crearCliente).toHaveBeenCalledWith(expect.any(Object), TRABAJADOR);
  });

  it("T-18: un id de trabajador mal formado se rechaza sin tocar la base", async () => {
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, trabajador: "x' or 1=1" }));
    expect(r).toEqual({
      estado: "error",
      errores: { trabajador: "Elige de quién es el cliente." },
    });
    expect(crearCliente).not.toHaveBeenCalled();
  });

  it("T-18: trabajador inactivo o inexistente → error en el campo trabajador", async () => {
    crearCliente.mockResolvedValue({ ok: false, motivo: "trabajador-no-disponible" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, trabajador: TRABAJADOR }));
    expect(r).toEqual({
      estado: "error",
      errores: { trabajador: "Ese trabajador ya no está disponible. Elige otro." },
    });
  });
});

// Probador T-18: bordes del dueño del cliente en la acción.
describe("T-18: dueño del cliente, bordes (probador)", () => {
  const TRABAJADOR = "00000000-0000-4000-b000-000000000001";
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T15:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("T-18: con préstamo, un trabajador mal formado da el error del préstamo, no el del cliente", async () => {
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...PRESTAMO, trabajador: "x' or 1=1", tasaDueno: "5" }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: { trabajador: "Elige de quién es el préstamo." },
    });
    expect(crearCliente).not.toHaveBeenCalled();
    expect(crearClienteConPrestamo).not.toHaveBeenCalled();
  });

  it("T-18: con préstamo de un trabajador, el dueño viaja en el préstamo y no se llama a crearCliente", async () => {
    crearClienteConPrestamo.mockResolvedValue({ ok: true, id: "id-t" });
    await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, ...PRESTAMO, tasa: "20", trabajador: TRABAJADOR, tasaDueno: "10" }),
    );
    expect(crearClienteConPrestamo.mock.calls[0][1]).toMatchObject({ trabajadorId: TRABAJADOR });
    expect(crearCliente).not.toHaveBeenCalled();
  });

  it("T-18: sin préstamo, datos del cliente y dueño inválidos a la vez muestran los dos errores", async () => {
    const r = await crearClienteAccion(
      INICIAL,
      formulario({ ...BUENO, barrio: "", trabajador: "123" }),
    );
    expect(r).toEqual({
      estado: "error",
      errores: { barrio: "Escribe el barrio.", trabajador: "Elige de quién es el cliente." },
    });
    expect(crearCliente).not.toHaveBeenCalled();
  });

  it("T-18: sin préstamo, cédula repetida de un cliente de trabajador sigue siendo error de la cédula", async () => {
    crearCliente.mockResolvedValue({ ok: false, motivo: "cedula-repetida" });
    const r = await crearClienteAccion(INICIAL, formulario({ ...BUENO, trabajador: TRABAJADOR }));
    expect(r).toEqual({ estado: "error", errores: { cedula: "Esa cédula ya está registrada." } });
  });
});
