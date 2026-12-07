import { describe, expect, it } from "vitest";
import { diasEntre, estadoPrestamo, validarAbono } from "./cartera";
import { calendarioCuotas, ErrorPrestamo, type Cuota } from "./prestamo";

// Caso de referencia: 1.000.000 a 3 meses, semanal, desembolso el 6 de diciembre de 2026.
// 12 cuotas de 108.400 (la última de 107.600), la primera vence el 13 de diciembre.
const CUOTAS = calendarioCuotas(
  { capital: 1_000_000, meses: 3, frecuencia: "semanal", tasa: 1000 },
  "2026-12-06",
);

const DESEMBOLSO = "2026-12-06";

describe("R-04: abonos a la cuota más antigua", () => {
  it("sin abonos el saldo es el total y nada está pagado", () => {
    const e = estadoPrestamo(CUOTAS, [], "2026-12-06");
    expect(e.total).toBe(1_300_000);
    expect(e.pagado).toBe(0);
    expect(e.saldo).toBe(1_300_000);
    expect(e.cuotas.every((c) => c.estado === "pendiente" && c.pendiente === c.valor)).toBe(true);
  });

  it("abono exacto de una cuota paga la primera", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 108_400, fecha: "2026-12-13" }], "2026-12-13");
    expect(e.cuotas[0]).toMatchObject({ estado: "pagada", pagado: 108_400, pendiente: 0 });
    expect(e.cuotas[1]).toMatchObject({ estado: "pendiente", pagado: 0 });
    expect(e.saldo).toBe(1_191_600);
  });

  it("abono parcial deja la cuota parcial con lo que falta", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 50_000, fecha: "2026-12-10" }], "2026-12-10");
    expect(e.cuotas[0]).toMatchObject({ estado: "parcial", pagado: 50_000, pendiente: 58_400 });
    expect(e.saldo).toBe(1_250_000);
  });

  it("abono adelantado cubre varias cuotas y lo que sobra va a la siguiente", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 250_000, fecha: "2026-12-08" }], "2026-12-08");
    expect(e.cuotas.slice(0, 2).map((c) => c.estado)).toEqual(["pagada", "pagada"]);
    expect(e.cuotas[2]).toMatchObject({ estado: "parcial", pagado: 33_200, pendiente: 75_200 });
    expect(e.cuotas[3].pagado).toBe(0);
  });

  it("varios abonos se suman, en cualquier orden de llegada", () => {
    const abonos = [
      { valor: 8_400, fecha: "2026-12-12" },
      { valor: 100_000, fecha: "2026-12-11" },
    ];
    const e = estadoPrestamo(CUOTAS, abonos, "2026-12-13");
    expect(e.cuotas[0].estado).toBe("pagada");
    expect(e.pagado).toBe(108_400);
  });

  it("pagar todo deja saldo cero y todas las cuotas pagadas, incluida la última que ajusta", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 1_300_000, fecha: "2027-02-28" }], "2027-03-10");
    expect(e.saldo).toBe(0);
    expect(e.cuotas.every((c) => c.estado === "pagada")).toBe(true);
    expect(e.cuotas[11]).toMatchObject({ valor: 107_600, pagado: 107_600 });
    expect(e.vencido).toBe(0);
    expect(e.excedente).toBe(0);
  });

  it("lo abonado de más sobre el total se reporta como excedente, no se pierde", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 1_300_500, fecha: "2026-12-07" }], "2026-12-07");
    expect(e.saldo).toBe(0);
    expect(e.pagado).toBe(1_300_000);
    expect(e.excedente).toBe(500);
  });

  it("no depende del orden en que lleguen las cuotas", () => {
    const desordenadas = [...CUOTAS].reverse();
    const e = estadoPrestamo(desordenadas, [{ valor: 108_400, fecha: "2026-12-13" }], "2026-12-13");
    expect(e.cuotas[0]).toMatchObject({ numero: 1, estado: "pagada" });
  });

  it("no modifica las listas que recibe", () => {
    const cuotas = CUOTAS.map((c) => ({ ...c }));
    const abonos = [{ valor: 1_000, fecha: "2026-12-07" }];
    const copia = JSON.stringify([cuotas, abonos]);
    estadoPrestamo(cuotas, abonos, "2026-12-07");
    expect(JSON.stringify([cuotas, abonos])).toBe(copia);
  });

  it("solo cuentan los abonos hechos hasta la fecha consultada", () => {
    const abonos = [
      { valor: 108_400, fecha: "2026-12-13" },
      { valor: 108_400, fecha: "2026-12-20" },
    ];
    expect(estadoPrestamo(CUOTAS, abonos, "2026-12-19").pagado).toBe(108_400);
    expect(estadoPrestamo(CUOTAS, abonos, "2026-12-20").pagado).toBe(216_800);
  });

  it("sin cuotas el total y el saldo son cero", () => {
    const e = estadoPrestamo([], [], "2026-12-06");
    expect(e).toMatchObject({ total: 0, saldo: 0, vencido: 0, diasAtraso: 0, cuotas: [] });
  });

  it.each([
    [{ valor: 0, fecha: "2026-12-07" }],
    [{ valor: -100, fecha: "2026-12-07" }],
    [{ valor: 100.5, fecha: "2026-12-07" }],
    [{ valor: Number.NaN, fecha: "2026-12-07" }],
    [{ valor: 100, fecha: "2026-13-01" }],
    [{ valor: 100, fecha: "7/12/2026" }],
  ])("rechaza un abono guardado inválido %j", (abono) => {
    expect(() => estadoPrestamo(CUOTAS, [abono], "2026-12-07")).toThrow(ErrorPrestamo);
  });

  it.each([
    [[{ numero: 1, vence: "2026-12-13", valor: 100.5 }], /cuota debe ser un número entero/],
    [[{ numero: 1, vence: "2026-12-13", valor: 0 }], /cuota debe ser un número entero/],
    [[{ numero: 1, vence: "zz", valor: 100 }], /vencimiento de la cuota/],
    [
      [
        { numero: 1, vence: "2026-12-13", valor: 100 },
        { numero: 1, vence: "2026-12-20", valor: 100 },
      ],
      /La cuota 1 está repetida/,
    ],
  ])("rechaza cuotas inválidas %j", (cuotas, mensaje) => {
    expect(() => estadoPrestamo(cuotas, [], "2026-12-07")).toThrow(mensaje);
  });

  it("rechaza una fecha de consulta inválida", () => {
    expect(() => estadoPrestamo(CUOTAS, [], "2026-02-30")).toThrow(/de hoy/);
  });
});

