// R-06 (T-04): validar y calcular una renovación con el motor. Lógica pura, sin base.
import { describe, expect, it } from "vitest";
import {
  avisoFechaCaja,
  cambioDesdeLaRevision,
  efectoEnCaja,
  errorFechaRenovacion,
  esIdPrestamo,
  formularioCorreccion,
  formularioInicial,
  leerEventoVisto,
  leerFormularioRenovacion,
  leerSaldoVisto,
  limiteDeFecha,
  validarDeshacer,
  validarRenovacion,
  type FormularioRenovacion,
  type LimiteFecha,
  type PrestamoParaRenovar,
  type UltimaRenovacion,
} from "./renovacion";

const ID = "00000000-0000-4000-9000-000000000801";
const TRABAJADOR = "00000000-0000-4000-b000-000000000081";
const HOY = "2026-12-15";

const FORMULARIO: FormularioRenovacion = {
  prestamo: ID,
  entregado: "130.000",
  fecha: HOY,
  meses: "1",
  frecuencia: "semanal",
  tasa: "10",
  tasaDueno: "",
};

const LIMITE: LimiteFecha = { desde: "2026-11-25", motivo: "desembolso" };
const DEL_DUENO = { saldo: 170_000, hoy: HOY, limite: LIMITE, trabajadorId: null };

describe("R-06: validarRenovacion", () => {
  it("R-06 (E-01): saldo 170.000 + 130.000 entregados = 300.000, total 330.000", () => {
    const r = validarRenovacion(FORMULARIO, DEL_DUENO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.entregado).toBe(130_000);
    expect(r.valor.saldo).toBe(170_000);
    expect(r.valor.prestamo.calculo).toEqual({
      capital: 300_000,
      interes: 30_000,
      total: 330_000,
      numeroCuotas: 4,
      valorCuota: 82_500,
      ultimaCuota: 82_500,
    });
    expect(r.valor.prestamo.desembolso).toBe(HOY);
    expect(r.valor.prestamo.cuotas.map((c) => c.vence)).toEqual([
      "2026-12-22",
      "2026-12-29",
      "2027-01-05",
      "2027-01-12",
    ]);
    expect(r.valor.prestamo.trabajadorId).toBeNull();
    expect(r.valor.prestamo.interesDueno).toBe(30_000);
  });

  it("R-06: plazo, frecuencia y tasa se eligen otra vez", () => {
    const r = validarRenovacion(
      { ...FORMULARIO, entregado: "70000", meses: "2", frecuencia: "mensual" },
      { ...DEL_DUENO, saldo: 330_000 },
    );
    expect(r.ok && r.valor.prestamo.calculo).toMatchObject({
      capital: 400_000,
      total: 480_000,
      numeroCuotas: 2,
      valorCuota: 240_000,
    });
  });

  it.each([
    ["", "Escribe cuánto dinero nuevo le entregas."],
    ["0", "Para renovar hay que entregarle dinero nuevo."],
    ["12,5", "El monto debe ser un número entero de pesos, sin centavos."],
  ])("R-06: sin dinero nuevo válido («%s») no se renueva", (entregado, error) => {
    const r = validarRenovacion({ ...FORMULARIO, entregado }, DEL_DUENO);
    expect(r).toEqual({ ok: false, errores: { entregado: error } });
  });

  it("R-06: un préstamo sin saldo no se renueva (es un préstamo nuevo)", () => {
    const r = validarRenovacion(FORMULARIO, { ...DEL_DUENO, saldo: 0 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores.prestamo).toMatch(/préstamo nuevo/);
  });

  it("R-06: un id que no es de préstamo no pasa", () => {
    const r = validarRenovacion({ ...FORMULARIO, prestamo: "x" }, DEL_DUENO);
    expect(!r.ok && r.errores.prestamo).toBe("No se encontró el préstamo.");
  });

  it("R-02: el capital nuevo no pasa del máximo, y el error dice en cuánto quedaría", () => {
    const r = validarRenovacion({ ...FORMULARIO, entregado: "9.900.000" }, DEL_DUENO);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores.entregado).toMatch(/quedaría en \$\s10\.070\.000/);
    expect(r.errores.entregado).toContain("10.000.000");
  });

  it("R-02: con lo entregado mal escrito, igual avisa de los demás campos sin pisar su error", () => {
    const r = validarRenovacion(
      { ...FORMULARIO, entregado: "", meses: "13", tasa: "x" },
      DEL_DUENO,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores.entregado).toBe("Escribe cuánto dinero nuevo le entregas.");
    expect(r.errores.meses).toBeDefined();
    expect(r.errores.tasa).toBeDefined();
  });

  it("R-15: préstamo de un trabajador: el dueño gana su tasa y el resto es del trabajador", () => {
    const r = validarRenovacion(
      { ...FORMULARIO, entregado: "40.000", frecuencia: "quincenal", tasa: "20", tasaDueno: "10" },
      { saldo: 360_000, hoy: HOY, limite: LIMITE, trabajadorId: TRABAJADOR },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.prestamo.calculo.total).toBe(480_000);
    expect(r.valor.prestamo.trabajadorId).toBe(TRABAJADOR);
    expect(r.valor.prestamo.tasaDueno).toBe(1000);
    expect(r.valor.prestamo.interesDueno).toBe(40_000);
    expect(r.valor.prestamo.cuotas.map((c) => c.vence)).toEqual(["2026-12-30", "2027-01-14"]);
  });

  it("R-15: tu interés no puede ser mayor que el del cliente", () => {
    const r = validarRenovacion(
      { ...FORMULARIO, tasa: "20", tasaDueno: "25" },
      { ...DEL_DUENO, trabajadorId: TRABAJADOR },
    );
    expect(!r.ok && r.errores.tasaDueno).toMatch(/no puede ser mayor/);
  });

  it("R-15: en un préstamo del dueño la tasa del trabajador no cuenta", () => {
    const r = validarRenovacion({ ...FORMULARIO, tasaDueno: "5" }, DEL_DUENO);
    expect(r.ok && r.valor.prestamo.tasaDueno).toBeNull();
  });
});

