import { describe, expect, it } from "vitest";
import { calendarioCuotas, ErrorPrestamo, type Frecuencia } from "./prestamo";
import { DIAS_POR_TERMINAR, resumenPanel, type PrestamoPanel } from "./panel";

// Datos sintéticos. 300.000 a 1 mes semanal desde el 1 de diciembre de 2026 → 330.000 en
// 4 cuotas de 82.500 que vencen el 8, 15, 22 y 29 de diciembre.
function prestamo(
  id: string,
  clienteId: string,
  abonos: PrestamoPanel["abonos"] = [],
  { desembolso = "2026-12-01", frecuencia = "semanal" as Frecuencia, meses = 1 } = {},
): PrestamoPanel {
  return {
    id,
    clienteId,
    cliente: { nombre: `Cliente ${clienteId}`, telefono: "3000000000", barrio: "Centro" },
    cuotas: calendarioCuotas({ capital: 300_000, meses, frecuencia, tasa: 1000 }, desembolso),
    abonos,
  };
}

describe("T-15 · R-09: deudores", () => {
  it("sin préstamos todo queda en cero", () => {
    const r = resumenPanel([], "2026-12-09");
    expect(r.deudores).toEqual({
      clientesConSaldo: 0,
      clientesEnMora: 0,
      valorVencido: 0,
      prestamosActivos: 0,
    });
    expect(r.porTerminar).toEqual([]);
    expect(r.alertas).toEqual({ atrasados: [], hoy: [], proximos: [] });
  });

  it("cuenta personas, no préstamos: un cliente con dos préstamos es un deudor", () => {
    const r = resumenPanel(
      [prestamo("p1", "a"), prestamo("p2", "a"), prestamo("p3", "b")],
      "2026-12-08",
    );
    expect(r.deudores.clientesConSaldo).toBe(2);
    expect(r.deudores.prestamosActivos).toBe(3);
  });

  it("un préstamo pagado completo no cuenta como deudor, pero sigue en préstamos activos", () => {
    const r = resumenPanel(
      [prestamo("p1", "a", [{ valor: 330_000, fecha: "2026-12-05" }])],
      "2026-12-09",
    );
    expect(r.deudores.clientesConSaldo).toBe(0);
    expect(r.deudores.clientesEnMora).toBe(0);
    expect(r.deudores.prestamosActivos).toBe(1);
  });

  it("mora: cuenta el cliente una vez y suma lo vencido de todos sus préstamos", () => {
    // Al 16 de diciembre vencieron las cuotas del 8 y del 15: 165.000 por préstamo.
    const r = resumenPanel(
      [
        prestamo("p1", "a"),
        prestamo("p2", "a", [{ valor: 100_000, fecha: "2026-12-08" }]),
        prestamo("p3", "b", [{ valor: 165_000, fecha: "2026-12-15" }]),
      ],
      "2026-12-16",
    );
    expect(r.deudores.clientesEnMora).toBe(1);
    expect(r.deudores.valorVencido).toBe(165_000 + 65_000);
    expect(r.deudores.clientesConSaldo).toBe(2);
  });

  it("la cuota que vence hoy todavía no es mora", () => {
    const r = resumenPanel([prestamo("p1", "a")], "2026-12-08");
    expect(r.deudores.clientesEnMora).toBe(0);
    expect(r.deudores.valorVencido).toBe(0);
    expect(r.alertas.hoy.map((a) => a.creditoId)).toEqual(["p1"]);
  });

  it("los abonos con fecha futura no cuentan todavía", () => {
    const r = resumenPanel(
      [prestamo("p1", "a", [{ valor: 82_500, fecha: "2026-12-20" }])],
      "2026-12-09",
    );
    expect(r.deudores.clientesEnMora).toBe(1);
    expect(r.deudores.valorVencido).toBe(82_500);
  });
});

