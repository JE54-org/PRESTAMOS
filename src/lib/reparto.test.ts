// R-15: reparto de la ganancia entre el dueño y sus trabajadores (T-13).
import { describe, expect, it } from "vitest";
import { ErrorPrestamo } from "./prestamo";
import { interesDelDueno, interesTrabajadorPendiente, parteDelDueno } from "./reparto";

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

  it("R-15 (T-29): con medio mes es proporcional y sube la mitad como la base", () => {
    expect(interesDelDueno(300_000, 1.5, 1000)).toBe(45_000);
    expect(interesDelDueno(100_010, 1.5, 1000)).toBe(15_002); // 15.001,5 → 15.002
    expect(() => interesDelDueno(300_000, 1.25, 1000)).toThrow(ErrorPrestamo);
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

describe("R-15, R-06: interesTrabajadorPendiente (T-24)", () => {
  // 300.000 al 20 % con el dueño al 10 %: total 360.000, del trabajador 30.000.
  it("R-15: el ejemplo del responsable: pagó 180.000 → le quedan 15.000 pendientes", () => {
    expect(interesTrabajadorPendiente(180_000, 360_000, 30_000)).toBe(15_000);
  });

  it("R-15: sin abonos, todo su interés está pendiente", () => {
    expect(interesTrabajadorPendiente(0, 360_000, 30_000)).toBe(30_000);
  });

  it("R-15: pagado completo (o de más) no queda nada pendiente", () => {
    expect(interesTrabajadorPendiente(360_000, 360_000, 30_000)).toBe(0);
    expect(interesTrabajadorPendiente(365_000, 360_000, 30_000)).toBe(0);
  });

  it("R-15: redondea como el reparto (igual que la base): 100.001 abonados → 21.666", () => {
    // Del dueño floor(100.001 × 330.000 / 360.000) = 91.667; del trabajador 8.334.
    expect(interesTrabajadorPendiente(100_001, 360_000, 30_000)).toBe(21_666);
  });

  it("R-15: con un ciclo que ya traía arrastre (45.000 del trabajador) → 32.500", () => {
    expect(interesTrabajadorPendiente(100_000, 360_000, 45_000)).toBe(32_500);
  });

  it("R-15: un préstamo del dueño no tiene nada pendiente del trabajador", () => {
    expect(interesTrabajadorPendiente(50_000, 330_000, 0)).toBe(0);
  });
});

describe("R-15 (probador T-29): arrastre de un ciclo de 1,5 meses", () => {
  it("300.000 a 1,5 meses al 20 % (dueño 10 %) con 130.000 abonados: arrastra 30.000, como la base", () => {
    // total 390.000; interés de la trabajadora 90.000 − 45.000 = 45.000.
    expect(interesDelDueno(300_000, 1.5, 1000)).toBe(45_000);
    expect(parteDelDueno(130_000, 390_000, 45_000)).toBe(115_000);
    expect(interesTrabajadorPendiente(130_000, 390_000, 45_000)).toBe(30_000);
  });

  it("interesDelDueno rechaza 0,5, 1,49 y 12,5 meses", () => {
    for (const meses of [0.5, 1.49, 12.5]) {
      expect(() => interesDelDueno(300_000, meses, 1000)).toThrow(ErrorPrestamo);
    }
  });
});
