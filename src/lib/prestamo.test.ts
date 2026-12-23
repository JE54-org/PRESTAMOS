import { describe, expect, it } from "vitest";
import {
  avisoPlazo,
  calcularPrestamo,
  calendarioCuotas,
  dividirRedondeando,
  ErrorPrestamo,
  esPlazoValido,
  fechaEnColombia,
  formatearPesos,
  interesSimple,
  leerPesos,
  leerPlazo,
  leerTasa,
  MENSAJE_PLAZO_MENSUAL,
  MONTO_MAXIMO,
  opcionesPlazo,
  PLAZO_MAXIMO,
  plazosPara,
  plazoSirve,
  TASA_POR_DEFECTO,
  textoPlazo,
  type DatosPrestamo,
  type Frecuencia,
} from "./prestamo";

const prestamo = (
  capital: number,
  meses: number,
  frecuencia: Frecuencia,
  tasa = TASA_POR_DEFECTO,
): DatosPrestamo => ({ capital, meses, frecuencia, tasa });

describe("R-02 · E-01: tabla de casos de referencia", () => {
  // capital, meses, frecuencia, tasa, total, número de cuotas, valor cuota, última cuota
  const casos: [number, number, Frecuencia, number, number, number, number, number][] = [
    [100_000, 1, "mensual", 1000, 110_000, 1, 110_000, 110_000],
    [300_000, 1, "semanal", 1000, 330_000, 4, 82_500, 82_500],
    [1_000_000, 3, "semanal", 1000, 1_300_000, 12, 108_400, 107_600],
    [1_000_000, 3, "quincenal", 1000, 1_300_000, 6, 216_700, 216_500],
    [1_000_000, 3, "mensual", 1000, 1_300_000, 3, 433_400, 433_200],
    [200_000, 2, "mensual", 750, 230_000, 2, 115_000, 115_000],
    [500_000, 2, "quincenal", 0, 500_000, 4, 125_000, 125_000],
  ];

  it.each(casos)(
    "%i a %i mes(es) %s, tasa %i → total %i en %i cuotas de %i (última %i)",
    (capital, meses, frecuencia, tasa, total, numeroCuotas, valorCuota, ultimaCuota) => {
      expect(calcularPrestamo(prestamo(capital, meses, frecuencia, tasa))).toEqual({
        capital,
        interes: total - capital,
        total,
        numeroCuotas,
        valorCuota,
        ultimaCuota,
      });
    },
  );

  it("la tasa por defecto es 10 % mensual", () => {
    expect(TASA_POR_DEFECTO).toBe(1000);
  });

  it("el interés es simple: no se cobra interés sobre el interés", () => {
    // Compuesto daría 1.331.000; simple da 1.300.000.
    expect(calcularPrestamo(prestamo(1_000_000, 3, "mensual")).total).toBe(1_300_000);
  });

  it("número de cuotas = meses × 4 / 2 / 1", () => {
    expect(calcularPrestamo(prestamo(600_000, 5, "semanal")).numeroCuotas).toBe(20);
    expect(calcularPrestamo(prestamo(600_000, 5, "quincenal")).numeroCuotas).toBe(10);
    expect(calcularPrestamo(prestamo(600_000, 5, "mensual")).numeroCuotas).toBe(5);
  });

  it("redondea el interés al peso más cercano cuando la tasa no da pesos exactos", () => {
    // 100.005 × 10 % = 10.000,5 → 10.001
    expect(calcularPrestamo(prestamo(100_005, 1, "mensual")).interes).toBe(10_001);
  });
});

