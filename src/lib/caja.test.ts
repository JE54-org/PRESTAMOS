// R-14: caja y resumen financiero de la cartera (T-12).
import { describe, expect, it } from "vitest";
import {
  avisarFaltaDeCaja,
  inicioDeCaja,
  deudasConTrabajadores,
  ErrorCaja,
  formatearRentabilidad,
  leerFormularioMovimiento,
  resumenCaja,
  resumenTrabajadores,
  validarMovimiento,
  type CicloCaja,
  type FormularioMovimiento,
  type ResumenTrabajador,
} from "./caja";
import { formatearPesos } from "./prestamo";

const ciclo = (
  prestamoId: string,
  c: number,
  total: number,
  abonado: number,
  entregado: number | null,
  estado: CicloCaja["estado"] = "activo",
  // Por defecto el ciclo pasó por la caja: salió de ella y sus abonos entraron a ella.
  enCaja = true,
  abonadoEnCaja = abonado,
): CicloCaja => ({
  prestamoId,
  estado,
  ciclo: c,
  total,
  abonado,
  entregado,
  enCaja,
  abonadoEnCaja,
  trabajadorId: null,
  interesTrabajador: 0,
});

/** Un ciclo de antes de abrir la caja, con `abonadoEnCaja` abonado desde que abrió. */
const previo = (
  prestamoId: string,
  c: number,
  total: number,
  abonado: number,
  entregado: number,
  abonadoEnCaja = 0,
) => ciclo(prestamoId, c, total, abonado, entregado, "activo", false, abonadoEnCaja);

// Los ciclos de los datos sintéticos de supabase/seed.sql (como los da la vista ciclos_caja).
const SEED: CicloCaja[] = [
  ciclo("a1", 1, 1_300_000, 433_600, 1_000_000),
  ciclo("b1", 1, 600_000, 150_000, 500_000),
  ciclo("c1", 1, 330_000, 0, 300_000),
  ciclo("c2", 1, 3_200_000, 1_066_800, 2_000_000),
  ciclo("d1", 1, 330_000, 160_000, 300_000),
  ciclo("d1", 2, 330_000, 247_500, 130_000),
];

describe("R-14: resumenCaja", () => {
  it("R-14: sin préstamos ni movimientos todo es cero y no hay rentabilidad", () => {
    expect(resumenCaja([], [])).toEqual({
      ingresos: 0,
      retiros: 0,
      entregado: 0,
      capitalPrevio: 0,
      prestadoEnCaja: 0,
      cobradoEnCaja: 0,
      cobrado: 0,
      pagadoTrabajadores: 0,
      efectivo: 0,
      deudaTrabajadores: 0,
      disponible: 0,
      porCobrar: 0,
      capitalEnCalle: 0,
      interesPorCobrar: 0,
      totalSinGanancia: 0,
      totalConGanancia: 0,
      gananciaEsperada: 0,
      gananciaCobrada: 0,
      rentabilidadEsperada: null,
      rentabilidadCobrada: null,
      prestamosActivos: 0,
      gananciaTrabajadores: 0,
      gananciaTrabajadoresCobrada: 0,
    });
  });

  it("R-14: solo movimientos: disponible = ingresos − retiros", () => {
    const r = resumenCaja(
      [],
      [
        { tipo: "ingreso", valor: 2_000_000 },
        { tipo: "ingreso", valor: 500_000 },
        { tipo: "retiro", valor: 300_000 },
      ],
    );
    expect(r).toMatchObject({
      ingresos: 2_500_000,
      retiros: 300_000,
      disponible: 2_200_000,
      totalSinGanancia: 2_200_000,
      totalConGanancia: 2_200_000,
    });
  });

  it("R-14: préstamo nuevo sin abonos (300.000 al 10 % a 1 mes)", () => {
    const r = resumenCaja(
      [ciclo("p", 1, 330_000, 0, 300_000)],
      [{ tipo: "ingreso", valor: 1_000_000 }],
    );
    expect(r).toMatchObject({
      entregado: 300_000,
      disponible: 700_000,
      porCobrar: 330_000,
      capitalEnCalle: 300_000,
      interesPorCobrar: 30_000,
      totalSinGanancia: 1_000_000,
      totalConGanancia: 1_030_000,
      gananciaEsperada: 30_000,
      gananciaCobrada: 0,
      rentabilidadEsperada: 0.1,
      rentabilidadCobrada: 0,
      prestamosActivos: 1,
    });
  });

  it("R-14: un abono se reparte entre capital e interés en la proporción del préstamo", () => {
    // 1.000.000 → 1.300.000; abono de 130.000 = 100.000 de capital + 30.000 de interés.
    const r = resumenCaja([ciclo("p", 1, 1_300_000, 130_000, 1_000_000)], []);
    expect(r).toMatchObject({
      cobrado: 130_000,
      capitalEnCalle: 900_000,
      porCobrar: 1_170_000,
      interesPorCobrar: 270_000,
      gananciaCobrada: 30_000,
      gananciaEsperada: 300_000,
    });
  });

  it("R-14: con el préstamo pagado se recupera todo el capital, sin redondeos", () => {
    const r = resumenCaja([ciclo("p", 1, 1_300_000, 1_300_000, 1_000_000)], []);
    expect(r).toMatchObject({
      capitalEnCalle: 0,
      porCobrar: 0,
      gananciaCobrada: 300_000,
      gananciaEsperada: 300_000,
      disponible: 300_000,
      rentabilidadCobrada: 0.3,
      rentabilidadEsperada: 0.3,
    });
  });

  it("R-14 · E-01: datos de prueba (cinco préstamos, uno renovado) con totales conocidos", () => {
    const r = resumenCaja(SEED, [
      { tipo: "ingreso", valor: 5_000_000 },
      { tipo: "retiro", valor: 200_000 },
    ]);
    expect(r).toEqual({
      ingresos: 5_000_000,
      retiros: 200_000,
      entregado: 4_230_000,
      capitalPrevio: 0,
      prestadoEnCaja: 4_230_000,
      cobradoEnCaja: 2_057_900,
      cobrado: 2_057_900,
      pagadoTrabajadores: 0,
      // Sin préstamos de trabajadores no se les debe nada: el efectivo es el disponible.
      efectivo: 2_627_900,
      deudaTrabajadores: 0,
      disponible: 2_627_900,
      porCobrar: 3_862_100,
      // Por préstamo: 666.462 + 375.000 + 300.000 + 1.333.250 + 71.136.
      capitalEnCalle: 2_745_848,
      interesPorCobrar: 1_116_252,
      totalSinGanancia: 5_373_748,
      totalConGanancia: 6_490_000,
      // Suma de los intereses: 300.000 + 100.000 + 30.000 + 1.200.000 + 30.000 + 30.000.
      gananciaEsperada: 1_690_000,
      gananciaCobrada: 573_748,
      rentabilidadEsperada: 1_690_000 / 4_230_000,
      rentabilidadCobrada: 573_748 / 4_230_000,
      prestamosActivos: 5,
      gananciaTrabajadores: 0,
      gananciaTrabajadoresCobrada: 0,
    });
    // La ganancia esperada es la ya cobrada más el interés que falta.
    expect(r.gananciaCobrada + r.interesPorCobrar).toBe(r.gananciaEsperada);
  });

  it("R-14: renovación: el interés que se rueda al ciclo nuevo no cuenta como capital", () => {
    // 100.000 → 130.000 sin abonos; se renueva sin entregar más (capital nuevo 130.000, total
    // 169.000) y se paga todo: salieron 100.000 y volvieron 169.000.
    const r = resumenCaja(
      [ciclo("p", 1, 130_000, 0, 100_000), ciclo("p", 2, 169_000, 169_000, 0)],
      [],
    );
    expect(r).toMatchObject({
      entregado: 100_000,
      cobrado: 169_000,
      capitalEnCalle: 0,
      gananciaCobrada: 69_000,
      gananciaEsperada: 69_000,
    });
  });

  it("R-14: renovación con dinero entregado suma al capital real del préstamo", () => {
    // Ciclo 1: 300.000 → 330.000, abonado 160.000; ciclo 2 entrega 130.000 más.
    const r = resumenCaja(
      [ciclo("d", 1, 330_000, 160_000, 300_000), ciclo("d", 2, 330_000, 0, 130_000)],
      [],
    );
    // Capital recuperado en el ciclo 1: 160.000 × 300.000 / 330.000 = 145.455 (redondeado).
    expect(r.capitalEnCalle).toBe(300_000 - 145_455 + 130_000);
    expect(r.porCobrar).toBe(330_000);
    expect(r.entregado).toBe(430_000);
  });

  it("R-14: los ciclos llegan en cualquier orden", () => {
    const desordenado = [SEED[5], SEED[2], SEED[4], SEED[0], SEED[3], SEED[1]];
    expect(resumenCaja(desordenado, [])).toEqual(resumenCaja(SEED, []));
  });

  it("R-14: un préstamo anulado no cuenta", () => {
    const r = resumenCaja([ciclo("x", 1, 330_000, 50_000, 300_000, "anulado")], []);
    expect(r).toMatchObject({ entregado: 0, cobrado: 0, porCobrar: 0, prestamosActivos: 0 });
  });

  it("R-14: un préstamo cerrado como pagado con faltante no queda por cobrar y baja la ganancia", () => {
    const r = resumenCaja([ciclo("p", 1, 130_000, 90_000, 100_000, "pagado")], []);
    expect(r).toMatchObject({
      porCobrar: 0,
      capitalEnCalle: 0,
      gananciaEsperada: -10_000,
      // Hallazgo del probador: la pérdida también baja la ganancia cobrada.
      gananciaCobrada: -10_000,
      rentabilidadCobrada: -0.1,
      prestamosActivos: 0,
    });
  });

  it("R-14: un abono de más no hace negativo lo por cobrar", () => {
    const r = resumenCaja([ciclo("p", 1, 130_000, 140_000, 100_000)], []);
    expect(r).toMatchObject({ porCobrar: 0, capitalEnCalle: 0, cobrado: 140_000 });
  });

  it("R-14: el disponible puede quedar negativo si falta registrar ingresos", () => {
    expect(resumenCaja([ciclo("p", 1, 330_000, 0, 300_000)], []).disponible).toBe(-300_000);
  });

  it("R-14: datos incompletos o inválidos se rechazan con un mensaje claro", () => {
    expect(() => resumenCaja([ciclo("p", 1, 330_000, 0, null)], [])).toThrow(ErrorCaja);
    expect(() => resumenCaja([ciclo("p", 1, 330_000, 0, null)], [])).toThrow(/entregado/);
    expect(() => resumenCaja([ciclo("p", 2, 330_000, 0, 1)], [])).toThrow(/seguidos/);
    expect(() =>
      resumenCaja([ciclo("p", 1, 330_000, 0, 300_000), ciclo("p", 1, 330_000, 0, 300_000)], []),
    ).toThrow(/seguidos/);
    expect(() => resumenCaja([ciclo("p", 1, 0, 0, 300_000)], [])).toThrow(/pesos enteros/);
    expect(() => resumenCaja([ciclo("p", 1, 330_000, 0.5, 300_000)], [])).toThrow(/pesos enteros/);
    expect(() => resumenCaja([], [{ tipo: "ingreso", valor: 0 }])).toThrow(/mayor que cero/);
    expect(() => resumenCaja([], [{ tipo: "ingreso", valor: 1.5 }])).toThrow(/mayor que cero/);
    expect(() => resumenCaja([], [{ tipo: "prestamo" as "ingreso", valor: 1 }])).toThrow(
      /ingreso ni retiro/,
    );
  });
});