describe("T-15 · R-09: préstamos que terminan", () => {
  it(`por defecto mira ${DIAS_POR_TERMINAR} días hacia adelante`, () => {
    expect(DIAS_POR_TERMINAR).toBe(7);
  });

  it("entra si la última cuota vence entre hoy y hoy + 7 días, con días y saldo", () => {
    // Última cuota el 29 de diciembre.
    const abonos = [{ valor: 247_500, fecha: "2026-12-22" }];
    expect(resumenPanel([prestamo("p1", "a", abonos)], "2026-12-21").porTerminar).toEqual([]);
    expect(resumenPanel([prestamo("p1", "a", abonos)], "2026-12-22").porTerminar).toEqual([
      {
        prestamoId: "p1",
        cliente: { nombre: "Cliente a", telefono: "3000000000", barrio: "Centro" },
        vence: "2026-12-29",
        dias: 7,
        saldo: 82_500,
      },
    ]);
    expect(resumenPanel([prestamo("p1", "a", abonos)], "2026-12-29").porTerminar).toMatchObject([
      { dias: 0 },
    ]);
  });

  it("si la última cuota ya venció no sale aquí (está en mora)", () => {
    const r = resumenPanel([prestamo("p1", "a")], "2026-12-30");
    expect(r.porTerminar).toEqual([]);
    expect(r.alertas.atrasados.map((a) => a.creditoId)).toEqual(["p1"]);
  });

  it("un préstamo ya pagado no sale aunque su última cuota esté cerca", () => {
    const r = resumenPanel(
      [prestamo("p1", "a", [{ valor: 330_000, fecha: "2026-12-20" }])],
      "2026-12-25",
    );
    expect(r.porTerminar).toEqual([]);
  });

  it("se ordenan por fecha y, el mismo día, por nombre", () => {
    const r = resumenPanel(
      [
        prestamo("p1", "c"),
        prestamo("p2", "b", [], { desembolso: "2026-11-30" }),
        prestamo("p3", "a"),
      ],
      "2026-12-24",
    );
    expect(r.porTerminar.map((p) => p.prestamoId)).toEqual(["p2", "p3", "p1"]);
  });

  it("acepta otro número de días y rechaza uno inválido o una fecha mala", () => {
    expect(resumenPanel([prestamo("p1", "a")], "2026-12-08", 30).porTerminar).toHaveLength(1);
    expect(() => resumenPanel([], "2026-12-08", -1)).toThrow(ErrorPrestamo);
    expect(() => resumenPanel([], "2026-12-08", 1.5)).toThrow(ErrorPrestamo);
    expect(() => resumenPanel([], "09/12/2026")).toThrow(ErrorPrestamo);
  });
});