describe("R-02: redondeo de la cuota", () => {
  const combinaciones = [50_000, 100_000, 137_000, 999_999, 1_000_000, 2_350_000].flatMap(
    (capital) =>
      [1, 2, 3, 6, 12].flatMap((meses) =>
        (["semanal", "quincenal", "mensual"] as const).map((f) => prestamo(capital, meses, f)),
      ),
  );

  it.each(combinaciones)("cuadra el total y redondea a la centena: %o", (datos) => {
    const c = calcularPrestamo(datos);
    expect(c.valorCuota % 100).toBe(0);
    expect(c.valorCuota * (c.numeroCuotas - 1) + c.ultimaCuota).toBe(c.total);
    expect(c.ultimaCuota).toBeGreaterThan(0);
    expect(c.ultimaCuota).toBeLessThanOrEqual(c.valorCuota);
    // Redondeo hacia arriba: la cuota nunca es menor que el valor exacto.
    expect(c.valorCuota).toBeGreaterThanOrEqual(c.total / c.numeroCuotas);
    expect(c.valorCuota - c.total / c.numeroCuotas).toBeLessThan(100);
  });

  it("rechaza un monto tan pequeño que la última cuota quedaría en cero o negativa", () => {
    // 1.000 en 12 cuotas: 83,33 → 100; 11 × 100 = 1.100 > 1.000
    expect(() => calcularPrestamo(prestamo(1_000, 3, "semanal", 0))).toThrow(ErrorPrestamo);
  });
});

describe("R-02: validación de entradas", () => {
  it.each([
    ["capital cero", prestamo(0, 1, "mensual")],
    ["capital negativo", prestamo(-100_000, 1, "mensual")],
    ["capital con decimales", prestamo(100_000.5, 1, "mensual")],
    ["plazo cero", prestamo(100_000, 0, "mensual")],
    ["plazo de medio mes con cuota mensual", prestamo(100_000, 1.5, "mensual")],
    ["plazo que no es de medio mes (1,25)", prestamo(100_000, 1.25, "semanal")],
    ["plazo de medio mes (0,5)", prestamo(100_000, 0.5, "semanal")],
    ["tasa negativa", prestamo(100_000, 1, "mensual", -1)],
    ["tasa con decimales", prestamo(100_000, 1, "mensual", 10.5)],
    [
      "frecuencia inválida",
      { ...prestamo(100_000, 1, "mensual"), frecuencia: "diaria" as Frecuencia },
    ],
  ])("rechaza %s", (_, datos) => {
    expect(() => calcularPrestamo(datos)).toThrow(ErrorPrestamo);
  });
});

