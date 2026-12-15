// R-06 (T-04): validar y calcular una renovación con el motor. Lógica pura, sin base.
import { describe, expect, it } from "vitest";
import {
  esIdPrestamo,
  formularioInicial,
  leerFormularioRenovacion,
  leerSaldoVisto,
  validarDeshacer,
  validarRenovacion,
  type FormularioRenovacion,
  type PrestamoParaRenovar,
} from "./renovacion";

const ID = "00000000-0000-4000-9000-000000000801";
const TRABAJADOR = "00000000-0000-4000-b000-000000000081";
const HOY = "2026-12-15";

const FORMULARIO: FormularioRenovacion = {
  prestamo: ID,
  entregado: "130.000",
  meses: "1",
  frecuencia: "semanal",
  tasa: "10",
  tasaDueno: "",
};

const DEL_DUENO = { saldo: 170_000, hoy: HOY, trabajadorId: null };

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
      { saldo: 360_000, hoy: HOY, trabajadorId: TRABAJADOR },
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
    deshacer: null,
  };

  it("R-06: empieza con el plazo, la frecuencia y las tasas de ahora, sin lo entregado", () => {
    expect(formularioInicial(PRESTAMO)).toEqual({
      prestamo: ID,
      entregado: "",
      meses: "2",
      frecuencia: "quincenal",
      tasa: "20.5",
      tasaDueno: "10",
    });
    expect(formularioInicial({ ...PRESTAMO, trabajador: null, tasaDueno: null }).tasaDueno).toBe(
      "",
    );
  });

  it("R-06: lee el formulario y el saldo que vio la pantalla", () => {
    const f = new FormData();
    f.set("prestamo", ID);
    f.set("entregado", "130.000");
    f.set("saldo", "170000");
    expect(leerFormularioRenovacion(f)).toEqual({
      prestamo: ID,
      entregado: "130.000",
      meses: "",
      frecuencia: "",
      tasa: "",
      tasaDueno: "",
    });
    expect(leerSaldoVisto(f)).toBe(170_000);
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
