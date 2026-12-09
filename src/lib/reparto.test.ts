// R-15: reparto de la ganancia entre el dueño y sus trabajadores (T-13).
import { describe, expect, it } from "vitest";
import { ErrorPrestamo } from "./prestamo";
import { interesDelDueno, parteDelDueno } from "./reparto";

describe("R-15: interesDelDueno", () => {
  it("R-15: 100.000 a 1 mes, el dueño al 10 % → 10.000", () => {
    expect(interesDelDueno(100_000, 1, 1000)).toBe(10_000);
  });

  it("R-15: 1.000.000 a 3 meses al 10 % → 300.000", () => {
    expect(interesDelDueno(1_000_000, 3, 1000)).toBe(300_000);
  });

  it("R-15: se redondea al peso como el motor (33.333 × 10 % → 3.333; 34.999,965 → 35.000)", () => {
    expect(interesDelDueno(33_333, 1, 1000)).toBe(3_333);
    expect(interesDelDueno(333_333, 1, 1050)).toBe(35_000);
    expect(interesDelDueno(5, 1, 1000)).toBe(1); // 0,5 → 1 (Math.round, como la base)
  });

  it("R-15: con tasa 0 el dueño no gana interés", () => {
    expect(interesDelDueno(100_000, 2, 0)).toBe(0);
  });

  it("R-15: rechaza datos que no son enteros positivos", () => {
    expect(() => interesDelDueno(100_000.5, 1, 1000)).toThrow(ErrorPrestamo);
    expect(() => interesDelDueno(100_000, -1, 1000)).toThrow(ErrorPrestamo);
    expect(() => interesDelDueno(100_000, 1, Number.NaN)).toThrow(ErrorPrestamo);
  });
});

describe("R-15: parteDelDueno", () => {
  // 100.000 a 1 mes, cliente al 20 % (total 120.000) y dueño al 10 %: 10.000 son del trabajador.
  it("R-15: un abono de 60.000 → 55.000 del dueño y 5.000 del trabajador", () => {
    expect(parteDelDueno(60_000, 120_000, 10_000)).toBe(55_000);
  });

  it("R-15: pagado completo → el dueño tiene exactamente su total (110.000)", () => {
    expect(parteDelDueno(120_000, 120_000, 10_000)).toBe(110_000);
  });

  it("R-15: sin abonos no hay nada del dueño", () => {
    expect(parteDelDueno(0, 120_000, 10_000)).toBe(0);
  });

  it("R-15: se redondea hacia abajo: el peso que falta lo completa el último abono", () => {
    // 1 × 110.000 / 120.000 = 0,92 → 0; 7 × 110/120 = 6,42 → 6.
    expect(parteDelDueno(1, 120_000, 10_000)).toBe(0);
    expect(parteDelDueno(7, 120_000, 10_000)).toBe(6);
    // Abonos sucesivos: la parte del acumulado nunca baja y al final cuadra.
    let anterior = 0;
    for (let abonado = 0; abonado <= 120_000; abonado += 7_001) {
      const parte = parteDelDueno(abonado, 120_000, 10_000);
      expect(parte).toBeGreaterThanOrEqual(anterior);
      expect(parte).toBeLessThanOrEqual(abonado);
      anterior = parte;
    }
  });

  it("R-15: en un préstamo del dueño (interés del trabajador 0) todo lo abonado es suyo", () => {
    expect(parteDelDueno(73_456, 110_000, 0)).toBe(73_456);
  });

  it("R-15: lo abonado de más es del dueño", () => {
    expect(parteDelDueno(125_000, 120_000, 10_000)).toBe(115_000);
  });

  it("R-15: con montos grandes no pierde exactitud (BigInt)", () => {
    // 99.999.999 × 99.999.999 pasa de 2^53.
    const total = 99_999_999;
    expect(parteDelDueno(total - 1, total, 1)).toBe(total - 2);
  });

  it("R-15: rechaza datos imposibles", () => {
    expect(() => parteDelDueno(-1, 120_000, 10_000)).toThrow(ErrorPrestamo);
    expect(() => parteDelDueno(1.5, 120_000, 10_000)).toThrow(ErrorPrestamo);
    expect(() => parteDelDueno(10, 120_000, 120_000)).toThrow(ErrorPrestamo);
    expect(() => parteDelDueno(10, 120_000, -1)).toThrow(ErrorPrestamo);
  });
});
