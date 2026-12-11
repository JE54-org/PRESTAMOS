import { describe, expect, it } from "vitest";
import { errorContraDeuda, leerFormularioPago, validarPago } from "./liquidacion";
import { formatearPesos } from "./prestamo";

const HOY = "2026-12-10";
const PEDRO = "00000000-0000-4000-b000-000000000001";
const BUENO = {
  trabajador: PEDRO,
  monto: "10.000",
  fecha: "2026-12-10",
  nota: "  Liquidación  semana ",
};

describe("R-18: validarPago", () => {
  it("R-18: un pago válido sale limpio", () => {
    expect(validarPago(BUENO, HOY)).toEqual({
      ok: true,
      valor: {
        trabajadorId: PEDRO,
        valor: 10_000,
        fecha: "2026-12-10",
        nota: "Liquidación semana",
      },
    });
  });

  it("R-18: sin nota queda en null y el id se recorta", () => {
    const r = validarPago({ ...BUENO, trabajador: ` ${PEDRO} `, nota: " " }, HOY);
    expect(r).toEqual({
      ok: true,
      valor: { trabajadorId: PEDRO, valor: 10_000, fecha: "2026-12-10", nota: null },
    });
  });

  it("R-18: cada campo inválido marca solo su error", () => {
    const errores = (cambios: Partial<typeof BUENO>) => {
      const r = validarPago({ ...BUENO, ...cambios }, HOY);
      return r.ok ? null : r.errores;
    };
    expect(errores({ trabajador: "" })).toEqual({ trabajador: "Elige a quién le pagas." });
    expect(errores({ trabajador: "pedro" })).toEqual({ trabajador: "Elige a quién le pagas." });
    expect(errores({ monto: "" })).toEqual({ monto: "Escribe el monto." });
    expect(errores({ monto: "0" })).toEqual({ monto: "El monto debe ser mayor que cero." });
    expect(errores({ monto: "1.000.000.001" })).toEqual({
      monto: `El monto máximo es ${formatearPesos(1_000_000_000)}.`,
    });
    expect(errores({ fecha: "2026-12-11" })).toEqual({
      fecha: "La fecha no puede ser después de hoy.",
    });
    expect(errores({ fecha: "" })).toEqual({ fecha: "Elige la fecha." });
    expect(errores({ nota: "x".repeat(121) })).toEqual({
      nota: "La nota tiene máximo 120 letras.",
    });
  });
});

describe("R-18: errorContraDeuda", () => {
  it("R-18: se puede pagar todo o una parte de lo que se le debe", () => {
    expect(errorContraDeuda(10_000, 10_000)).toBeNull();
    expect(errorContraDeuda(1, 10_000)).toBeNull();
  });

  it("R-18: no más de lo que se le debe", () => {
    expect(errorContraDeuda(10_001, 10_000)).toBe(
      `Se le deben ${formatearPesos(10_000)}: no le pagues más que eso.`,
    );
  });

  it("R-18: sin deuda (o pagado de más) no se paga", () => {
    expect(errorContraDeuda(1, 0)).toBe("A este trabajador no se le debe nada.");
    expect(errorContraDeuda(1, -5)).toBe("A este trabajador no se le debe nada.");
  });
});

describe("R-18: leerFormularioPago", () => {
  it("R-18: lee los campos y lo que no es texto cuenta como vacío", () => {
    const f = new FormData();
    f.set("trabajador", PEDRO);
    f.set("monto", "5.000");
    f.set("fecha", new Blob(["x"]));
    expect(leerFormularioPago(f)).toEqual({
      trabajador: PEDRO,
      monto: "5.000",
      fecha: "",
      nota: "",
    });
  });
});

describe("R-18: validarPago, bordes (probador T-17)", () => {
  it("R-18: una fecha pasada se acepta (pago que no se había registrado), también la de un año bisiesto", () => {
    expect(validarPago({ ...BUENO, fecha: "2024-02-29" }, HOY)).toMatchObject({
      ok: true,
      valor: { fecha: "2024-02-29" },
    });
    expect(validarPago({ ...BUENO, fecha: "2026-02-29" }, HOY).ok).toBe(false);
  });

  it("R-18: con varios campos malos se marcan todos a la vez", () => {
    const r = validarPago({ trabajador: "", monto: "", fecha: "", nota: "x".repeat(121) }, HOY);
    expect(r.ok).toBe(false);
    expect(Object.keys((r as { errores: object }).errores).sort()).toEqual([
      "fecha",
      "monto",
      "nota",
      "trabajador",
    ]);
  });

  it("R-18: el tope de mil millones se acepta justo y la nota de 120 letras también", () => {
    expect(
      validarPago({ ...BUENO, monto: "1.000.000.000", nota: "x".repeat(120) }, HOY),
    ).toMatchObject({ ok: true, valor: { valor: 1_000_000_000 } });
  });
});

describe("R-18: errorContraDeuda, bordes (probador T-17)", () => {
  it("R-18: un peso de más se rechaza y un peso de deuda se paga", () => {
    expect(errorContraDeuda(2, 1)).not.toBeNull();
    expect(errorContraDeuda(1, 1)).toBeNull();
  });
});