describe("T-15 · R-09: bordes del resumen (probador)", () => {
  it("R-09: un cliente con un préstamo pagado y otro con saldo cuenta una vez, sin contar el pagado", () => {
    // Al 16 de diciembre: p1 pagado completo; p2 debe las cuotas del 8 y del 15 (165.000).
    const r = resumenPanel(
      [prestamo("p1", "a", [{ valor: 330_000, fecha: "2026-12-05" }]), prestamo("p2", "a")],
      "2026-12-16",
    );
    expect(r.deudores).toEqual({
      clientesConSaldo: 1,
      clientesEnMora: 1,
      valorVencido: 165_000,
      prestamosActivos: 2,
    });
    expect(r.alertas.atrasados.map((a) => a.creditoId)).toEqual(["p2"]);
  });

  it("R-09: abono parcial a la última cuota: sale por terminar con lo que falta, no en mora", () => {
    // Pagó las tres primeras (247.500) y 30.000 de la última (29 de diciembre).
    const r = resumenPanel(
      [prestamo("p1", "a", [{ valor: 277_500, fecha: "2026-12-22" }])],
      "2026-12-26",
    );
    expect(r.deudores.clientesEnMora).toBe(0);
    expect(r.deudores.valorVencido).toBe(0);
    expect(r.porTerminar).toMatchObject([{ prestamoId: "p1", dias: 3, saldo: 52_500 }]);
  });

  it("R-09: un préstamo en mora cuya última cuota vence en la ventana sale en mora y por terminar", () => {
    // Al 23 de diciembre no pagó nada: vencidas 8, 15 y 22 (247.500); la última vence el 29.
    const r = resumenPanel([prestamo("p1", "a")], "2026-12-23");
    expect(r.deudores.valorVencido).toBe(247_500);
    expect(r.alertas.atrasados.map((a) => a.creditoId)).toEqual(["p1"]);
    expect(r.porTerminar).toMatchObject([{ prestamoId: "p1", vence: "2026-12-29", dias: 6 }]);
    expect(r.porTerminar[0].saldo).toBe(330_000);
  });

  it("R-09: la última cuota es la de mayor número aunque las cuotas lleguen desordenadas", () => {
    const p = prestamo("p1", "a");
    const desordenado = { ...p, cuotas: [...p.cuotas].reverse() };
    expect(resumenPanel([desordenado], "2026-12-22").porTerminar).toMatchObject([
      { vence: "2026-12-29", dias: 7 },
    ]);
    // El 8 de diciembre la primera cuota vence hoy, pero la última (29) está a 21 días.
    expect(resumenPanel([desordenado], "2026-12-08").porTerminar).toEqual([]);
  });

  it("R-09: la ventana de 7 días cruza el fin de año", () => {
    // Mensual a 1 mes desde el 3 de diciembre: una cuota de 330.000 el 3 de enero de 2027.
    const p = prestamo("p1", "a", [], { desembolso: "2026-12-03", frecuencia: "mensual" });
    expect(resumenPanel([p], "2026-12-27").porTerminar).toMatchObject([
      { vence: "2027-01-03", dias: 7 },
    ]);
    expect(resumenPanel([p], "2026-12-26").porTerminar).toEqual([]);
  });

  it("R-09 · R-05: las alertas llevan el cliente con su teléfono para el botón Llamar", () => {
    const r = resumenPanel([prestamo("p1", "a")], "2026-12-06");
    expect(r.alertas.proximos).toMatchObject([
      {
        creditoId: "p1",
        cliente: { nombre: "Cliente a", telefono: "3000000000", barrio: "Centro" },
        valor: 82_500,
        vence: "2026-12-08",
      },
    ]);
  });

  it("R-09: totales conocidos con varios clientes a la vez", () => {
    // Al 16 de diciembre (vencidas las cuotas del 8 y del 15 de cada préstamo semanal):
    // - a: p1 al día (165.000 abonados) y p2 pagado completo → con saldo, sin mora.
    // - b: p3 sin abonos → mora de 165.000.
    // - c: p4 con 100.000 → mora de 65.000; p5 sin abonos → mora de 165.000.
    // - d: p6 desembolsado el 10 de diciembre, su primera cuota vence el 17 → con saldo, al día.
    const r = resumenPanel(
      [
        prestamo("p1", "a", [{ valor: 165_000, fecha: "2026-12-15" }]),
        prestamo("p2", "a", [{ valor: 330_000, fecha: "2026-12-10" }]),
        prestamo("p3", "b"),
        prestamo("p4", "c", [{ valor: 100_000, fecha: "2026-12-09" }]),
        prestamo("p5", "c"),
        prestamo("p6", "d", [], { desembolso: "2026-12-10" }),
      ],
      "2026-12-16",
    );
    expect(r.deudores).toEqual({
      clientesConSaldo: 4,
      clientesEnMora: 2,
      valorVencido: 165_000 + 65_000 + 165_000,
      prestamosActivos: 6,
    });
    expect(r.alertas.atrasados.map((a) => a.creditoId).sort()).toEqual(["p3", "p4", "p5"]);
    expect(r.alertas.proximos.map((a) => a.creditoId)).toEqual(["p6"]);
    expect(r.porTerminar).toEqual([]);
  });
});