describe("R-05: mora con días de atraso, sin recargo", () => {
  it("la cuota que vence hoy no está en mora", () => {
    const e = estadoPrestamo(CUOTAS, [], "2026-12-13");
    expect(e.cuotas[0]).toMatchObject({ estado: "pendiente", diasAtraso: 0 });
    expect(e.vencido).toBe(0);
    expect(e.cuotasVencidas).toBe(0);
  });

  it("al día siguiente del vencimiento queda en mora con 1 día de atraso", () => {
    const e = estadoPrestamo(CUOTAS, [], "2026-12-14");
    expect(e.cuotas[0]).toMatchObject({ estado: "vencida", diasAtraso: 1, pendiente: 108_400 });
    expect(e.vencido).toBe(108_400);
    expect(e.diasAtraso).toBe(1);
  });

  it("varias cuotas vencidas: suma lo que falta y el atraso es el de la más antigua", () => {
    // Al 22 de diciembre vencieron la del 13 (9 días) y la del 20 (2 días).
    const e = estadoPrestamo(CUOTAS, [], "2026-12-22");
    expect(e.cuotasVencidas).toBe(2);
    expect(e.vencido).toBe(216_800);
    expect(e.diasAtraso).toBe(9);
    expect(e.cuotas.slice(0, 2).map((c) => c.diasAtraso)).toEqual([9, 2]);
  });

  it("una cuota vencida con abono parcial sigue en mora por lo que falta", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 100_000, fecha: "2026-12-13" }], "2026-12-16");
    expect(e.cuotas[0]).toMatchObject({ estado: "vencida", pendiente: 8_400, diasAtraso: 3 });
    expect(e.vencido).toBe(8_400);
  });

  it("al pagar lo vencido sale de la mora", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 108_400, fecha: "2026-12-16" }], "2026-12-16");
    expect(e.cuotasVencidas).toBe(0);
    expect(e.diasAtraso).toBe(0);
  });

  it("la mora no agrega recargo: el saldo es el total menos lo abonado", () => {
    const e = estadoPrestamo(CUOTAS, [], "2027-06-01");
    expect(e.saldo).toBe(1_300_000);
    expect(e.cuotasVencidas).toBe(12);
    expect(e.vencido).toBe(1_300_000);
  });

  it("una cuota pagada no tiene días de atraso aunque ya haya vencido", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 108_400, fecha: "2026-12-16" }], "2026-12-22");
    expect(e.cuotas[0]).toMatchObject({ estado: "pagada", diasAtraso: 0 });
  });

  it("si la primera está pagada, el atraso es el de la cuota vencida que sigue", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 108_400, fecha: "2026-12-13" }], "2026-12-22");
    expect(e.cuotasVencidas).toBe(1);
    expect(e.vencido).toBe(108_400);
    expect(e.diasAtraso).toBe(2);
  });

  it("una cuota pagada por adelantado no entra en mora al llegar su vencimiento", () => {
    const e = estadoPrestamo(CUOTAS, [{ valor: 216_800, fecha: "2026-12-07" }], "2026-12-21");
    expect(e.cuotas.slice(0, 2).map((c) => c.estado)).toEqual(["pagada", "pagada"]);
    expect(e.cuotasVencidas).toBe(0);
    expect(e.diasAtraso).toBe(0);
  });

  it("un abono posterior a la fecha consultada no saca de la mora ni da excedente", () => {
    const abonos = [{ valor: 1_400_000, fecha: "2026-12-30" }];
    const e = estadoPrestamo(CUOTAS, abonos, "2026-12-14");
    expect(e).toMatchObject({ pagado: 0, excedente: 0, cuotasVencidas: 1, diasAtraso: 1 });
  });

  it("cuenta bien el atraso a través de fin de año y de febrero", () => {
    const cuotas: Cuota[] = [{ numero: 1, vence: "2026-12-31", valor: 1_000 }];
    expect(estadoPrestamo(cuotas, [], "2027-01-01").diasAtraso).toBe(1);
    const bisiesto: Cuota[] = [{ numero: 1, vence: "2028-02-28", valor: 1_000 }];
    expect(estadoPrestamo(bisiesto, [], "2028-03-01").diasAtraso).toBe(2);
  });
});

