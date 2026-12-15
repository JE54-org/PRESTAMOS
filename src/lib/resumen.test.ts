import { describe, expect, it } from "vitest";
import { calcularPrestamo, calendarioCuotas, type DatosPrestamo } from "./prestamo";
import {
  conSaldo,
  cuotasPorMesTexto,
  fechaLarga,
  NOMBRE_FRECUENCIA,
  resumenTexto,
  textoCuotas,
  textoTasa,
} from "./resumen";

const datos: DatosPrestamo = { capital: 1_000_000, meses: 3, frecuencia: "semanal", tasa: 1000 };

describe("R-03: saldo después de cada cuota", () => {
  it("baja con cada cuota y termina en cero", () => {
    const cuotas = conSaldo(calendarioCuotas(datos, "2026-12-06"));
    expect(cuotas[0].saldo).toBe(1_300_000 - 108_400);
    expect(cuotas[10].saldo).toBe(107_600);
    expect(cuotas[11].saldo).toBe(0);
    for (let i = 1; i < cuotas.length; i++) {
      expect(cuotas[i - 1].saldo - cuotas[i].saldo).toBe(cuotas[i].valor);
    }
  });

  it("conserva número, fecha y valor de cada cuota", () => {
    const base = calendarioCuotas(datos, "2026-12-06");
    expect(conSaldo(base)).toEqual(
      base.map((c, i) => ({ ...c, saldo: expect.any(Number) as number, numero: i + 1 })),
    );
  });

  it("R-03: con una sola cuota el saldo queda en cero", () => {
    const d: DatosPrestamo = { capital: 100_000, meses: 1, frecuencia: "mensual", tasa: 1000 };
    const cuotas = conSaldo(calendarioCuotas(d, "2026-12-06"));
    expect(cuotas).toHaveLength(1);
    expect(cuotas[0]).toMatchObject({ valor: 110_000, saldo: 0 });
  });

  it("R-03: el primer saldo es el total menos la primera cuota, en cada frecuencia", () => {
    for (const frecuencia of ["semanal", "quincenal", "mensual"] as const) {
      const d: DatosPrestamo = { ...datos, frecuencia };
      const calc = calcularPrestamo(d);
      const cuotas = conSaldo(calendarioCuotas(d, "2026-12-06"));
      expect(cuotas[0].saldo).toBe(calc.total - calc.valorCuota);
      expect(cuotas.at(-1)?.saldo).toBe(0);
      expect(cuotas.every((c) => Number.isInteger(c.saldo) && c.saldo >= 0)).toBe(true);
    }
  });

  it("R-03: no modifica las cuotas que recibe", () => {
    const base = calendarioCuotas(datos, "2026-12-06");
    const copia = structuredClone(base);
    conSaldo(base);
    expect(base).toEqual(copia);
    expect(base[0]).not.toHaveProperty("saldo");
  });

  it("una lista vacía queda vacía", () => {
    expect(conSaldo([])).toEqual([]);
  });
});