describe("R-06: formulario", () => {
  const PRESTAMO: PrestamoParaRenovar = {
    id: ID,
    ciclo: 1,
    cliente: { nombre: "Ana", cedula: "1", barrio: "Centro" },
    trabajador: { id: TRABAJADOR, nombre: "Luis", activo: true },
    saldo: 170_000,
    interesTrabajadorPendiente: 10_000,
    meses: 2,
    frecuencia: "quincenal",
    tasa: 2050,
    tasaDueno: 1000,
    desembolso: "2026-11-20",
    limite: { desde: "2026-11-20", motivo: "desembolso" },
    deshacer: null,
  };

  it("R-06: empieza con el plazo, la frecuencia y las tasas de ahora, con fecha de hoy y sin lo entregado", () => {
    expect(formularioInicial(PRESTAMO, HOY)).toEqual({
      prestamo: ID,
      entregado: "",
      fecha: HOY,
      meses: "2",
      frecuencia: "quincenal",
      tasa: "20.5",
      tasaDueno: "10",
    });
    expect(
      formularioInicial({ ...PRESTAMO, trabajador: null, tasaDueno: null }, HOY).tasaDueno,
    ).toBe("");
  });

  it("R-06: lee el formulario y el saldo que vio la pantalla", () => {
    const f = new FormData();
    f.set("prestamo", ID);
    f.set("entregado", "130.000");
    f.set("fecha", "2026-12-10");
    f.set("saldo", "170000");
    f.set("evento", "2");
    expect(leerFormularioRenovacion(f)).toEqual({
      prestamo: ID,
      entregado: "130.000",
      fecha: "2026-12-10",
      meses: "",
      frecuencia: "",
      tasa: "",
      tasaDueno: "",
    });
    expect(leerSaldoVisto(f)).toBe(170_000);
    expect(leerEventoVisto(f)).toBe(2);
    expect(leerEventoVisto(new FormData())).toBe(0);
    f.set("saldo", "-5");
    expect(leerSaldoVisto(f)).toBe(0);
    expect(leerSaldoVisto(new FormData())).toBe(0);
  });

  it("R-06: reconoce un id de préstamo", () => {
    expect(esIdPrestamo(ID)).toBe(true);
    expect(esIdPrestamo("'; drop table prestamos")).toBe(false);
  });
});