describe("R-05: días entre fechas", () => {
  it.each([
    ["2026-12-06", "2026-12-06", 0],
    ["2026-12-06", "2026-12-13", 7],
    ["2026-12-13", "2026-12-06", -7],
    ["2027-02-28", "2027-03-01", 1],
    ["2028-02-28", "2028-03-01", 2],
  ])("%s → %s = %i", (desde, hasta, dias) => {
    expect(diasEntre(desde, hasta)).toBe(dias);
  });

  it("rechaza fechas inválidas", () => {
    expect(() => diasEntre("2026-02-29", "2026-03-01")).toThrow(ErrorPrestamo);
  });
});

describe("R-04: validar un abono nuevo", () => {
  const contexto = { saldo: 1_191_600, desembolso: DESEMBOLSO, hoy: "2026-12-20" };

  it("acepta un abono dentro del saldo y con fecha entre el desembolso y hoy", () => {
    expect(validarAbono({ valor: 50_000, fecha: "2026-12-20" }, contexto)).toBe(50_000);
    expect(validarAbono({ valor: 1_191_600, fecha: DESEMBOLSO }, contexto)).toBe(1_191_600);
  });

  it("rechaza un abono que pasa del saldo y dice el máximo", () => {
    expect(() => validarAbono({ valor: 1_191_601, fecha: "2026-12-20" }, contexto)).toThrow(
      "El abono pasa del saldo: el máximo es $ 1.191.600.",
    );
  });

  it("rechaza abonos a un préstamo ya pagado", () => {
    expect(() =>
      validarAbono({ valor: 1, fecha: "2026-12-20" }, { ...contexto, saldo: 0 }),
    ).toThrow("Este préstamo ya está pagado.");
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rechaza el valor %j", (valor) => {
    expect(() => validarAbono({ valor, fecha: "2026-12-20" }, contexto)).toThrow(
      "El abono debe ser un número entero de pesos mayor que cero.",
    );
  });

  it("rechaza abonos cuando el saldo es negativo", () => {
    expect(() =>
      validarAbono({ valor: 1, fecha: "2026-12-20" }, { ...contexto, saldo: -5 }),
    ).toThrow("Este préstamo ya está pagado.");
  });

  it("rechaza una fecha de desembolso inválida", () => {
    expect(() =>
      validarAbono({ valor: 1, fecha: "2026-12-20" }, { ...contexto, desembolso: "2026-02-30" }),
    ).toThrow(/de desembolso/);
  });

  it("rechaza fechas futuras, anteriores al desembolso o inválidas", () => {
    expect(() => validarAbono({ valor: 1, fecha: "2026-12-21" }, contexto)).toThrow(/futura/);
    expect(() => validarAbono({ valor: 1, fecha: "2026-12-05" }, contexto)).toThrow(
      /anterior al desembolso/,
    );
    expect(() => validarAbono({ valor: 1, fecha: "2026-12-32" }, contexto)).toThrow(/no es válida/);
    expect(() =>
      validarAbono({ valor: 1, fecha: "2026-12-20" }, { ...contexto, hoy: "x" }),
    ).toThrow(/de hoy/);
  });

  it.each([Number.NaN, 1.5, Number.POSITIVE_INFINITY])("rechaza un saldo inválido %j", (saldo) => {
    expect(() => validarAbono({ valor: 5, fecha: "2026-12-10" }, { ...contexto, saldo })).toThrow(
      "El saldo del préstamo no es válido; revisa sus datos.",
    );
  });
});