describe("R-14: formatearRentabilidad", () => {
  it("R-14: porcentaje con máximo un decimal y raya si no hay", () => {
    expect(formatearRentabilidad(0.3)).toBe("30 %");
    expect(formatearRentabilidad(0.1234)).toBe("12,3 %");
    expect(formatearRentabilidad(0)).toBe("0 %");
    expect(formatearRentabilidad(-0.05)).toBe("-5 %");
    expect(formatearRentabilidad(null)).toBe("—");
    // Hallazgo del probador: una pérdida muy pequeña no se muestra como "-0 %".
    expect(formatearRentabilidad(-1 / 4_230_000)).toBe("0 %");
    expect(formatearRentabilidad(-0.0004)).toBe("0 %");
  });
});

const HOY = "2026-12-07";
const BUENO: FormularioMovimiento = {
  tipo: "ingreso",
  monto: "1.500.000",
  fecha: "2026-12-07",
  nota: "  Ahorros   de noviembre ",
};

function errores(cambios: Partial<FormularioMovimiento>) {
  const r = validarMovimiento({ ...BUENO, ...cambios }, HOY);
  if (r.ok) throw new Error("se esperaba un error");
  return r.errores;
}

describe("R-14: validarMovimiento", () => {
  it("R-14: ingreso válido con la nota limpia", () => {
    expect(validarMovimiento(BUENO, HOY)).toEqual({
      ok: true,
      valor: {
        tipo: "ingreso",
        valor: 1_500_000,
        fecha: "2026-12-07",
        nota: "Ahorros de noviembre",
      },
    });
  });

  it("R-14: retiro de una fecha anterior y sin nota", () => {
    expect(
      validarMovimiento(
        { ...BUENO, tipo: "retiro", monto: "$ 200000", fecha: "2026-11-30", nota: "  " },
        HOY,
      ),
    ).toEqual({
      ok: true,
      valor: { tipo: "retiro", valor: 200_000, fecha: "2026-11-30", nota: null },
    });
  });

  it("R-14: tipo que no es ingreso ni retiro", () => {
    expect(errores({ tipo: "prestamo" })).toEqual({ tipo: "Elige si es un ingreso o un retiro." });
    expect(errores({ tipo: "" })).toEqual({ tipo: "Elige si es un ingreso o un retiro." });
  });

  it("R-14: monto vacío, en cero, con centavos o sobre el máximo", () => {
    expect(errores({ monto: " " })).toEqual({ monto: "Escribe el monto." });
    expect(errores({ monto: "0" })).toEqual({ monto: "El monto debe ser mayor que cero." });
    expect(errores({ monto: "100,50" }).monto).toMatch(/sin centavos/);
    expect(errores({ monto: "1.000.000.001" })).toEqual({
      monto: `El monto máximo es ${formatearPesos(1_000_000_000)}.`,
    });
    expect(validarMovimiento({ ...BUENO, monto: "1.000.000.000" }, HOY).ok).toBe(true);
  });

  it("R-14: fecha vacía, inexistente o futura", () => {
    expect(errores({ fecha: "" })).toEqual({ fecha: "Elige la fecha." });
    expect(errores({ fecha: "2026-02-30" })).toEqual({ fecha: "Elige la fecha." });
    expect(errores({ fecha: "2026-12-08" })).toEqual({
      fecha: "La fecha no puede ser después de hoy.",
    });
  });

  it("R-14: nota de más de 120 letras (contadas tras juntar espacios)", () => {
    expect(errores({ nota: "a".repeat(121) })).toEqual({
      nota: "La nota tiene máximo 120 letras.",
    });
    expect(validarMovimiento({ ...BUENO, nota: "a".repeat(120) }, HOY).ok).toBe(true);
    expect(validarMovimiento({ ...BUENO, nota: `${"a ".repeat(60)}   ` }, HOY).ok).toBe(true);
  });

  it("R-14: todos los errores a la vez", () => {
    const e = errores({ tipo: "", monto: "", fecha: "", nota: "x".repeat(200) });
    expect(Object.keys(e).sort()).toEqual(["fecha", "monto", "nota", "tipo"]);
  });
});