describe("R-06: validarDeshacer", () => {
  it("R-06: pide el préstamo y un motivo de 3 a 200 letras", () => {
    expect(validarDeshacer({ prestamo: ID, motivo: "  me equivoqué  " })).toEqual({
      ok: true,
      prestamoId: ID,
      motivo: "me equivoqué",
    });
    expect(validarDeshacer({ prestamo: ID, motivo: "no" }).ok).toBe(false);
    expect(validarDeshacer({ prestamo: ID, motivo: "x".repeat(201) }).ok).toBe(false);
    expect(validarDeshacer({ prestamo: "x", motivo: "me equivoqué" }).ok).toBe(false);
  });
});

describe("R-06 (T-29): renovar en medios meses", () => {
  it("renueva a 1,5 meses semanal: 1.150.000 + 100.000 → 1.250.000, total 1.437.500 en 6 cuotas", () => {
    const r = validarRenovacion(
      { ...FORMULARIO, entregado: "100.000", meses: "1.5", frecuencia: "semanal" },
      { ...DEL_DUENO, saldo: 1_150_000 },
    );
    expect(r.ok && r.valor.prestamo.calculo).toEqual({
      capital: 1_250_000,
      interes: 187_500,
      total: 1_437_500,
      numeroCuotas: 6,
      valorCuota: 239_600,
      ultimaCuota: 239_500,
    });
  });

  it("con cuota mensual, 1,5 meses es error del plazo", () => {
    const r = validarRenovacion({ ...FORMULARIO, meses: "1.5", frecuencia: "mensual" }, DEL_DUENO);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores.meses).toMatch(/Con cuota mensual el plazo va en meses enteros/);
  });

  it("el formulario arranca con el plazo de medio mes del préstamo de ahora", () => {
    const p = { meses: 1.5, frecuencia: "quincenal", tasa: 1000, tasaDueno: null, id: ID };
    expect(formularioInicial(p as unknown as PrestamoParaRenovar, HOY).meses).toBe("1.5");
  });
});

describe("R-06 · R-15 (probador T-29): renovar en medios meses, bordes y reparto", () => {
  it("préstamo de trabajador de 1,5 meses: mismos números que plazo_medio_mes.test.sql", () => {
    // Ciclo 1: 300.000 a 1,5 meses quincenal al 20 % (dueño 10 %), abonados 130.000: saldo 260.000.
    const r = validarRenovacion(
      {
        ...FORMULARIO,
        entregado: "100.000",
        meses: "1,5",
        frecuencia: "quincenal",
        tasa: "20",
        tasaDueno: "10",
      },
      { saldo: 260_000, hoy: HOY, limite: LIMITE, trabajadorId: TRABAJADOR },
    );
    expect(r.ok && r.valor.prestamo.calculo).toEqual({
      capital: 360_000,
      interes: 108_000,
      total: 468_000,
      numeroCuotas: 3,
      valorCuota: 156_000,
      ultimaCuota: 156_000,
    });
    expect(r.ok && r.valor.prestamo.interesDueno).toBe(54_000);
    expect(r.ok && r.valor.prestamo.cuotas.map((c) => c.vence)).toEqual([
      "2026-12-30",
      "2027-01-14",
      "2027-01-29",
    ]);
  });

  it.each(["0.5", "12.5", "1.49", "1.25", "1,75"])("no se renueva a %s meses", (meses) => {
    const r = validarRenovacion({ ...FORMULARIO, meses }, DEL_DUENO);
    expect(!r.ok && r.errores.meses).toBe(
      "El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).",
    );
  });

  it("12 meses y 1 mes siguen siendo los bordes válidos", () => {
    expect(validarRenovacion({ ...FORMULARIO, meses: "12" }, DEL_DUENO).ok).toBe(true);
    expect(validarRenovacion({ ...FORMULARIO, meses: "1" }, DEL_DUENO).ok).toBe(true);
    expect(validarRenovacion({ ...FORMULARIO, meses: "11.5" }, DEL_DUENO).ok).toBe(true);
  });
});

