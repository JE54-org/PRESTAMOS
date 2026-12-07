import { describe, expect, it } from "vitest";
import { alertasDeCobro, cobrosPendientesHoy, type CreditoCobro } from "./cobros";
import { sumarDiasIso } from "./fechas";
import { calendarioCuotas, ErrorPrestamo, type Frecuencia } from "./prestamo";

// Datos sintéticos. Caso base: 1.000.000 a 3 meses semanal desde el 6 de diciembre de 2026:
// 12 cuotas de 108.400 (la última de 107.600); vencen el 13, 20 y 27 de diciembre, 3 de enero…
function credito(
  id: string,
  nombre: string,
  abonos: CreditoCobro["abonos"] = [],
  desembolso = "2026-12-06",
  frecuencia: Frecuencia = "semanal",
): CreditoCobro {
  return {
    id,
    cliente: { nombre, telefono: "3000000000", barrio: "Centro" },
    cuotas: calendarioCuotas({ capital: 1_000_000, meses: 3, frecuencia, tasa: 1000 }, desembolso),
    abonos,
  };
}

describe("T-11 · R-09: a quién cobrar", () => {
  it("sin créditos no hay alertas", () => {
    expect(alertasDeCobro([], "2026-12-13")).toEqual({ atrasados: [], hoy: [], proximos: [] });
  });

  it("la cuota que vence hoy va en «hoy» con su valor", () => {
    const a = alertasDeCobro([credito("c1", "Ana")], "2026-12-13");
    expect(a.atrasados).toEqual([]);
    expect(a.hoy).toEqual([
      {
        creditoId: "c1",
        cliente: { nombre: "Ana", telefono: "3000000000", barrio: "Centro" },
        grupo: "hoy",
        valor: 108_400,
        vence: "2026-12-13",
        diasAtraso: 0,
        cuota: 1,
        totalCuotas: 12,
      },
    ]);
  });

  it("si ya abonó parte de la cuota de hoy, se cobra solo lo que falta", () => {
    const a = alertasDeCobro(
      [credito("c1", "Ana", [{ valor: 40_000, fecha: "2026-12-12" }])],
      "2026-12-13",
    );
    expect(a.hoy[0].valor).toBe(68_400);
  });

  it("si ya pagó la cuota de hoy, no aparece en «hoy» y la siguiente queda fuera de la ventana", () => {
    const a = alertasDeCobro(
      [credito("c1", "Ana", [{ valor: 108_400, fecha: "2026-12-13" }])],
      "2026-12-13",
    );
    expect(a).toEqual({ atrasados: [], hoy: [], proximos: [] });
  });

  it("una cuota que vence dentro de 1 a 3 días va en «próximos» con su fecha", () => {
    for (const [hoy, dias] of [
      ["2026-12-12", 1],
      ["2026-12-10", 3],
    ] as const) {
      const a = alertasDeCobro([credito("c1", "Ana")], hoy);
      expect(a.proximos, `${dias} días`).toMatchObject([
        { grupo: "proximo", vence: "2026-12-13", valor: 108_400, cuota: 1 },
      ]);
    }
  });

  it("una cuota que vence en 4 días todavía no aparece", () => {
    expect(alertasDeCobro([credito("c1", "Ana")], "2026-12-09").proximos).toEqual([]);
  });

  it("la ventana se puede cambiar", () => {
    expect(alertasDeCobro([credito("c1", "Ana")], "2026-12-06", 7).proximos).toHaveLength(1);
    expect(alertasDeCobro([credito("c1", "Ana")], "2026-12-12", 0).proximos).toEqual([]);
  });

  it("con cuotas vencidas va en «atrasados»: lo vencido, días de atraso y la cuota más antigua", () => {
    // Al 22 de diciembre debe la del 13 (9 días) y la del 20.
    const a = alertasDeCobro([credito("c1", "Ana")], "2026-12-22");
    expect(a.atrasados).toMatchObject([
      { grupo: "atrasado", valor: 216_800, diasAtraso: 9, vence: "2026-12-13", cuota: 1 },
    ]);
    expect(a.hoy).toEqual([]);
    expect(a.proximos).toEqual([]);
  });

  it("atrasado con cuota que también vence hoy: se cobra todo junto en una sola alerta", () => {
    const a = alertasDeCobro([credito("c1", "Ana")], "2026-12-20");
    expect(a.atrasados).toMatchObject([{ valor: 216_800, diasAtraso: 7 }]);
    expect(a.hoy).toEqual([]);
  });

  it("un abono parcial a lo vencido baja el valor a cobrar pero sigue atrasado", () => {
    const a = alertasDeCobro(
      [credito("c1", "Ana", [{ valor: 100_000, fecha: "2026-12-14" }])],
      "2026-12-16",
    );
    expect(a.atrasados).toMatchObject([{ valor: 8_400, diasAtraso: 3 }]);
  });

  it("el crédito pagado no aparece aunque sus fechas ya pasaron", () => {
    const a = alertasDeCobro(
      [credito("c1", "Ana", [{ valor: 1_300_000, fecha: "2026-12-10" }])],
      "2027-03-30",
    );
    expect(a).toEqual({ atrasados: [], hoy: [], proximos: [] });
  });

  it("solo cuentan los abonos hechos hasta hoy", () => {
    const a = alertasDeCobro(
      [credito("c1", "Ana", [{ valor: 108_400, fecha: "2026-12-14" }])],
      "2026-12-13",
    );
    expect(a.hoy).toHaveLength(1);
  });

  it("ordena: atrasados por días de atraso y luego por valor; hoy por nombre; próximos por fecha", () => {
    const creditos = [
      credito("a1", "Beto", [], "2026-12-08"), // al 22: vence 15 (7 días)
      credito("a2", "Ana", [], "2026-12-06"), // al 22: vence 13 (9 días)
      credito("a3", "Carla", [{ valor: 100_000, fecha: "2026-12-14" }], "2026-12-08"), // 7 días, debe menos
      credito("h1", "Zoe", [], "2026-12-15"), // vence 22: hoy
      credito("h2", "Luis", [], "2026-12-15"), // vence 22: hoy
      credito("p1", "Mario", [], "2026-12-18"), // vence 25: próximo
      credito("p2", "Dora", [], "2026-12-16"), // vence 23: próximo
      credito("p3", "Abel", [], "2026-12-16"), // vence 23: próximo
    ];
    const a = alertasDeCobro(creditos, "2026-12-22");
    expect(a.atrasados.map((x) => x.creditoId)).toEqual(["a2", "a1", "a3"]);
    expect(a.hoy.map((x) => x.cliente.nombre)).toEqual(["Luis", "Zoe"]);
    expect(a.proximos.map((x) => x.creditoId)).toEqual(["p3", "p2", "p1"]);
    expect(cobrosPendientesHoy(a)).toBe(5);
  });

  it("funciona con cuotas quincenales y mensuales", () => {
    const quincenal = credito("q", "Ana", [], "2026-12-06", "quincenal"); // vence 20 de diciembre
    const mensual = credito("m", "Beto", [], "2026-12-06", "mensual"); // vence 6 de enero
    const a = alertasDeCobro([quincenal, mensual], "2027-01-04");
    expect(a.atrasados).toMatchObject([{ creditoId: "q", diasAtraso: 15 }]);
    expect(a.proximos).toMatchObject([{ creditoId: "m", vence: "2027-01-06" }]);
  });

  it("cada crédito da una sola alerta aunque el cliente tenga varios créditos", () => {
    const a = alertasDeCobro(
      [credito("c1", "Ana", [], "2026-12-06"), credito("c2", "Ana", [], "2026-12-06")],
      "2026-12-13",
    );
    expect(a.hoy.map((x) => x.creditoId).sort()).toEqual(["c1", "c2"]);
  });

  it.each([-1, 1.5, Number.NaN])("rechaza %j días hacia adelante", (dias) => {
    expect(() => alertasDeCobro([], "2026-12-13", dias)).toThrow(ErrorPrestamo);
  });

  it("rechaza una fecha de hoy inválida", () => {
    expect(() => alertasDeCobro([], "2026-02-30")).toThrow(/hoy no es válida/);
  });
});

describe("T-11: sumar días a una fecha", () => {
  it.each([
    ["2026-12-31", 1, "2027-01-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2026-12-13", -7, "2026-12-06"],
    ["2026-12-13", 0, "2026-12-13"],
  ])("%s + %i = %s", (fecha, dias, esperado) => {
    expect(sumarDiasIso(fecha, dias)).toBe(esperado);
  });

  it("devuelve null con una fecha inválida", () => {
    expect(sumarDiasIso("2026-13-01", 1)).toBeNull();
  });
});
