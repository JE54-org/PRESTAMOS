import { describe, expect, it } from "vitest";
import { leerCuenta, resumirPrestamo } from "./cuenta-cliente";

// Forma que devuelve `cuenta_cliente` (Diego del seed, ciclo 2, tres abonos de 82.500).
const DIEGO = {
  nombre: "Diego Muestra",
  prestamos: [
    {
      id: "00000000-0000-4000-9000-0000000000d1",
      ciclo: 2,
      capital: 300000,
      meses: 1,
      frecuencia: "semanal",
      tasa: 1000,
      total: 330000,
      numero_cuotas: 4,
      valor_cuota: 82500,
      ultima_cuota: 82500,
      desembolso: "2026-11-02",
      estado: "activo",
      abonado: 247500,
      cuotas: [
        { numero: 1, vence: "2026-11-09", valor: 82500 },
        { numero: 2, vence: "2026-11-16", valor: 82500 },
        { numero: 3, vence: "2026-11-23", valor: 82500 },
        { numero: 4, vence: "2026-11-30", valor: 82500 },
      ],
      abonos: [
        { valor: 82500, fecha: "2026-11-09" },
        { valor: 82500, fecha: "2026-11-16" },
        { valor: 82500, fecha: "2026-11-23" },
      ],
    },
  ],
};

describe("R-07: lectura de la cuenta del cliente", () => {
  it("lee la respuesta de la base", () => {
    const c = leerCuenta(DIEGO);
    expect(c.nombre).toBe("Diego Muestra");
    expect(c.prestamos).toHaveLength(1);
    expect(c.prestamos[0]).toMatchObject({
      ciclo: 2,
      total: 330000,
      abonado: 247500,
      numeroCuotas: 4,
    });
    expect(c.prestamos[0].cuotas[3]).toEqual({ numero: 4, vence: "2026-11-30", valor: 82500 });
  });

  it("un cliente sin préstamos tiene la lista vacía", () => {
    expect(leerCuenta({ nombre: "Sin créditos", prestamos: [] }).prestamos).toEqual([]);
  });

  it.each([
    ["nula", null],
    ["sin nombre", { prestamos: [] }],
    ["préstamos no lista", { nombre: "X", prestamos: {} }],
    ["monto con decimales", { ...DIEGO, prestamos: [{ ...DIEGO.prestamos[0], total: 330000.5 }] }],
    ["monto en texto", { ...DIEGO, prestamos: [{ ...DIEGO.prestamos[0], abonado: "247500" }] }],
    [
      "frecuencia desconocida",
      { ...DIEGO, prestamos: [{ ...DIEGO.prestamos[0], frecuencia: "diaria" }] },
    ],
    ["préstamo anulado", { ...DIEGO, prestamos: [{ ...DIEGO.prestamos[0], estado: "anulado" }] }],
    [
      "fecha mal escrita",
      { ...DIEGO, prestamos: [{ ...DIEGO.prestamos[0], desembolso: "02/11/2026" }] },
    ],
  ])("rechaza una cuenta %s", (_, datos) => {
    expect(() => leerCuenta(datos)).toThrow(/mal formada/);
  });
});

describe("R-07: resumen de cada préstamo", () => {
  const cuotas = DIEGO.prestamos[0].cuotas;

  it("con tres cuotas pagadas, falta la cuarta completa", () => {
    expect(resumirPrestamo({ total: 330000, abonado: 247500, cuotas })).toEqual({
      saldo: 82500,
      cuotasCubiertas: 3,
      proxima: { numero: 4, vence: "2026-11-30", falta: 82500 },
    });
  });

  it("un abono parcial descuenta de la cuota más antigua", () => {
    expect(resumirPrestamo({ total: 330000, abonado: 100000, cuotas })).toEqual({
      saldo: 230000,
      cuotasCubiertas: 1,
      proxima: { numero: 2, vence: "2026-11-16", falta: 65000 },
    });
  });

  it("sin abonos, la próxima es la primera", () => {
    expect(resumirPrestamo({ total: 330000, abonado: 0, cuotas }).proxima).toEqual({
      numero: 1,
      vence: "2026-11-09",
      falta: 82500,
    });
  });

  it("pagado del todo: saldo cero y sin próxima cuota", () => {
    expect(resumirPrestamo({ total: 330000, abonado: 330000, cuotas })).toEqual({
      saldo: 0,
      cuotasCubiertas: 4,
      proxima: null,
    });
  });

  it("si abonó de más, el saldo no queda negativo", () => {
    expect(resumirPrestamo({ total: 330000, abonado: 340000, cuotas }).saldo).toBe(0);
  });

  it("la última cuota ajustada se cubre con su propio valor", () => {
    const c2 = [
      { numero: 1, vence: "2026-10-15", valor: 533400 },
      { numero: 2, vence: "2026-11-15", valor: 533000 },
    ];
    expect(resumirPrestamo({ total: 1066400, abonado: 1066400, cuotas: c2 }).cuotasCubiertas).toBe(
      2,
    );
    expect(resumirPrestamo({ total: 1066400, abonado: 1066399, cuotas: c2 }).proxima).toEqual({
      numero: 2,
      vence: "2026-11-15",
      falta: 1,
    });
  });

  it("no depende del orden en que lleguen las cuotas", () => {
    const desordenadas = [cuotas[2], cuotas[0], cuotas[3], cuotas[1]];
    expect(
      resumirPrestamo({ total: 330000, abonado: 165000, cuotas: desordenadas }).proxima?.numero,
    ).toBe(3);
  });
});