describe("R-06 (T-31): fecha de la renovación", () => {
  const ABONO: LimiteFecha = { desde: "2026-12-05", motivo: "abono" };

  it("el límite es el último abono del ciclo o, si no hay, el desembolso", () => {
    expect(limiteDeFecha("2026-11-25", [])).toEqual(LIMITE);
    expect(limiteDeFecha("2026-11-25", ["2026-12-01", "2026-12-05", "2026-11-30"])).toEqual(ABONO);
    expect(limiteDeFecha("2026-11-25", ["2026-11-25"])).toEqual(LIMITE);
  });

  it.each([
    ["2026-12-16", LIMITE, "La renovación no puede ser después de hoy."],
    [
      "2026-11-24",
      LIMITE,
      "La renovación no puede ser antes del desembolso del préstamo (25 de noviembre de 2026).",
    ],
    [
      "2026-12-04",
      ABONO,
      "La renovación no puede ser antes del último abono (5 de diciembre de 2026).",
    ],
    ["", LIMITE, "Elige la fecha de la renovación."],
    ["2026-02-30", LIMITE, "Elige la fecha de la renovación."],
    ["05/12/2026", LIMITE, "Elige la fecha de la renovación."],
  ])("«%s» no sirve y solo da error en la fecha", (fecha, limite, error) => {
    expect(errorFechaRenovacion(fecha, HOY, limite)).toBe(error);
    const r = validarRenovacion({ ...FORMULARIO, fecha }, { ...DEL_DUENO, limite });
    expect(r).toEqual({ ok: false, errores: { fecha: error } });
  });

  it("se aceptan hoy, el día del último abono y el del desembolso", () => {
    expect(errorFechaRenovacion(HOY, HOY, ABONO)).toBeNull();
    expect(errorFechaRenovacion("2026-12-05", HOY, ABONO)).toBeNull();
    expect(errorFechaRenovacion("2026-11-25", HOY, LIMITE)).toBeNull();
  });

  it("el desembolso y las cuotas salen de la fecha elegida, no de hoy", () => {
    const r = validarRenovacion({ ...FORMULARIO, fecha: "2026-12-01" }, DEL_DUENO);
    expect(r.ok && r.valor.prestamo.desembolso).toBe("2026-12-01");
    expect(r.ok && r.valor.prestamo.cuotas.map((c) => c.vence)).toEqual([
      "2026-12-08",
      "2026-12-15",
      "2026-12-22",
      "2026-12-29",
    ]);
    expect(r.ok && r.valor.prestamo.calculo.total).toBe(330_000);
  });

  it("una fecha de hace más de 12 meses sirve si el ciclo es de antes (el tope es del préstamo nuevo)", () => {
    const viejo: LimiteFecha = { desde: "2025-06-01", motivo: "desembolso" };
    const r = validarRenovacion(
      { ...FORMULARIO, fecha: "2025-07-01" },
      { ...DEL_DUENO, limite: viejo },
    );
    expect(r.ok && r.valor.prestamo.desembolso).toBe("2025-07-01");
  });

  it("con la fecha mala igual avisa de los demás campos", () => {
    const r = validarRenovacion({ ...FORMULARIO, fecha: "", entregado: "", tasa: "x" }, DEL_DUENO);
    expect(!r.ok && Object.keys(r.errores).sort()).toEqual(["entregado", "fecha", "tasa"]);
  });

  it.each([
    // [caso, fecha, guardada, inicio, cambiaDesde, fueraDeCaja]
    ["hoy", HOY, undefined, "2026-12-01", null, false],
    ["pasada, caja abierta", "2026-12-10", undefined, "2026-12-01", "2026-12-10", false],
    ["el día en que abrió", "2026-12-01", undefined, "2026-12-01", "2026-12-01", false],
    ["antes de abrir", "2026-11-30", undefined, "2026-12-01", null, true],
    ["sin ingresos", "2026-12-10", undefined, null, null, true],
    ["corregir a hoy", HOY, "2026-12-10", "2026-12-01", "2026-12-10", false],
    ["corregir a antes", "2026-12-08", "2026-12-10", "2026-12-01", "2026-12-08", false],
    ["corregir a antes de abrir", "2026-11-30", "2026-12-10", "2026-12-01", "2026-12-10", true],
    [
      "corregir una de antes de abrir",
      "2026-12-10",
      "2026-11-30",
      "2026-12-01",
      "2026-12-10",
      false,
    ],
    ["las dos antes de abrir", "2026-11-29", "2026-11-30", "2026-12-01", null, true],
  ])("R-14: efecto en la caja: %s", (_caso, fecha, guardada, inicio, cambiaDesde, fueraDeCaja) => {
    expect(efectoEnCaja({ fecha, guardada, hoy: HOY, inicio })).toEqual({
      cambiaDesde,
      fueraDeCaja,
    });
  });
});