describe("R-02: resumen para enviar al cliente", () => {
  it("incluye monto, plazo, interés, total, cuotas y fechas", () => {
    const cuotas = calendarioCuotas(datos, "2026-12-06");
    const texto = resumenTexto(calcularPrestamo(datos), 3, "semanal", 1000, cuotas);
    const lineas = texto.split("\n");
    expect(lineas[0]).toBe("Préstamos JE · Simulación");
    expect(lineas[1]).toMatch(/^Monto: \$\s?1\.000\.000$/);
    expect(lineas[2]).toBe("Plazo: 3 meses, pago semanal");
    expect(lineas[3]).toMatch(/^Interés: 10 % mensual \(\$\s?300\.000\)$/);
    expect(lineas[4]).toMatch(/^Total a pagar: \$\s?1\.300\.000$/);
    expect(lineas[5]).toMatch(/^12 cuotas de \$\s?108\.400 \(la última de \$\s?107\.600\)$/);
    expect(lineas[6]).toBe("Primera cuota: 13 de diciembre de 2026");
    expect(lineas[7]).toBe("Última cuota: 28 de febrero de 2027");
  });

  it("sin ajuste en la última cuota no la menciona", () => {
    const d: DatosPrestamo = { capital: 300_000, meses: 1, frecuencia: "semanal", tasa: 1000 };
    const texto = resumenTexto(calcularPrestamo(d), 1, "semanal", 1000, []);
    expect(texto).toMatch(/4 cuotas de \$\s?82\.500$/m);
    expect(texto).toContain("Plazo: 1 mes, pago semanal");
    expect(texto).not.toContain("Primera cuota");
  });

  it("con una sola cuota dice 1 cuota y no repite la última", () => {
    const d: DatosPrestamo = { capital: 100_000, meses: 1, frecuencia: "mensual", tasa: 1000 };
    const cuotas = calendarioCuotas(d, "2026-12-06");
    const texto = resumenTexto(calcularPrestamo(d), 1, "mensual", 1000, cuotas);
    expect(texto).toMatch(/^1 cuota de \$\s?110\.000$/m);
    expect(texto).toContain("Primera cuota: 6 de enero de 2027");
    expect(texto).not.toContain("Última cuota");
  });

  it("R-02: describe el pago mensual y usa plural desde 2 meses", () => {
    const d: DatosPrestamo = { capital: 1_000_000, meses: 12, frecuencia: "mensual", tasa: 750 };
    const lineas = resumenTexto(calcularPrestamo(d), 12, "mensual", 750, []).split("\n");
    expect(lineas[2]).toBe("Plazo: 12 meses, pago mensual");
    expect(lineas[3]).toMatch(/^Interés: 7,5 % mensual \(\$\s?900\.000\)$/);
    expect(lineas).toHaveLength(6);
    const d2: DatosPrestamo = { ...d, meses: 2 };
    expect(resumenTexto(calcularPrestamo(d2), 2, "mensual", 750, [])).toContain(
      "Plazo: 2 meses, pago mensual",
    );
  });

  it("describe el quincenal como cada 15 días", () => {
    const d: DatosPrestamo = { ...datos, frecuencia: "quincenal" };
    expect(resumenTexto(calcularPrestamo(d), 3, "quincenal", 1000, [])).toContain(
      "pago quincenal (cada 15 días)",
    );
  });
});

describe("textos de apoyo", () => {
  it.each([
    [1000, "10 %"],
    [750, "7,5 %"],
    [725, "7,25 %"],
    [0, "0 %"],
    [1, "0,01 %"],
    [10000, "100 %"],
  ])("tasa %i → %j", (tasa, texto) => {
    expect(textoTasa(tasa)).toBe(texto);
  });

  it.each([
    [1, "semanal", "1 cuota de"],
    [12, "semanal", "12 cuotas semanales de"],
    [6, "quincenal", "6 cuotas quincenales de"],
    [3, "mensual", "3 cuotas mensuales de"],
  ] as const)("%i cuota(s) %s → %j", (numero, frecuencia, texto) => {
    expect(textoCuotas(numero, frecuencia)).toBe(texto);
  });

  it("nombre de cada frecuencia", () => {
    expect(NOMBRE_FRECUENCIA).toEqual({
      semanal: "Semanal",
      quincenal: "Quincenal",
      mensual: "Mensual",
    });
  });

  it("fecha larga en español sin correrse por la zona horaria", () => {
    expect(fechaLarga("2027-01-01")).toBe("1 de enero de 2027");
  });

  it.each([
    ["2028-02-29", "29 de febrero de 2028"],
    ["2026-12-31", "31 de diciembre de 2026"],
    ["2027-09-09", "9 de septiembre de 2027"],
  ])("R-03: fecha larga %s → %j", (iso, texto) => {
    expect(fechaLarga(iso)).toBe(texto);
  });

  it.each([
    ["semanal", "4 cuotas por mes"],
    ["quincenal", "2 cuotas por mes"],
    ["mensual", "1 cuota por mes"],
  ] as const)("%s → %j", (f, texto) => {
    expect(cuotasPorMesTexto(f)).toBe(texto);
  });
});