describe("R-03: calendario de cuotas", () => {
  const fechas = (datos: DatosPrestamo, desembolso: string) =>
    calendarioCuotas(datos, desembolso).map((c) => c.vence);

  it("semanal: cada 7 días, la primera una semana después del desembolso", () => {
    expect(fechas(prestamo(300_000, 1, "semanal"), "2026-03-01")).toEqual([
      "2026-03-08",
      "2026-03-15",
      "2026-03-22",
      "2026-03-29",
    ]);
  });

  it("semanal: cruza el cambio de año", () => {
    expect(fechas(prestamo(300_000, 1, "semanal"), "2026-12-20")).toEqual([
      "2026-12-27",
      "2027-01-03",
      "2027-01-10",
      "2027-01-17",
    ]);
  });

  it("quincenal: cada 15 días (decisión del 2026-12-10)", () => {
    expect(fechas(prestamo(300_000, 2, "quincenal"), "2026-03-01")).toEqual([
      "2026-03-16",
      "2026-03-31",
      "2026-04-15",
      "2026-04-30",
    ]);
  });

  it("mensual: mismo día del mes siguiente", () => {
    expect(fechas(prestamo(300_000, 3, "mensual"), "2026-03-10")).toEqual([
      "2026-04-10",
      "2026-05-10",
      "2026-06-10",
    ]);
  });

  it("mensual: el día 31 se ajusta al último día de los meses cortos sin correrse", () => {
    expect(fechas(prestamo(300_000, 4, "mensual"), "2026-01-31")).toEqual([
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
      "2026-05-31",
    ]);
  });

  it("mensual: respeta el 29 de febrero en año bisiesto", () => {
    expect(fechas(prestamo(300_000, 1, "mensual"), "2028-01-31")).toEqual(["2028-02-29"]);
  });

  it("numera las cuotas y la última lleva el ajuste del redondeo", () => {
    const cuotas = calendarioCuotas(prestamo(1_000_000, 3, "semanal"), "2026-03-01");
    expect(cuotas).toHaveLength(12);
    expect(cuotas.map((c) => c.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(cuotas.slice(0, 11).every((c) => c.valor === 108_400)).toBe(true);
    expect(cuotas[11].valor).toBe(107_600);
    expect(cuotas.reduce((suma, c) => suma + c.valor, 0)).toBe(1_300_000);
  });

  it.each(["2026-02-30", "2026-13-01", "01/03/2026", ""])(
    "rechaza la fecha de desembolso inválida %j",
    (desembolso) => {
      expect(() => calendarioCuotas(prestamo(300_000, 1, "semanal"), desembolso)).toThrow(
        ErrorPrestamo,
      );
    },
  );
});

describe("R-02: lectura de la tasa escrita por el usuario", () => {
  it.each([
    ["10", 1000],
    ["7,5", 750],
    ["7.25", 725],
    [" 12 ", 1200],
    ["0", 0],
  ])("%j → %i", (texto, esperado) => {
    expect(leerTasa(texto)).toBe(esperado);
  });

  it.each(["", "abc", "-1", "1.234", "10%"])("rechaza %j", (texto) => {
    expect(() => leerTasa(texto)).toThrow(ErrorPrestamo);
  });
});

describe("formato de pesos", () => {
  it("usa separador de miles con punto y sin decimales", () => {
    expect(formatearPesos(1_300_000)).toMatch(/^\$\s?1\.300\.000$/);
  });
});

describe("R-02: lectura del monto escrito por el usuario", () => {
  it.each([
    ["1.000.000", 1_000_000],
    ["300000", 300_000],
    ["$ 150.000", 150_000],
  ])("%j → %i", (texto, esperado) => {
    expect(leerPesos(texto)).toBe(esperado);
  });

  it.each(["", "abc", "100,50", "-5000", "1e6"])("rechaza %j", (texto) => {
    expect(() => leerPesos(texto)).toThrow(ErrorPrestamo);
  });
});

describe("R-03: fecha de hoy en Colombia", () => {
  it("usa la hora de Bogotá (UTC−5), no la UTC", () => {
    // 4 de dic. 02:00 UTC = 3 de dic. 21:00 en Bogotá
    expect(fechaEnColombia(new Date("2026-12-04T02:00:00Z"))).toBe("2026-12-03");
    expect(fechaEnColombia(new Date("2026-12-04T05:00:00Z"))).toBe("2026-12-04");
  });
});

describe("R-02: bordes del cálculo", () => {
  it("redondea hacia abajo el interés cuando la fracción es menor que medio peso", () => {
    // 100.003 × 10 % = 10.000,3 → 10.000 (ni hacia arriba ni truncando el caso de ,5)
    expect(calcularPrestamo(prestamo(100_003, 1, "mensual")).interes).toBe(10_000);
  });

  it("redondea el interés una sola vez sobre todo el plazo, no mes a mes", () => {
    // 100.005 × 10 % × 3 = 30.001,5 → 30.002 (mes a mes daría 3 × 10.001 = 30.003)
    expect(calcularPrestamo(prestamo(100_005, 3, "mensual")).interes).toBe(30_002);
  });

  it("acepta la tasa con decimales: 7,25 % sobre 1.000.000 a 2 meses", () => {
    expect(calcularPrestamo(prestamo(1_000_000, 2, "mensual", 725)).total).toBe(1_145_000);
  });

  it("rechaza cuando la última cuota quedaría exactamente en cero", () => {
    // 300 en 4 cuotas: 75 → 100; 3 × 100 = 300 → última 0
    expect(() => calcularPrestamo(prestamo(300, 1, "semanal", 0))).toThrow(ErrorPrestamo);
  });

  it("acepta cuando la última cuota queda en 1 peso", () => {
    // 301 en 4 cuotas: 75,25 → 100; 3 × 100 = 300 → última 1
    expect(calcularPrestamo(prestamo(301, 1, "semanal", 0))).toMatchObject({
      valorCuota: 100,
      ultimaCuota: 1,
    });
  });

  it("cuota exacta en centenas: no sube a la centena siguiente", () => {
    // 1.200 en 12 cuotas = 100 exactos
    expect(calcularPrestamo(prestamo(1_200, 3, "semanal", 0))).toMatchObject({
      valorCuota: 100,
      ultimaCuota: 100,
    });
  });

  it.each([
    ["capital NaN", prestamo(Number.NaN, 1, "mensual")],
    ["capital infinito", prestamo(Number.POSITIVE_INFINITY, 1, "mensual")],
    ["capital fuera del rango entero seguro", prestamo(2 ** 53, 1, "mensual")],
    ["plazo NaN", prestamo(100_000, Number.NaN, "mensual")],
    ["plazo negativo", prestamo(100_000, -1, "mensual")],
    ["tasa NaN", prestamo(100_000, 1, "mensual", Number.NaN)],
  ])("rechaza %s", (_, datos) => {
    expect(() => calcularPrestamo(datos)).toThrow(ErrorPrestamo);
  });

  it("el monto en cero se rechaza por la validación del monto, no por el redondeo", () => {
    expect(() => calcularPrestamo(prestamo(0, 1, "mensual"))).toThrow(/mayor que cero/);
  });

  it("acepta el mínimo: 1 mes, tasa 0", () => {
    expect(calcularPrestamo(prestamo(100, 1, "mensual", 0))).toMatchObject({
      total: 100,
      numeroCuotas: 1,
      ultimaCuota: 100,
    });
  });

  it.each([
    ["0,29", 29],
    ["1.15", 115],
  ])("lectura de tasa sin error de coma flotante: %j → %i", (texto, esperado) => {
    expect(leerTasa(texto)).toBe(esperado);
  });
});

describe("R-03: bordes del calendario", () => {
  const fechas = (datos: DatosPrestamo, desembolso: string) =>
    calendarioCuotas(datos, desembolso).map((c) => c.vence);

  it("mensual: cruza el cambio de año y ajusta febrero sin correr los meses siguientes", () => {
    expect(fechas(prestamo(400_000, 4, "mensual"), "2026-11-30")).toEqual([
      "2026-12-30",
      "2027-01-30",
      "2027-02-28",
      "2027-03-30",
    ]);
  });

  it("mensual: 12 cuotas desde el 31 de enero en año bisiesto", () => {
    expect(fechas(prestamo(1_200_000, 12, "mensual"), "2028-01-31")).toEqual([
      "2028-02-29",
      "2028-03-31",
      "2028-04-30",
      "2028-05-31",
      "2028-06-30",
      "2028-07-31",
      "2028-08-31",
      "2028-09-30",
      "2028-10-31",
      "2028-11-30",
      "2028-12-31",
      "2029-01-31",
    ]);
  });

  it("mensual: el 29 de febrero bisiesto vence el 29 de cada mes siguiente", () => {
    expect(fechas(prestamo(300_000, 3, "mensual"), "2028-02-29")).toEqual([
      "2028-03-29",
      "2028-04-29",
      "2028-05-29",
    ]);
  });

  it("quincenal: cruza el 29 de febrero bisiesto y el cambio de año", () => {
    expect(fechas(prestamo(300_000, 1, "quincenal"), "2028-02-20")).toEqual([
      "2028-03-06",
      "2028-03-21",
    ]);
    expect(fechas(prestamo(300_000, 1, "quincenal"), "2026-12-25")).toEqual([
      "2027-01-09",
      "2027-01-24",
    ]);
  });

  it("semanal: cuenta el 29 de febrero bisiesto", () => {
    expect(fechas(prestamo(300_000, 1, "semanal"), "2028-02-22")[0]).toBe("2028-02-29");
  });

  it("todas las cuotas de un préstamo cuadran el total y vencen en orden", () => {
    for (const frecuencia of ["semanal", "quincenal", "mensual"] as const) {
      const datos = prestamo(2_350_000, 12, frecuencia);
      const cuotas = calendarioCuotas(datos, "2026-01-31");
      expect(cuotas.reduce((s, c) => s + c.valor, 0)).toBe(calcularPrestamo(datos).total);
      const vence = cuotas.map((c) => c.vence);
      expect([...vence].sort()).toEqual(vence);
      expect(new Set(vence).size).toBe(vence.length);
    }
  });

  it("acepta el 29 de febrero solo en año bisiesto", () => {
    expect(() => calendarioCuotas(prestamo(300_000, 1, "semanal"), "2028-02-29")).not.toThrow();
    expect(() => calendarioCuotas(prestamo(300_000, 1, "semanal"), "2026-02-29")).toThrow(
      ErrorPrestamo,
    );
  });

  it.each(["2026-03-00", "2026-04-31", "2026-3-1", "2026-03-01T00:00"])(
    "rechaza la fecha de desembolso inválida %j",
    (desembolso) => {
      expect(() => calendarioCuotas(prestamo(300_000, 1, "semanal"), desembolso)).toThrow(
        ErrorPrestamo,
      );
    },
  );

  it("rechaza los datos inválidos del préstamo antes de generar fechas", () => {
    expect(() => calendarioCuotas(prestamo(0, 1, "semanal"), "2026-03-01")).toThrow(ErrorPrestamo);
  });

  it("la fecha en Colombia cambia justo a medianoche de Bogotá", () => {
    expect(fechaEnColombia(new Date("2026-12-04T04:59:59Z"))).toBe("2026-12-03");
    expect(fechaEnColombia(new Date("2027-01-01T04:59:59Z"))).toBe("2026-12-31");
  });
});

describe("R-02: topes de monto y plazo (decisión del responsable)", () => {
  it("acepta el monto máximo ($10.000.000) y rechaza un peso más", () => {
    expect(calcularPrestamo(prestamo(MONTO_MAXIMO, 1, "mensual")).total).toBe(11_000_000);
    expect(() => calcularPrestamo(prestamo(MONTO_MAXIMO + 1, 1, "mensual"))).toThrow(
      /monto máximo/,
    );
  });

  it("acepta el plazo máximo (12 meses) y rechaza 13", () => {
    const c = calcularPrestamo(prestamo(1_000_000, PLAZO_MAXIMO, "semanal"));
    expect(c.numeroCuotas).toBe(48);
    expect(c.total).toBe(2_200_000);
    expect(() => calcularPrestamo(prestamo(1_000_000, PLAZO_MAXIMO + 1, "mensual"))).toThrow(
      /de 1 a 12/,
    );
  });

  it("los topes valen lo que decidió el responsable", () => {
    expect(MONTO_MAXIMO).toBe(10_000_000);
    expect(PLAZO_MAXIMO).toBe(12);
  });

  it("rechaza una tasa tan alta que el cálculo perdería exactitud", () => {
    expect(() => calcularPrestamo(prestamo(MONTO_MAXIMO, 12, "mensual", 1e11))).toThrow(
      /demasiado alta/,
    );
  });
});

describe("R-02: el punto del monto solo separa miles", () => {
  it.each([
    ["1.000", 1_000],
    ["10.000.000", 10_000_000],
    ["  $1.500.000 ", 1_500_000],
  ])("%j → %i", (texto, esperado) => {
    expect(leerPesos(texto)).toBe(esperado);
  });

  it.each(["1000.50", "1.0.0", "1.00", "1.0000", ".500", "1.000.", "1 000"])(
    "rechaza %j",
    (texto) => {
      expect(() => leerPesos(texto)).toThrow(ErrorPrestamo);
    },
  );
});

describe("R-02 (T-29): plazo en medios meses", () => {
  // Casos de referencia de la decisión del 2026-12-22; la prueba pgTAP plazo_medio_mes.test.sql
  // comprueba los mismos números en la base.
  it.each([
    // capital, meses, frecuencia, tasa, interés, total, cuotas, valor cuota, última cuota
    [1_000_000, 1.5, "semanal", 1000, 150_000, 1_150_000, 6, 191_700, 191_500],
    [1_000_000, 1.5, "quincenal", 1000, 150_000, 1_150_000, 3, 383_400, 383_200],
    [300_000, 1.5, "quincenal", 2000, 90_000, 390_000, 3, 130_000, 130_000],
    [1_000_000, 2.5, "semanal", 2000, 500_000, 1_500_000, 10, 150_000, 150_000],
    [1_000_000, 11.5, "quincenal", 1000, 1_150_000, 2_150_000, 23, 93_500, 93_000],
  ] as const)(
    "%i a %s meses %s al %i: interés %i, total %i, %i cuotas de %i (última %i)",
    (capital, meses, frecuencia, tasa, interes, total, numeroCuotas, valorCuota, ultimaCuota) => {
      expect(calcularPrestamo(prestamo(capital, meses, frecuencia, tasa))).toEqual({
        capital,
        interes,
        total,
        numeroCuotas,
        valorCuota,
        ultimaCuota,
      });
    },
  );

  it("medio peso en el interés sube (100.010 × 10 % × 1,5 = 15.001,5 → 15.002), como la base", () => {
    const c = calcularPrestamo(prestamo(100_010, 1.5, "semanal"));
    expect(c.interes).toBe(15_002);
    expect(c.total).toBe(115_012);
    expect(c.valorCuota).toBe(19_200);
    expect(c.ultimaCuota).toBe(19_012);
    // Y una fracción menor que medio peso baja: 100.001 × 10 % × 1,5 = 15.000,15 → 15.000.
    expect(calcularPrestamo(prestamo(100_001, 1.5, "semanal")).interes).toBe(15_000);
  });

  it("el interés es proporcional: 1,5 meses = un mes y medio de interés", () => {
    const unMes = calcularPrestamo(prestamo(1_000_000, 1, "semanal")).interes;
    const dosMeses = calcularPrestamo(prestamo(1_000_000, 2, "semanal")).interes;
    expect(calcularPrestamo(prestamo(1_000_000, 1.5, "semanal")).interes).toBe(
      (unMes + dosMeses) / 2,
    );
  });

  it("los casos de meses enteros no cambian (E-01)", () => {
    expect(calcularPrestamo(prestamo(100_000, 1, "mensual")).total).toBe(110_000);
    expect(calcularPrestamo(prestamo(1_000_000, 3, "semanal")).total).toBe(1_300_000);
    expect(calcularPrestamo(prestamo(1_000_000, 3, "semanal")).valorCuota).toBe(108_400);
  });

  it("con cuota mensual no se acepta medio mes, con un mensaje claro", () => {
    expect(() => calcularPrestamo(prestamo(1_000_000, 1.5, "mensual"))).toThrow(
      MENSAJE_PLAZO_MENSUAL,
    );
    expect(calcularPrestamo(prestamo(1_000_000, 2, "mensual")).numeroCuotas).toBe(2);
  });

  it("calendario de 1,5 meses: 6 semanas o 3 quincenas desde el desembolso", () => {
    const semanal = calendarioCuotas(prestamo(1_000_000, 1.5, "semanal"), "2026-12-22");
    expect(semanal.map((c) => c.vence)).toEqual([
      "2026-12-29",
      "2027-01-05",
      "2027-01-12",
      "2027-01-19",
      "2027-01-26",
      "2027-02-02",
    ]);
    const quincenal = calendarioCuotas(prestamo(1_000_000, 1.5, "quincenal"), "2026-12-22");
    expect(quincenal.map((c) => [c.vence, c.valor])).toEqual([
      ["2027-01-06", 383_400],
      ["2027-01-21", 383_400],
      ["2027-02-05", 383_200],
    ]);
  });

  it("esPlazoValido y plazoSirve: de 1 a 12 en medios meses; mensual solo enteros", () => {
    for (const m of [1, 1.5, 2, 6.5, 11.5, 12]) expect(esPlazoValido(m)).toBe(true);
    for (const m of [0, 0.5, 1.25, 1.49, 12.5, 13, Number.NaN])
      expect(esPlazoValido(m)).toBe(false);
    expect(plazoSirve(1.5, "semanal")).toBe(true);
    expect(plazoSirve(1.5, "quincenal")).toBe(true);
    expect(plazoSirve(1.5, "mensual")).toBe(false);
    expect(plazoSirve(2, "mensual")).toBe(true);
  });

  it("plazosPara: 23 opciones semanal y quincenal, 12 mensual", () => {
    expect(plazosPara("semanal")).toHaveLength(23);
    expect(plazosPara("semanal").slice(0, 4)).toEqual([1, 1.5, 2, 2.5]);
    expect(plazosPara("quincenal").at(-1)).toBe(12);
    expect(plazosPara("mensual")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("textoPlazo usa coma decimal y singular para 1 mes", () => {
    expect(textoPlazo(1)).toBe("1 mes");
    expect(textoPlazo(1.5)).toBe("1,5 meses");
    expect(textoPlazo(12)).toBe("12 meses");
  });

  it("leerPlazo acepta '3', '1.5' y '1,5'; rechaza otras fracciones", () => {
    expect(leerPlazo("3")).toBe(3);
    expect(leerPlazo("1.5")).toBe(1.5);
    expect(leerPlazo(" 1,5 ")).toBe(1.5);
    for (const t of ["1.25", "1,4", "", "uno", "1.", "-1"]) expect(leerPlazo(t)).toBeNaN();
  });

  it("avisoPlazo solo avisa con medio mes y cuota mensual", () => {
    expect(avisoPlazo("1.5", "mensual")).toBe(MENSAJE_PLAZO_MENSUAL);
    expect(avisoPlazo("1.5", "semanal")).toBeUndefined();
    expect(avisoPlazo("2", "mensual")).toBeUndefined();
    expect(avisoPlazo("", "mensual")).toBeUndefined();
  });

  it("opcionesPlazo: al pasar a mensual con 1,5 elegido, lo deja a la vista marcado", () => {
    const mensual = opcionesPlazo("mensual", "1.5");
    expect(mensual).toHaveLength(13);
    expect(mensual[1]).toEqual({ valor: "1.5", texto: "1,5 meses (no sirve)" });
    expect(opcionesPlazo("mensual", "2")).toHaveLength(12);
    expect(opcionesPlazo("semanal", "1.5")[1]).toEqual({ valor: "1.5", texto: "1,5 meses" });
  });

  it("interesSimple y dividirRedondeando son exactos (la mitad sube)", () => {
    expect(dividirRedondeando(30_000, 20_000)).toBe(2); // 1,5 → 2
    expect(dividirRedondeando(29_999, 20_000)).toBe(1);
    expect(dividirRedondeando(0, 20_000)).toBe(0);
    expect(interesSimple(1_000_000, 1000, 1.5)).toBe(150_000);
    // Cerca del límite de exactitud de JavaScript, sin perder el último peso.
    const n = Number.MAX_SAFE_INTEGER - 9_999; // termina en …0992: n / 20.000 no es exacto
    expect(dividirRedondeando(n, 20_000)).toBe(
      Number((BigInt(n) * BigInt(2) + BigInt(20_000)) / BigInt(40_000)),
    );
  });

  it("el límite de exactitud cuenta en medios meses, como la base", () => {
    // 10.000.000 × tasa × 3 medios meses debe ser un entero seguro.
    const tasaLimite = Math.floor(Number.MAX_SAFE_INTEGER / (MONTO_MAXIMO * 3));
    expect(() => calcularPrestamo(prestamo(MONTO_MAXIMO, 1.5, "semanal", tasaLimite))).not.toThrow(
      /demasiado alta/,
    );
    expect(() => calcularPrestamo(prestamo(MONTO_MAXIMO, 1.5, "semanal", tasaLimite + 1))).toThrow(
      /demasiado alta/,
    );
    // Probador T-29: los mismos números que acepta la base (plazo_medio_mes.test.sql).
    expect(tasaLimite).toBe(300_239_975);
    expect(calcularPrestamo(prestamo(MONTO_MAXIMO, 1.5, "semanal", tasaLimite))).toEqual({
      capital: 10_000_000,
      interes: 450_359_962_500,
      total: 450_369_962_500,
      numeroCuotas: 6,
      valorCuota: 75_061_660_500,
      ultimaCuota: 75_061_660_000,
    });
  });
});