describe("R-14: leerFormularioMovimiento", () => {
  it("R-14: lee los cuatro campos y deja vacío lo que falta o no es texto", () => {
    const f = new FormData();
    f.set("tipo", "retiro");
    f.set("monto", "50.000");
    f.set("nota", new Blob(["x"]));
    expect(leerFormularioMovimiento(f)).toEqual({
      tipo: "retiro",
      monto: "50.000",
      fecha: "",
      nota: "",
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Probador T-12: invariantes, bordes y mensajes.

/** Comprueba las identidades de R-14 que deben cumplirse con cualquier cartera de préstamos activos. */
function comprobarInvariantes(r: ReturnType<typeof resumenCaja>) {
  const recuperado = r.cobrado - r.gananciaCobrada;
  // Capital en la calle = entregado − capital recuperado.
  expect(r.capitalEnCalle).toBe(r.entregado - recuperado);
  // Ganancia cobrada + interés por cobrar = ganancia esperada.
  expect(r.gananciaCobrada + r.interesPorCobrar).toBe(r.gananciaEsperada);
  expect(r.gananciaEsperada).toBe(r.cobrado + r.porCobrar - r.entregado);
  expect(r.disponible).toBe(r.ingresos - r.retiros - r.entregado + r.cobrado);
  expect(r.interesPorCobrar).toBe(r.porCobrar - r.capitalEnCalle);
  expect(r.totalSinGanancia).toBe(r.disponible + r.capitalEnCalle);
  expect(r.totalConGanancia).toBe(r.disponible + r.porCobrar);
  expect(r.capitalEnCalle).toBeGreaterThanOrEqual(0);
  expect(r.capitalEnCalle).toBeLessThanOrEqual(r.entregado);
  for (const k of Object.keys(r) as (keyof typeof r)[]) {
    const v = r[k];
    if (typeof v === "number" && !k.startsWith("rentabilidad"))
      expect(Number.isSafeInteger(v)).toBe(true);
  }
  if (r.entregado > 0) {
    expect(r.rentabilidadEsperada).toBe(r.gananciaEsperada / r.entregado);
    expect(r.rentabilidadCobrada).toBe(r.gananciaCobrada / r.entregado);
  }
}

/** Generador pseudoaleatorio determinista (LCG) para armar carteras de prueba repetibles. */
function generador(semilla: number) {
  let s = semilla >>> 0;
  return (max: number) => {
    s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
    return s % max;
  };
}

describe("R-14: invariantes de la caja (probador T-12)", () => {
  it("R-14: con los datos del seed se cumplen todas las identidades", () => {
    comprobarInvariantes(
      resumenCaja(SEED, [
        { tipo: "ingreso", valor: 5_000_000 },
        { tipo: "retiro", valor: 200_000 },
      ]),
    );
  });

  it("R-14: abonos que obligan a redondear la parte de capital", () => {
    for (const abonado of [1, 2, 7, 11, 99_999, 164_999, 165_001, 329_998, 329_999, 330_000]) {
      const r = resumenCaja([ciclo("p", 1, 330_000, abonado, 300_000)], []);
      comprobarInvariantes(r);
      expect(r.capitalEnCalle).toBe(300_000 - Math.round((abonado * 300_000) / 330_000));
    }
  });

  it("R-14: el último peso abonado deja el capital en cero y la ganancia completa", () => {
    const casi = resumenCaja([ciclo("p", 1, 330_000, 329_999, 300_000)], []);
    expect(casi).toMatchObject({ capitalEnCalle: 1, porCobrar: 1, interesPorCobrar: 0 });
    const todo = resumenCaja([ciclo("p", 1, 330_000, 330_000, 300_000)], []);
    expect(todo).toMatchObject({ capitalEnCalle: 0, gananciaCobrada: 30_000 });
  });

  it("R-14: renovación de tres ciclos con abonos parciales y dinero entregado", () => {
    const ciclos = [
      ciclo("r", 1, 1_300_000, 777_777, 1_000_000),
      ciclo("r", 2, 1_100_000, 333_333, 250_000),
      ciclo("r", 3, 900_000, 123_457, 0),
    ];
    const r = resumenCaja(ciclos, [{ tipo: "ingreso", valor: 2_000_000 }]);
    comprobarInvariantes(r);
    expect(r.entregado).toBe(1_250_000);
    expect(r.cobrado).toBe(777_777 + 333_333 + 123_457);
    expect(r.porCobrar).toBe(900_000 - 123_457);
    // Capital real a mano: 1.000.000 − round(777.777 × 1.000.000 / 1.300.000) = 401.710;
    // + 250.000 = 651.710 − round(333.333 × 651.710 / 1.100.000) = 454.222;
    // − round(123.457 × 454.222 / 900.000) = 391.914.
    expect(r.capitalEnCalle).toBe(391_914);
    expect(r.prestamosActivos).toBe(1);
  });

  it("R-14: carteras pseudoaleatorias (deterministas) de préstamos activos cumplen las identidades", () => {
    const azar = generador(20261207);
    for (let caso = 0; caso < 300; caso++) {
      const ciclos: CicloCaja[] = [];
      const prestamos = 1 + azar(6);
      for (let p = 0; p < prestamos; p++) {
        const numCiclos = 1 + azar(4);
        for (let c = 1; c <= numCiclos; c++) {
          const total = 1 + azar(5_000_000);
          // A veces se paga completo o de más.
          const forma = azar(5);
          const abonado =
            forma === 0
              ? 0
              : forma === 1
                ? total
                : forma === 2
                  ? total + azar(50_000)
                  : azar(total);
          const entregado = c === 1 ? 1 + azar(total) : azar(2_000_000);
          ciclos.push(ciclo(`p${p}`, c, total, abonado, entregado));
        }
      }
      const r = resumenCaja(ciclos, [
        { tipo: "ingreso", valor: 1 + azar(10_000_000) },
        { tipo: "retiro", valor: 1 + azar(1_000_000) },
      ]);
      comprobarInvariantes(r);
      expect(r.prestamosActivos).toBe(prestamos);
    }
  });

  it("R-14: un préstamo pagado completo cumple las identidades y suma al disponible", () => {
    const r = resumenCaja(
      [
        ciclo("pagado", 1, 330_000, 330_000, 300_000, "pagado"),
        ciclo("activo", 1, 1_300_000, 130_000, 1_000_000),
      ],
      [{ tipo: "ingreso", valor: 1_500_000 }],
    );
    comprobarInvariantes(r);
    expect(r).toMatchObject({
      entregado: 1_300_000,
      cobrado: 460_000,
      disponible: 660_000,
      prestamosActivos: 1,
      porCobrar: 1_170_000,
      capitalEnCalle: 900_000,
    });
  });
});

describe("R-14: resumenCaja, bordes (probador T-12)", () => {
  it("R-14: el anulado se ignora y los demás préstamos sí cuentan", () => {
    const r = resumenCaja(
      [
        ciclo("x", 1, 330_000, 50_000, 300_000, "anulado"),
        ciclo("p", 1, 330_000, 0, 300_000),
        ciclo("q", 1, 130_000, 130_000, 100_000, "pagado"),
      ],
      [],
    );
    expect(r).toMatchObject({
      entregado: 400_000,
      cobrado: 130_000,
      porCobrar: 330_000,
      capitalEnCalle: 300_000,
      prestamosActivos: 1,
    });
  });

  it("R-14: un anulado con datos incompletos no rompe el resumen", () => {
    const r = resumenCaja(
      [ciclo("x", 3, 0, 0, null, "anulado"), ciclo("p", 1, 330_000, 0, 300_000)],
      [],
    );
    expect(r.entregado).toBe(300_000);
  });

  it("R-14: varios ingresos y retiros se suman por separado", () => {
    const r = resumenCaja(
      [],
      [
        { tipo: "retiro", valor: 1 },
        { tipo: "ingreso", valor: 1_000_000_000 },
        { tipo: "retiro", valor: 999 },
        { tipo: "ingreso", valor: 1 },
      ],
    );
    expect(r).toMatchObject({ ingresos: 1_000_000_001, retiros: 1_000, disponible: 999_999_001 });
  });

  it("R-14: no cambia el orden de la lista que recibe", () => {
    const entrada = [SEED[5], SEED[4]];
    const copia = entrada.map((c) => ({ ...c }));
    resumenCaja(entrada, []);
    expect(entrada).toEqual(copia);
  });

  it("R-14: renovación entregando cero en el ciclo 1 no deja rentabilidad indefinida", () => {
    // Un préstamo cuyo ciclo 1 quedó con entregado 0 (dato raro) no divide por cero.
    const r = resumenCaja([ciclo("p", 1, 330_000, 0, 0)], []);
    expect(r.entregado).toBe(0);
    expect(r.rentabilidadEsperada).toBeNull();
    expect(r.rentabilidadCobrada).toBeNull();
  });

  it("R-14: mensajes de cada dato inválido de los ciclos", () => {
    const mensaje = (c: CicloCaja) => {
      try {
        resumenCaja([c], []);
      } catch (e) {
        expect(e).toBeInstanceOf(ErrorCaja);
        return (e as Error).message;
      }
      throw new Error("se esperaba un error");
    };
    const enteros = "El ciclo 1 de un préstamo tiene valores que no son pesos enteros.";
    expect(mensaje(ciclo("p", 1, -330_000, 0, 300_000))).toBe(enteros);
    expect(mensaje(ciclo("p", 1, 330_000.5, 0, 300_000))).toBe(enteros);
    expect(mensaje(ciclo("p", 1, Number.NaN, 0, 300_000))).toBe(enteros);
    expect(mensaje(ciclo("p", 1, 330_000, -1, 300_000))).toBe(enteros);
    expect(mensaje(ciclo("p", 1, 330_000, Infinity, 300_000))).toBe(enteros);
    const falta = "Falta el dinero entregado en el ciclo 1 de un préstamo; revisa su historial.";
    expect(mensaje(ciclo("p", 1, 330_000, 0, null))).toBe(falta);
    expect(mensaje(ciclo("p", 1, 330_000, 0, -1))).toBe(falta);
    expect(mensaje(ciclo("p", 1, 330_000, 0, 0.5))).toBe(falta);
    expect(mensaje(ciclo("p", 0, 330_000, 0, 300_000))).toBe(
      "Los ciclos de un préstamo no van seguidos desde el 1; revisa su historial.",
    );
  });

  it("R-14: ciclos saltados (1 y 3) se rechazan", () => {
    expect(() =>
      resumenCaja([ciclo("p", 1, 330_000, 0, 300_000), ciclo("p", 3, 330_000, 0, 0)], []),
    ).toThrow(/seguidos/);
  });

  it("R-14: movimientos negativos, no numéricos o fuera de rango se rechazan", () => {
    const msj = "Cada movimiento de caja debe ser un número entero de pesos mayor que cero.";
    for (const valor of [-1, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => resumenCaja([], [{ tipo: "retiro", valor }])).toThrow(msj);
    }
    expect(() => resumenCaja([], [{ tipo: "retiro", valor: 1 }])).not.toThrow();
  });
});

describe("R-14: formatearRentabilidad, bordes (probador T-12)", () => {
  it("R-14: redondea a un decimal con coma y agrupa los miles", () => {
    expect(formatearRentabilidad(0.12349)).toBe("12,3 %");
    expect(formatearRentabilidad(0.12351)).toBe("12,4 %");
    expect(formatearRentabilidad(0.0005)).toBe("0,1 %");
    expect(formatearRentabilidad(1)).toBe("100 %");
    expect(formatearRentabilidad(1.5)).toBe("150 %");
    expect(formatearRentabilidad(25)).toBe("2.500 %");
  });

  it("R-14: la rentabilidad del seed sale como 40 % esperada y 13,6 % ya ganada", () => {
    const r = resumenCaja(SEED, []);
    expect(formatearRentabilidad(r.rentabilidadEsperada)).toBe("40 %");
    expect(formatearRentabilidad(r.rentabilidadCobrada)).toBe("13,6 %");
  });
});

describe("R-14: validarMovimiento, bordes (probador T-12)", () => {
  it("R-14: la fecha se recorta y la de hoy se acepta; el día siguiente no, aun al cambiar de año", () => {
    const r = validarMovimiento({ ...BUENO, fecha: "  2026-12-07 " }, HOY);
    expect(r.ok && r.valor.fecha).toBe("2026-12-07");
    expect(validarMovimiento({ ...BUENO, fecha: "2026-12-31" }, "2026-12-31").ok).toBe(true);
    expect(validarMovimiento({ ...BUENO, fecha: "2027-01-01" }, "2026-12-31")).toEqual({
      ok: false,
      errores: { fecha: "La fecha no puede ser después de hoy." },
    });
    // Usa el `hoy` que recibe, no el reloj.
    expect(validarMovimiento({ ...BUENO, fecha: "2030-05-05" }, "2030-05-05").ok).toBe(true);
    expect(validarMovimiento({ ...BUENO, fecha: "2000-01-01" }, HOY).ok).toBe(true);
  });

  it("R-14: fechas en otro formato se rechazan", () => {
    for (const fecha of ["07/12/2026", "2026-12-7", "2026-13-01", "hoy", "2026-12-07T00:00"]) {
      expect(errores({ fecha })).toEqual({ fecha: "Elige la fecha." });
    }
  });

  it("R-14: el tipo distingue mayúsculas y espacios", () => {
    expect(errores({ tipo: "Ingreso" })).toEqual({ tipo: "Elige si es un ingreso o un retiro." });
    expect(errores({ tipo: " retiro" })).toEqual({ tipo: "Elige si es un ingreso o un retiro." });
  });

  it("R-14: montos con letras, negativos o enormes", () => {
    const sinCentavos = "El monto debe ser un número entero de pesos, sin centavos.";
    expect(errores({ monto: "mil" })).toEqual({ monto: sinCentavos });
    expect(errores({ monto: "-5000" })).toEqual({ monto: sinCentavos });
    expect(errores({ monto: "1000.50" })).toEqual({ monto: sinCentavos });
    expect(errores({ monto: "99999999999999999999" })).toEqual({
      monto: `El monto máximo es ${formatearPesos(1_000_000_000)}.`,
    });
    expect(errores({ monto: "000" })).toEqual({ monto: "El monto debe ser mayor que cero." });
    const uno = validarMovimiento({ ...BUENO, monto: "$1" }, HOY);
    expect(uno.ok && uno.valor.valor).toBe(1);
    const max = validarMovimiento({ ...BUENO, monto: "$ 1000000000" }, HOY);
    expect(max.ok && max.valor.valor).toBe(1_000_000_000);
  });

  it("R-14: la nota junta tabulaciones y saltos de línea y cuenta su largo ya limpia", () => {
    const r = validarMovimiento({ ...BUENO, nota: "\tPréstamo\n\nde  Ana \r\n" }, HOY);
    expect(r.ok && r.valor.nota).toBe("Préstamo de Ana");
    // 120 letras con espacios dobles por dentro: limpia queda en 120.
    const justa = `${"a".repeat(60)}     ${"b".repeat(59)}`;
    expect(validarMovimiento({ ...BUENO, nota: justa }, HOY).ok).toBe(true);
    expect(errores({ nota: `${"a".repeat(60)}  ${"b".repeat(60)}` })).toEqual({
      nota: "La nota tiene máximo 120 letras.",
    });
    const vacia = validarMovimiento({ ...BUENO, nota: "\n\t " }, HOY);
    expect(vacia.ok && vacia.valor.nota).toBeNull();
  });

  it("R-14: un error en un campo no marca los demás", () => {
    expect(Object.keys(errores({ monto: "0" }))).toEqual(["monto"]);
    expect(Object.keys(errores({ fecha: "2026-12-08" }))).toEqual(["fecha"]);
    expect(Object.keys(errores({ nota: "x".repeat(121) }))).toEqual(["nota"]);
  });
});

describe("R-14: leerFormularioMovimiento, bordes (probador T-12)", () => {
  it("R-14: un formulario vacío da los cuatro campos vacíos y no recorta lo escrito", () => {
    expect(leerFormularioMovimiento(new FormData())).toEqual({
      tipo: "",
      monto: "",
      fecha: "",
      nota: "",
    });
    const f = new FormData();
    f.set("tipo", "ingreso");
    f.set("monto", " 1.000 ");
    f.set("fecha", "2026-12-01");
    f.set("nota", "  hola ");
    f.set("otro", "ignorado");
    expect(leerFormularioMovimiento(f)).toEqual({
      tipo: "ingreso",
      monto: " 1.000 ",
      fecha: "2026-12-01",
      nota: "  hola ",
    });
  });
});

describe("R-14: la caja empieza con el primer ingreso (decisión 2026-12-07)", () => {
  // Los préstamos de supabase/seed.sql son todos de antes del primer ingreso.
  const SEED_PREVIO = SEED.map((c) => ({ ...c, enCaja: false, abonadoEnCaja: 0 }));

  it("R-14: lo prestado antes es capital previo y no sale de la caja", () => {
    const r = resumenCaja(SEED_PREVIO, [{ tipo: "ingreso", valor: 1_000_000 }]);
    expect(r).toMatchObject({
      ingresos: 1_000_000,
      disponible: 1_000_000,
      entregado: 4_230_000,
      capitalPrevio: 4_230_000,
      capitalEnCalle: 2_745_848,
      porCobrar: 3_862_100,
      totalSinGanancia: 3_745_848,
      totalConGanancia: 4_862_100,
      // La ganancia es solo la de los préstamos: el ingreso no la cambia.
      gananciaEsperada: 1_690_000,
      gananciaCobrada: 573_748,
    });
    expect(formatearRentabilidad(r.rentabilidadEsperada)).toBe("40 %");
    expect(formatearRentabilidad(r.rentabilidadCobrada)).toBe("13,6 %");
  });

  it("R-14: sin ingresos la caja no ha abierto: disponible 0 y todo es capital previo", () => {
    const r = resumenCaja(SEED_PREVIO, []);
    expect(r.disponible).toBe(0);
    expect(r.totalSinGanancia).toBe(r.capitalEnCalle);
    expect(r.totalConGanancia).toBe(r.porCobrar);
  });

  it("R-14: desde que abre, prestar resta y los abonos suman", () => {
    const r = resumenCaja(
      [
        previo("viejo", 1, 1_300_000, 400_000, 1_000_000, 100_000),
        ciclo("nuevo", 1, 650_000, 50_000, 500_000),
      ],
      [{ tipo: "ingreso", valor: 1_000_000 }],
    );
    // 1.000.000 − 500.000 prestados + 100.000 (abono del viejo después de abrir) + 50.000.
    expect(r.disponible).toBe(650_000);
    expect(r.capitalPrevio).toBe(1_000_000);
    expect(r.prestadoEnCaja).toBe(500_000);
    expect(r.cobradoEnCaja).toBe(150_000);
    expect(r.entregado).toBe(1_500_000);
    // Los abonos de antes de abrir (300.000) cuentan como cobrados, no como caja.
    expect(r.cobrado).toBe(450_000);
  });

  it("R-14: una renovación después de abrir saca de la caja solo lo entregado", () => {
    const r = resumenCaja(
      [previo("d", 1, 330_000, 160_000, 300_000), ciclo("d", 2, 330_000, 0, 130_000)],
      [{ tipo: "ingreso", valor: 500_000 }],
    );
    expect(r.disponible).toBe(370_000);
    expect(r.capitalPrevio).toBe(300_000);
  });

  it("R-14: lo abonado desde que abrió no puede pasar de lo abonado", () => {
    expect(() =>
      resumenCaja([ciclo("p", 1, 330_000, 100_000, 300_000, "activo", false, 100_001)], []),
    ).toThrow(ErrorCaja);
  });
});

// R-15 (T-13): préstamos de un trabajador. 100.000 a 1 mes, cliente al 20 % (total 120.000) y el
// dueño al 10 %: 10.000 de interés son del trabajador.
const deTrabajador = (
  prestamoId: string,
  abonado: number,
  trabajadorId = "t1",
  estado: CicloCaja["estado"] = "activo",
): CicloCaja => ({
  ...ciclo(prestamoId, 1, 120_000, abonado, 100_000, estado),
  trabajadorId,
  interesTrabajador: 10_000,
});

describe("R-15: resumenCaja con préstamos de trabajadores", () => {
  it("R-15: sin abonos, por cobrar y ganancia son solo tu parte (110.000 y 10.000)", () => {
    const r = resumenCaja([deTrabajador("p", 0)], [{ tipo: "ingreso", valor: 500_000 }]);
    expect(r).toMatchObject({
      disponible: 400_000,
      porCobrar: 110_000,
      capitalEnCalle: 100_000,
      interesPorCobrar: 10_000,
      totalConGanancia: 510_000,
      gananciaEsperada: 10_000,
      gananciaCobrada: 0,
      rentabilidadEsperada: 0.1,
      gananciaTrabajadores: 10_000,
      gananciaTrabajadoresCobrada: 0,
    });
  });

  it("R-15: un abono de 60.000 → a tu caja entran 55.000; 5.000 son del trabajador", () => {
    const r = resumenCaja([deTrabajador("p", 60_000)], [{ tipo: "ingreso", valor: 500_000 }]);
    expect(r).toMatchObject({
      cobrado: 55_000,
      disponible: 455_000,
      porCobrar: 55_000,
      capitalEnCalle: 50_000,
      gananciaCobrada: 5_000,
      gananciaEsperada: 10_000,
      gananciaTrabajadores: 10_000,
      gananciaTrabajadoresCobrada: 5_000,
    });
  });

  it("R-15: pagado completo → recuperas 110.000 y el trabajador se queda con 10.000", () => {
    const r = resumenCaja([deTrabajador("p", 120_000)], [{ tipo: "ingreso", valor: 500_000 }]);
    expect(r).toMatchObject({
      cobrado: 110_000,
      disponible: 510_000,
      porCobrar: 0,
      capitalEnCalle: 0,
      gananciaCobrada: 10_000,
      gananciaTrabajadoresCobrada: 10_000,
    });
  });

  it("R-15: préstamos tuyos y de un trabajador juntos suman bien", () => {
    const r = resumenCaja(
      [deTrabajador("p", 0), ciclo("q", 1, 110_000, 0, 100_000)],
      [{ tipo: "ingreso", valor: 1_000_000 }],
    );
    expect(r.porCobrar).toBe(220_000);
    expect(r.gananciaEsperada).toBe(20_000);
    expect(r.gananciaTrabajadores).toBe(10_000);
    expect(r.prestamosActivos).toBe(2);
  });

  it("R-15: un préstamo anulado de un trabajador no cuenta para nadie", () => {
    const r = resumenCaja([deTrabajador("p", 60_000, "t1", "anulado")], []);
    expect(r.gananciaTrabajadores).toBe(0);
    expect(r.gananciaTrabajadoresCobrada).toBe(0);
    expect(r.cobrado).toBe(0);
  });

  it("R-15: rechaza un interés del trabajador que no cabe en el ciclo", () => {
    const malo = { ...deTrabajador("p", 0), interesTrabajador: 120_000 };
    expect(() => resumenCaja([malo], [])).toThrow(/no cabe en su total/);
    const negativo = { ...deTrabajador("p", 0), interesTrabajador: -1 };
    expect(() => resumenCaja([negativo], [])).toThrow(/no son pesos enteros/);
  });
});

describe("R-15: resumenTrabajadores", () => {
  it("R-15: separa por trabajador y deja fuera los préstamos del dueño", () => {
    const r = resumenTrabajadores([
      deTrabajador("p", 60_000, "t1"),
      deTrabajador("q", 0, "t1"),
      deTrabajador("s", 120_000, "t2", "pagado"),
      ciclo("mio", 1, 110_000, 0, 100_000),
    ]);
    expect([...r.keys()].sort()).toEqual(["t1", "t2"]);
    expect(r.get("t1")).toEqual({
      prestamosActivos: 2,
      porCobrarClientes: 180_000,
      capitalEnCalle: 150_000,
      gananciaDueno: 20_000,
      gananciaDuenoCobrada: 5_000,
      gananciaTrabajador: 20_000,
      gananciaTrabajadorCobrada: 5_000,
      // T-23: ya ganó lo cobrado (5.000) y le faltan 15.000 de sus dos préstamos activos.
      gananciaTrabajadorPorCobrar: 15_000,
      gananciaTrabajadorAntesDeCaja: 0,
    });
    expect(r.get("t2")).toEqual({
      prestamosActivos: 0,
      porCobrarClientes: 0,
      capitalEnCalle: 0,
      gananciaDueno: 10_000,
      gananciaDuenoCobrada: 10_000,
      gananciaTrabajador: 10_000,
      gananciaTrabajadorCobrada: 10_000,
      // Su préstamo se pagó: ya ganó sus 10.000 y no le falta nada.
      gananciaTrabajadorPorCobrar: 0,
      gananciaTrabajadorAntesDeCaja: 0,
    });
  });

  it("T-23 · R-15: renovado y abierto: ya ganó su parte de todo lo cobrado y le falta lo del ciclo vigente", () => {
    const r = resumenTrabajadores([
      { ...ciclo("p", 1, 120_000, 60_000, 100_000), trabajadorId: "t1", interesTrabajador: 10_000 },
      { ...ciclo("p", 2, 240_000, 40_000, 100_000), trabajadorId: "t1", interesTrabajador: 20_000 },
      // Pagado con faltante: ya ganó su parte de lo que sí se pagó (60.000 de 120.000 → 5.000).
      {
        ...ciclo("q", 1, 120_000, 60_000, 100_000, "pagado"),
        trabajadorId: "t1",
        interesTrabajador: 10_000,
      },
    ]).get("t1") as ResumenTrabajador;
    // T-23: ya ganó lo cobrado en los tres ciclos, abiertos o no: 5.000 (p ciclo 1) + 3.334 (p
    // ciclo 2: 40.000 − la parte del dueño, 36.666) + 5.000 (q); le falta el resto del interés del
    // ciclo vigente de p.
    expect(r.gananciaTrabajadorCobrada).toBe(5_000 + 3_334 + 5_000);
    expect(r.gananciaTrabajadorPorCobrar).toBe(20_000 - 3_334);
    expect(r.gananciaTrabajadorCobrada + r.gananciaTrabajadorPorCobrar).toBe(r.gananciaTrabajador);
  });

  it("R-15: lo que le deben sus clientes sale del ciclo vigente de cada préstamo", () => {
    const r = resumenTrabajadores([
      {
        ...ciclo("p", 1, 120_000, 120_000, 100_000),
        trabajadorId: "t1",
        interesTrabajador: 10_000,
      },
      { ...ciclo("p", 2, 240_000, 40_000, 100_000), trabajadorId: "t1", interesTrabajador: 20_000 },
    ]);
    expect(r.get("t1")?.porCobrarClientes).toBe(200_000);
    expect(r.get("t1")?.gananciaTrabajador).toBe(30_000);
  });

  it("T-24 · R-15: al renovar, su interés sin pagar pasa al ciclo nuevo y el dueño no se lo gana", () => {
    // Ejemplo del responsable: 300.000 al 20 % (dueño 10 %), total 360.000, 30.000 del trabajador;
    // pagó 180.000 (15.000 suyos) y renueva con 120.000: 300.000 → 360.000, con 30.000 del
    // trabajador + 15.000 arrastrados = 45.000 (así lo da la vista ciclos_caja).
    const ciclos: CicloCaja[] = [
      {
        ...ciclo("p", 1, 360_000, 180_000, 300_000),
        trabajadorId: "t1",
        interesTrabajador: 30_000,
      },
      { ...ciclo("p", 2, 360_000, 0, 120_000), trabajadorId: "t1", interesTrabajador: 45_000 },
    ];
    const r = resumenTrabajadores(ciclos).get("t1") as ResumenTrabajador;
    expect(r.gananciaTrabajadorCobrada).toBe(15_000); // ya ganó
    expect(r.gananciaTrabajadorPorCobrar).toBe(45_000); // le falta
    expect(r.gananciaTrabajador).toBe(60_000); // sus 30.000 de cada ciclo
    // El dueño gana sus 30.000 de cada ciclo (60.000), no 75.000: los 15.000 no son suyos.
    expect(r.gananciaDueno).toBe(60_000);
    expect(r.gananciaDuenoCobrada).toBe(15_000);
    expect(deudasConTrabajadores(ciclos, []).get("t1")).toBe(15_000);
  });

  // Probador T-24: abonos después de renovar con arrastre.
  it("T-24 · R-15, R-18: abonar al ciclo renovado le da su parte de 45.000/360.000", () => {
    // Abona 180.000 al ciclo 2: del dueño floor(180.000 × 315.000 / 360.000) = 157.500; del
    // trabajador 22.500. Se le deben 15.000 del ciclo 1 + 22.500 = 37.500; le faltan 22.500.
    const ciclos: CicloCaja[] = [
      {
        ...ciclo("p", 1, 360_000, 180_000, 300_000),
        trabajadorId: "t1",
        interesTrabajador: 30_000,
      },
      {
        ...ciclo("p", 2, 360_000, 180_000, 120_000),
        trabajadorId: "t1",
        interesTrabajador: 45_000,
      },
    ];
    const r = resumenTrabajadores(ciclos).get("t1") as ResumenTrabajador;
    expect(r.gananciaTrabajadorCobrada).toBe(37_500);
    expect(r.gananciaTrabajadorPorCobrar).toBe(22_500);
    expect(deudasConTrabajadores(ciclos, []).get("t1")).toBe(37_500);
    expect(deudasConTrabajadores(ciclos, [{ trabajadorId: "t1", valor: 15_000 }]).get("t1")).toBe(
      22_500,
    );
    const caja = resumenCaja(ciclos, [{ tipo: "ingreso", valor: 500_000 }]);
    expect(caja.deudaTrabajadores).toBe(37_500);
    expect(caja.disponible).toBe(caja.efectivo - 37_500);
  });

  it("T-24 · R-15: pagado el ciclo renovado, cobró justo su interés de los dos ciclos (60.000)", () => {
    // 15.000 del ciclo 1 + los 45.000 del ciclo 2 (30.000 suyos + 15.000 arrastrados): 60.000, ni
    // un peso más ni menos que los 30.000 de cada ciclo.
    const ciclos: CicloCaja[] = [
      {
        ...ciclo("p", 1, 360_000, 180_000, 300_000, "pagado"),
        trabajadorId: "t1",
        interesTrabajador: 30_000,
      },
      {
        ...ciclo("p", 2, 360_000, 360_000, 120_000, "pagado"),
        trabajadorId: "t1",
        interesTrabajador: 45_000,
      },
    ];
    const r = resumenTrabajadores(ciclos).get("t1") as ResumenTrabajador;
    expect(r.gananciaTrabajadorCobrada).toBe(60_000);
    expect(r.gananciaTrabajadorPorCobrar).toBe(0);
    expect(deudasConTrabajadores(ciclos, []).get("t1")).toBe(60_000);
  });

  it("R-15: sin préstamos de trabajadores, el mapa queda vacío", () => {
    expect(resumenTrabajadores([ciclo("mio", 1, 110_000, 0, 100_000)]).size).toBe(0);
  });
});

describe("R-15: resumenCaja con préstamos de trabajadores, bordes (probador T-13)", () => {
  it("R-15: pagado con faltante → el trabajador solo cuenta lo que cobró, no su interés entero", () => {
    // Abonaron 60.000 de 120.000 y se cerró: 55.000 son tuyos, 5.000 del trabajador.
    const r = resumenCaja([deTrabajador("p", 60_000, "t1", "pagado")], []);
    expect(r).toMatchObject({
      cobrado: 55_000,
      porCobrar: 0,
      capitalEnCalle: 0,
      prestamosActivos: 0,
      gananciaEsperada: -45_000,
      gananciaCobrada: -45_000,
      gananciaTrabajadores: 5_000,
      gananciaTrabajadoresCobrada: 5_000,
    });
  });

  it("R-15: préstamo de un trabajador de antes de abrir la caja: entra solo tu parte de lo abonado desde entonces", () => {
    // 60.000 abonados en total, 24.000 desde que abrió la caja: 24.000 × 110/120 = 22.000 tuyos.
    const c: CicloCaja = {
      ...ciclo("p", 1, 120_000, 60_000, 100_000, "activo", false, 24_000),
      trabajadorId: "t1",
      interesTrabajador: 10_000,
    };
    const r = resumenCaja([c], [{ tipo: "ingreso", valor: 500_000 }]);
    expect(r).toMatchObject({
      capitalPrevio: 100_000,
      prestadoEnCaja: 0,
      cobradoEnCaja: 22_000,
      disponible: 522_000,
      cobrado: 55_000,
      porCobrar: 55_000,
    });
  });

  it("R-15: renovado: el ciclo anterior cuenta lo cobrado por el trabajador y el vigente su interés entero", () => {
    // Ciclo 1 pagado completo (10.000 del trabajador); ciclo 2 de 240.000 con 20.000 del trabajador.
    const r = resumenCaja(
      [
        {
          ...ciclo("p", 1, 120_000, 120_000, 100_000),
          trabajadorId: "t1",
          interesTrabajador: 10_000,
        },
        { ...ciclo("p", 2, 240_000, 0, 100_000), trabajadorId: "t1", interesTrabajador: 20_000 },
      ],
      [{ tipo: "ingreso", valor: 1_000_000 }],
    );
    expect(r).toMatchObject({
      cobrado: 110_000,
      porCobrar: 220_000,
      gananciaTrabajadores: 30_000,
      gananciaTrabajadoresCobrada: 10_000,
    });
    // Tu ganancia esperada: 110.000 + 220.000 − 200.000 entregados.
    expect(r.gananciaEsperada).toBe(130_000);
    expect(r.gananciaCobrada + r.interesPorCobrar).toBe(r.gananciaEsperada);
  });
});

// R-18 (T-17, T-23): todo el abono entra a la caja; la parte del trabajador es deuda con él desde ese
// abono, aunque el préstamo siga abierto (T-23 reemplaza la regla de T-21 de "solo préstamos cerrados").
describe("R-18: efectivo, deuda con los trabajadores y pagos", () => {
  const ingreso = [{ tipo: "ingreso" as const, valor: 500_000 }];

  it("T-23 · R-18: préstamo abierto de un trabajador con abonos: su parte se le debe ya", () => {
    // Abono de 60.000: 55.000 tuyos y 5.000 del trabajador, que se le deben desde hoy.
    const r = resumenCaja([deTrabajador("p", 60_000)], ingreso);
    expect(r).toMatchObject({
      efectivo: 460_000,
      deudaTrabajadores: 5_000,
      disponible: 455_000,
      pagadoTrabajadores: 0,
    });
    expect([...deudasConTrabajadores([deTrabajador("p", 60_000)], [])]).toEqual([["t1", 5_000]]);
  });

  it("T-23 · R-18: que el préstamo se cierre no cambia la deuda, el efectivo ni el disponible", () => {
    const abierto = resumenCaja([deTrabajador("p", 110_000)], ingreso);
    const cerrado = resumenCaja([deTrabajador("p", 110_000, "t1", "pagado")], ingreso);
    expect(abierto.deudaTrabajadores).toBeGreaterThan(0);
    expect(cerrado.deudaTrabajadores).toBe(abierto.deudaTrabajadores);
    expect(cerrado.efectivo).toBe(abierto.efectivo);
    expect(cerrado.disponible).toBe(abierto.disponible);
  });

  it("T-23 · R-18: identidad efectivo = disponible + deuda, con préstamos abiertos, cerrados y pagos", () => {
    const ciclos = [
      deTrabajador("a", 60_000),
      deTrabajador("b", 120_000, "t1", "pagado"),
      deTrabajador("c", 30_000, "t2"),
      ciclo("d", 1, 110_000, 55_000, 100_000),
    ];
    for (const pagos of [
      [],
      [{ trabajadorId: "t1", valor: 3_000 }],
      [{ trabajadorId: "t2", valor: 50_000 }],
    ]) {
      const r = resumenCaja(ciclos, ingreso, pagos);
      expect(r.efectivo).toBe(r.disponible + r.deudaTrabajadores);
      const deudas = [...deudasConTrabajadores(ciclos, pagos).values()].reduce((s, v) => s + v, 0);
      expect(deudas).toBe(r.deudaTrabajadores);
    }
  });

  it("T-23 · R-18: anular un abono baja la deuda; si ya se le pagó, queda como adelanto", () => {
    const pago = [{ trabajadorId: "t1", valor: 5_000 }];
    // Con el abono de 60.000 se le deben 5.000 y se le pagan.
    const antes = resumenCaja([deTrabajador("p", 60_000)], ingreso, pago);
    expect(antes.deudaTrabajadores).toBe(0);
    // Se anula el abono: el préstamo queda sin abonos y lo pagado es un adelanto.
    const despues = resumenCaja([deTrabajador("p", 0)], ingreso, pago);
    expect(despues.deudaTrabajadores).toBe(-5_000);
    expect(despues.efectivo).toBe(despues.disponible - 5_000);
    expect([...deudasConTrabajadores([deTrabajador("p", 0)], pago)]).toEqual([["t1", -5_000]]);
    // Sin pagos, anular el abono deja la deuda en cero.
    expect(resumenCaja([deTrabajador("p", 0)], ingreso).deudaTrabajadores).toBe(0);
  });

  it("T-23 · R-18: una renovación no cambia nada: se debe su parte de lo cobrado en los dos ciclos", () => {
    const c1: CicloCaja = { ...deTrabajador("r", 60_000), ciclo: 1 };
    const c2: CicloCaja = {
      ...ciclo("r", 2, 120_000, 60_000, 40_000),
      trabajadorId: "t1",
      interesTrabajador: 10_000,
    };
    const r = resumenCaja([c1, c2], ingreso);
    expect(r.deudaTrabajadores).toBe(5_000 + 5_000);
    expect([...deudasConTrabajadores([c1, c2], [])]).toEqual([["t1", 10_000]]);
  });

  it("R-18: pagarle al trabajador baja el efectivo y la deuda, y no cambia el disponible", () => {
    const r = resumenCaja([deTrabajador("p", 120_000, "t1", "pagado")], ingreso, [
      { trabajadorId: "t1", valor: 10_000 },
    ]);
    expect(r).toMatchObject({
      efectivo: 510_000,
      deudaTrabajadores: 0,
      disponible: 510_000,
      pagadoTrabajadores: 10_000,
    });
  });

  it("R-18: pagado completo, al trabajador se le deben exactamente sus 10.000", () => {
    const r = resumenCaja([deTrabajador("p", 120_000, "t1", "pagado")], ingreso);
    expect(r).toMatchObject({ efectivo: 520_000, deudaTrabajadores: 10_000, disponible: 510_000 });
  });

  it("R-18: lo abonado antes de abrir la caja no es deuda (ya lo tenía el trabajador)", () => {
    // 60.000 en total, 40.000 desde que abrió la caja (20.000 antes). Parte del dueño acumulada:
    // 55.000 al final y 18.333 antes → 36.667 en caja; del trabajador 40.000 − 36.667 = 3.333.
    const c = { ...deTrabajador("p", 60_000), enCaja: false, abonadoEnCaja: 40_000 };
    const r = resumenCaja([c], ingreso);
    // T-23: aunque el préstamo sigue abierto, los 3.333 ya se le deben.
    expect(r.deudaTrabajadores).toBe(3_333);
    expect(r.cobradoEnCaja).toBe(36_667);
    expect(r.efectivo).toBe(540_000);
    expect(r.disponible + r.deudaTrabajadores).toBe(r.efectivo);
    expect(resumenCaja([{ ...c, estado: "pagado" }], ingreso).deudaTrabajadores).toBe(3_333);
  });

  it("R-18: deuda por trabajador, sin los préstamos del dueño ni los anulados", () => {
    const deudas = deudasConTrabajadores(
      [
        deTrabajador("a", 60_000, "t1"),
        deTrabajador("b", 120_000, "t1", "pagado"),
        deTrabajador("c", 60_000, "t2"),
        deTrabajador("x", 120_000, "t2", "anulado"),
        ciclo("d", 1, 110_000, 55_000, 100_000),
      ],
      [
        { trabajadorId: "t1", valor: 7_000 },
        { trabajadorId: "t3", valor: 1_000 },
      ],
    );
    // T-23: cuentan abiertos y cerrados: t1 = 5.000 (a) + 10.000 (b) − 7.000; t2 = 5.000 (c).
    expect([...deudas]).toEqual([
      ["t1", 8_000],
      ["t2", 5_000],
      ["t3", -1_000],
    ]);
  });

  it("R-18: un pago que no es un número entero de pesos mayor que cero se rechaza", () => {
    for (const valor of [0, -1, 0.5, Number.NaN]) {
      expect(() => resumenCaja([], ingreso, [{ trabajadorId: "t1", valor }])).toThrow(
        "Cada pago a un trabajador debe ser un número entero de pesos mayor que cero.",
      );
      expect(() => deudasConTrabajadores([], [{ trabajadorId: "t1", valor }])).toThrow(ErrorCaja);
    }
  });
});

describe("R-18: efectivo y deuda, bordes (probador T-17)", () => {
  const ingreso = [{ tipo: "ingreso" as const, valor: 500_000 }];

  it("R-18: con cualquier corte de la apertura, la parte del trabajador en caja + la del dueño = lo abonado en caja", () => {
    // Totales que no se dividen exacto (7, 13 y 101) y todos los cortes posibles.
    for (const [total, interes] of [
      [7, 3],
      [13, 1],
      [101, 50],
    ]) {
      for (let abonado = 0; abonado <= total + 2; abonado++) {
        for (let enCaja = 0; enCaja <= abonado; enCaja++) {
          for (const estado of ["activo", "pagado"] as const) {
            const c: CicloCaja = {
              ...ciclo("p", 1, total, abonado, 1, estado, false, enCaja),
              trabajadorId: "t1",
              interesTrabajador: interes,
            };
            const r = resumenCaja([c], ingreso);
            // T-23: abierto o cerrado, la parte del trabajador se le debe.
            const suya = r.deudaTrabajadores;
            expect(r.cobradoEnCaja + suya).toBe(enCaja);
            expect(suya).toBeGreaterThanOrEqual(0);
            expect(suya).toBeLessThanOrEqual(interes);
            expect(r.efectivo).toBe(500_000 + enCaja);
            expect(deudasConTrabajadores([c], []).get("t1")).toBe(r.deudaTrabajadores);
          }
        }
      }
    }
  });

  it("R-18: préstamo grande de trabajador: el reparto no pierde pesos (BigInt)", () => {
    const c: CicloCaja = {
      ...ciclo("g", 1, 999_999_999_999, 333_333_333_333, 1, "activo", false, 222_222_222_222),
      trabajadorId: "t1",
      interesTrabajador: 99_999_999_999,
    };
    const r = resumenCaja([c], ingreso);
    expect(r.cobradoEnCaja + r.deudaTrabajadores).toBe(222_222_222_222);
    const cerrado = resumenCaja([{ ...c, estado: "pagado" }], ingreso);
    expect(cerrado.cobradoEnCaja + cerrado.deudaTrabajadores).toBe(222_222_222_222);
  });

  it("R-18: renovación de un trabajador: la deuda suma la parte de cada ciclo y los pagos bajan el efectivo", () => {
    const c1: CicloCaja = { ...deTrabajador("r", 60_000, "t1", "pagado"), ciclo: 1 };
    const c2: CicloCaja = {
      ...ciclo("r", 2, 120_000, 120_000, 40_000, "pagado"),
      trabajadorId: "t1",
      interesTrabajador: 10_000,
    };
    const pagos = [
      { trabajadorId: "t1", valor: 4_000 },
      { trabajadorId: "t1", valor: 1_000 },
    ];
    const r = resumenCaja([c1, c2], ingreso, pagos);
    // Ciclo 1 (60.000 abonados, renovado con 60.000 de saldo + 40.000): 5.000 del trabajador;
    // ciclo 2 pagado: 10.000.
    expect(r.deudaTrabajadores).toBe(15_000 - 5_000);
    expect(r.pagadoTrabajadores).toBe(5_000);
    expect(r.efectivo).toBe(500_000 - 140_000 + 180_000 - 5_000);
    expect(r.disponible).toBe(r.efectivo - r.deudaTrabajadores);
    expect([...deudasConTrabajadores([c1, c2], pagos)]).toEqual([["t1", 10_000]]);
  });

  it("R-18: deuda negativa (se le pagó de más) baja el efectivo y no cambia el disponible", () => {
    const r = resumenCaja([deTrabajador("p", 60_000)], ingreso, [
      { trabajadorId: "t1", valor: 8_000 },
    ]);
    // T-23: se le deben 5.000 (préstamo abierto) y se le pagaron 8.000: 3.000 de adelanto.
    expect(r.deudaTrabajadores).toBe(-3_000);
    expect(r.efectivo).toBe(452_000);
    expect(r.disponible).toBe(455_000);
  });

  it("R-18: los pagos no cambian el disponible ni nada del resumen salvo efectivo, deuda y pagado", () => {
    const ciclos = [deTrabajador("p", 60_000), ciclo("d", 1, 110_000, 55_000, 100_000)];
    const sin = resumenCaja(ciclos, ingreso);
    const con = resumenCaja(ciclos, ingreso, [{ trabajadorId: "t9", valor: 1_234 }]);
    expect({ ...con, efectivo: 0, deudaTrabajadores: 0, pagadoTrabajadores: 0 }).toEqual({
      ...sin,
      efectivo: 0,
      deudaTrabajadores: 0,
      pagadoTrabajadores: 0,
    });
    expect(con.efectivo).toBe(sin.efectivo - 1_234);
  });

  it("R-18: préstamo de un trabajador sin interés propio (tasa del dueño = la del cliente): no se le debe nada", () => {
    // Se abonaron 60.000, 40.000 desde que abrió la caja: todo es del dueño.
    const c: CicloCaja = {
      ...ciclo("p", 1, 110_000, 60_000, 100_000, "activo", false, 40_000),
      trabajadorId: "t1",
      interesTrabajador: 0,
    };
    expect([...deudasConTrabajadores([c], [])]).toEqual([["t1", 0]]);
    expect(resumenCaja([c], ingreso)).toMatchObject({
      deudaTrabajadores: 0,
      cobradoEnCaja: 40_000,
    });
  });

  it("R-18: deudasConTrabajadores revisa los ciclos como la caja", () => {
    expect(() =>
      deudasConTrabajadores([{ ...deTrabajador("p", 60_000), entregado: null }], []),
    ).toThrow(ErrorCaja);
    expect(() =>
      deudasConTrabajadores([{ ...deTrabajador("p", 60_000), abonadoEnCaja: 70_000 }], []),
    ).toThrow(ErrorCaja);
    // Un anulado con datos malos no se revisa: no cuenta.
    expect(
      deudasConTrabajadores(
        [{ ...deTrabajador("p", 60_000, "t1", "anulado"), entregado: null }],
        [],
      ).size,
    ).toBe(0);
  });
});

// Probador T-23: la regla nueva con renovaciones de antes de abrir la caja, varios trabajadores y
// un abono anulado después de pagarle. Todos los préstamos: 100.000 al 20 %/10 % → 120.000.
describe("R-15 · R-18: lo cobrado hasta la fecha, casos combinados (probador T-23)", () => {
  const ingreso = [{ tipo: "ingreso" as const, valor: 500_000 }];
  const deT = (c: CicloCaja, trabajadorId: string): CicloCaja => ({
    ...c,
    trabajadorId,
    interesTrabajador: 10_000,
  });
  // R (t1): ciclo 1 de antes de abrir la caja, 20.000 abonados antes y 40.000 después (3.333 suyos);
  // renovado con 40.000 nuevos (saldo 60.000 + 40.000 → 120.000) y 30.000 abonados (2.500 suyos).
  // S (t2): abierto, 60.000 abonados en caja (5.000 suyos). U (t3): su único abono se anuló después
  // de pagarle 2.000. Pagos: 4.000 a t1 y 2.000 a t3.
  const CICLOS: CicloCaja[] = [
    deT(previo("R", 1, 120_000, 60_000, 100_000, 40_000), "t1"),
    deT(ciclo("R", 2, 120_000, 30_000, 40_000), "t1"),
    deT(ciclo("S", 1, 120_000, 60_000, 100_000), "t2"),
    deT(ciclo("U", 1, 120_000, 0, 100_000), "t3"),
  ];
  const PAGOS = [
    { trabajadorId: "t1", valor: 4_000 },
    { trabajadorId: "t3", valor: 2_000 },
  ];

  it("T-23 · R-18: renovado de antes de abrir: se debe su parte de lo abonado en caja en los dos ciclos, aunque siga abierto", () => {
    const r = resumenCaja(CICLOS.slice(0, 2), ingreso);
    // 3.333 (ciclo 1, solo lo de después de abrir) + 2.500 (ciclo 2: 30.000 − 27.500 del dueño).
    expect(r.deudaTrabajadores).toBe(3_333 + 2_500);
    expect([...deudasConTrabajadores(CICLOS.slice(0, 2), [])]).toEqual([["t1", 5_833]]);
    // Lo de antes de abrir (20.000) no entró a la caja ni se debe: la caja ve 70.000 cobrados.
    expect(r.cobradoEnCaja + r.deudaTrabajadores).toBe(40_000 + 30_000);
    // Que el ciclo vigente quede pagado no cambia nada.
    const pagado = resumenCaja([CICLOS[0], { ...CICLOS[1], estado: "pagado" }], ingreso);
    expect(pagado.deudaTrabajadores).toBe(r.deudaTrabajadores);
    expect(pagado.disponible).toBe(r.disponible);
  });

  it("T-23 · R-18: varios trabajadores con renovación, préstamo abierto y abono anulado ya pagado: deuda de cada uno y totales", () => {
    expect([...deudasConTrabajadores(CICLOS, PAGOS)]).toEqual([
      ["t1", 5_833 - 4_000],
      ["t2", 5_000],
      ["t3", -2_000], // adelanto: se le pagó y el abono se anuló
    ]);
    const r = resumenCaja(CICLOS, ingreso, PAGOS);
    expect(r).toMatchObject({
      // 500.000 − 240.000 prestados en caja + 130.000 cobrados en caja − 6.000 pagados.
      efectivo: 384_000,
      deudaTrabajadores: 1_833 + 5_000 - 2_000,
      // 500.000 − 240.000 + 64.167 (R: 36.667 + 27.500) + 55.000 (S).
      disponible: 379_167,
      pagadoTrabajadores: 6_000,
    });
    expect(r.efectivo).toBe(r.disponible + r.deudaTrabajadores);
  });

  it("T-23 · R-18: el disponible del dueño es el mismo de la regla de T-21 y no depende de pagos, cierres ni renovaciones", () => {
    // 379.167 es lo que daba resumenCaja con la regla de T-21 (src/lib/caja.ts de 2269d26) con estos datos: el
    // cambio solo mueve lo "guardado" a la deuda.
    const base = resumenCaja(CICLOS, ingreso, PAGOS).disponible;
    expect(base).toBe(379_167);
    expect(resumenCaja(CICLOS, ingreso).disponible).toBe(base);
    const cerrados = CICLOS.map((c) => ({ ...c, estado: "pagado" as const }));
    expect(resumenCaja(cerrados, ingreso, PAGOS).disponible).toBe(base);
    // Disponible = ingresos − retiros − prestado en caja + la parte del dueño de lo cobrado en caja.
    const r = resumenCaja(CICLOS, ingreso, PAGOS);
    expect(r.disponible).toBe(r.ingresos - r.retiros - r.prestadoEnCaja + r.cobradoEnCaja);
  });

  it("T-23 · R-15: resumenTrabajadores del renovado: ya ganó lo cobrado en los dos ciclos (también lo de antes de abrir)", () => {
    const t1 = resumenTrabajadores(CICLOS).get("t1") as ResumenTrabajador;
    // Ciclo 1: 5.000 de los 60.000; ciclo 2: 2.500 de los 30.000.
    expect(t1.gananciaTrabajadorCobrada).toBe(7_500);
    // Esperada: lo cobrado del ciclo cerrado (5.000) + el interés entero del vigente (10.000).
    expect(t1.gananciaTrabajador).toBe(15_000);
    expect(t1.gananciaTrabajadorPorCobrar).toBe(7_500);
    const t3 = resumenTrabajadores(CICLOS).get("t3") as ResumenTrabajador;
    expect(t3.gananciaTrabajadorCobrada).toBe(0);
    expect(t3.gananciaTrabajadorPorCobrar).toBe(10_000);
  });

  it("T-23 · R-15: lo que ganó antes de abrir la caja está en lo que ya ganó y no en la deuda", () => {
    const resumen = resumenTrabajadores(CICLOS);
    const deudas = deudasConTrabajadores(CICLOS, PAGOS);
    // t1: de los 20.000 abonados antes de abrir, su parte es 5.000 − 3.333 = 1.667.
    expect(resumen.get("t1")?.gananciaTrabajadorAntesDeCaja).toBe(1_667);
    expect(resumen.get("t2")?.gananciaTrabajadorAntesDeCaja).toBe(0);
    expect(resumen.get("t3")?.gananciaTrabajadorAntesDeCaja).toBe(0);
    // Ya ganó = lo de antes de abrir + lo pagado + lo que se le debe, también con adelanto (t3).
    for (const [id, r] of resumen) {
      const pagado = PAGOS.filter((p) => p.trabajadorId === id).reduce((s, p) => s + p.valor, 0);
      expect(r.gananciaTrabajadorCobrada).toBe(
        r.gananciaTrabajadorAntesDeCaja + pagado + (deudas.get(id) ?? 0),
      );
    }
  });
});

describe("T-27: aviso de caja al cargar préstamos del cuaderno", () => {
  const CAJA = { disponible: 500_000, inicio: "2026-12-01" };

  it("R-14: el día de inicio es el del primer ingreso; un retiro solo no abre la caja", () => {
    expect(
      inicioDeCaja([
        { tipo: "retiro", fecha: "2026-11-01" },
        { tipo: "ingreso", fecha: "2026-12-05" },
        { tipo: "ingreso", fecha: "2026-12-01" },
      ]),
    ).toBe("2026-12-01");
    expect(inicioDeCaja([{ tipo: "retiro", fecha: "2026-11-01" }])).toBeNull();
    expect(inicioDeCaja([])).toBeNull();
  });

  it("R-14: con la caja abierta avisa si el préstamo pasa de lo disponible", () => {
    expect(avisarFaltaDeCaja(CAJA, 600_000, "2026-12-10")).toBe(true);
    expect(avisarFaltaDeCaja(CAJA, 500_000, "2026-12-10")).toBe(false);
    expect(avisarFaltaDeCaja({ ...CAJA, disponible: -10_000 }, 1, "2026-12-10")).toBe(true);
  });

  it("R-14: el desembolso del mismo día de inicio sí cuenta como de la caja", () => {
    expect(avisarFaltaDeCaja(CAJA, 600_000, "2026-12-01")).toBe(true);
  });

  it("R-14: un préstamo entregado antes de abrir la caja (capital previo) no avisa", () => {
    expect(avisarFaltaDeCaja(CAJA, 9_000_000, "2026-11-30")).toBe(false);
    expect(avisarFaltaDeCaja(CAJA, 9_000_000, "2025-12-21")).toBe(false);
  });

  it("R-14: sin ingresos en la caja no avisa", () => {
    expect(avisarFaltaDeCaja({ disponible: 0, inicio: null }, 9_000_000, "2026-12-21")).toBe(false);
  });
});