describe("R-06 (T-31): corregir la última renovación", () => {
  const ULTIMA: UltimaRenovacion = {
    eventoId: 9,
    fecha: "2026-12-10",
    entregado: 1_300_000,
    saldoAnterior: 170_000,
    limite: { desde: "2026-12-05", motivo: "abono" },
    interesTrabajadorArrastrado: 0,
  };
  const RENOVADO = {
    id: ID,
    meses: 1.5,
    frecuencia: "quincenal",
    tasa: 2050,
    tasaDueno: 1000,
  } as unknown as PrestamoParaRenovar;

  it("parte de los valores guardados, y sin tocarlos es una renovación válida", () => {
    const formulario = formularioCorreccion(RENOVADO, ULTIMA);
    expect(formulario).toEqual({
      prestamo: ID,
      entregado: "1.300.000",
      fecha: "2026-12-10",
      meses: "1.5",
      frecuencia: "quincenal",
      tasa: "20.5",
      tasaDueno: "10",
    });
    const r = validarRenovacion(formulario, {
      saldo: ULTIMA.saldoAnterior,
      hoy: HOY,
      limite: ULTIMA.limite,
      trabajadorId: TRABAJADOR,
    });
    expect(r.ok && r.valor.prestamo.calculo.capital).toBe(1_470_000);
  });
});

describe("T-31 · R-06: aviso de lo que la fecha le hace a la caja", () => {
  const hoy = "2026-12-24";
  const aviso = (fecha: string, inicio: string | null, guardada?: string) =>
    avisoFechaCaja({ caja: { inicio }, fecha, guardada, hoy });

  it("con la fecha de hoy no avisa nada", () => {
    expect(aviso(hoy, "2026-12-01")).toBeNull();
    expect(avisoFechaCaja({ caja: null, fecha: hoy, hoy })).toBeNull();
  });
  it("con la caja abierta ese día, avisa de los cierres", () => {
    expect(aviso("2026-12-20", "2026-12-01")).toMatch(/^Pueden cambiar los cierres/);
  });
  it("antes de la caja, o sin ingresos, el dinero no sale de ella", () => {
    expect(aviso("2026-12-05", "2026-12-10")).toMatch(/^La caja empezó el .* no sale de ella\.$/);
    expect(aviso("2026-12-05", null)).toMatch(/^La caja todavía no tiene ingresos/);
  });
  it("al mover la fecha a antes de la caja, avisa las dos cosas", () => {
    expect(aviso("2026-12-05", "2026-12-10", "2026-12-12")).toMatch(
      /no sale de ella\. Pueden cambiar los cierres/,
    );
  });
  it("si no se pudo leer la caja, no afirma nada", () => {
    expect(avisoFechaCaja({ caja: null, fecha: "2026-12-05", hoy })).toMatch(
      /^Si la caja ya estaba abierta, pueden/,
    );
  });
});

describe("T-32 · R-06: el préstamo cambia con la confirmación abierta", () => {
  const visto = {
    saldo: 270_000,
    ciclo: 1,
    limite: { desde: "2026-12-08", motivo: "abono" as const },
  };
  it("sin cambios (aunque se vuelva a leer) se puede confirmar", () => {
    expect(cambioDesdeLaRevision(visto, structuredClone(visto))).toBe(false);
  });
  it.each([
    ["el saldo", { saldo: 180_000 }],
    ["el ciclo", { ciclo: 2 }],
    ["el día del último abono", { limite: { desde: "2026-12-09", motivo: "abono" as const } }],
    ["el motivo del límite", { limite: { desde: "2026-12-08", motivo: "desembolso" as const } }],
  ])("si cambia %s hay que revisar otra vez", (_que, cambio) => {
    expect(cambioDesdeLaRevision(visto, { ...visto, ...cambio })).toBe(true);
  });
});
