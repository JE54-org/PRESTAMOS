import { describe, expect, it } from "vitest";
import { deudasConTrabajadores, ErrorCaja, resumenCaja, type CicloCaja } from "./caja";
import {
  calculadoraDeCierres,
  cierreDe,
  leerTipoPeriodo,
  nombrePeriodo,
  periodoDe,
  periodoVecino,
  type AbonoCierre,
  type CicloCierre,
  type DatosCierre,
  type Periodo,
} from "./cierres";
import { sumarDiasIso } from "./fechas";

describe("R-18: periodos", () => {
  it("R-18: la semana va de lunes a domingo", () => {
    // 2026-12-10 es jueves.
    expect(periodoDe("semana", "2026-12-10")).toEqual({
      tipo: "semana",
      desde: "2026-12-07",
      hasta: "2026-12-13",
    });
    expect(periodoDe("semana", "2026-12-07")).toEqual({
      tipo: "semana",
      desde: "2026-12-07",
      hasta: "2026-12-13",
    });
    expect(periodoDe("semana", "2026-12-13")).toEqual({
      tipo: "semana",
      desde: "2026-12-07",
      hasta: "2026-12-13",
    });
    expect(periodoDe("semana", "2026-12-14").desde).toBe("2026-12-14");
  });

  it("R-18: una semana puede cruzar el mes y el año", () => {
    expect(periodoDe("semana", "2026-12-31")).toEqual({
      tipo: "semana",
      desde: "2026-12-28",
      hasta: "2027-01-03",
    });
    expect(periodoDe("semana", "2026-12-01")).toEqual({
      tipo: "semana",
      desde: "2026-11-30",
      hasta: "2026-12-06",
    });
  });

  it("R-18: la quincena va del 1 al 15 y del 16 al fin de mes", () => {
    expect(periodoDe("quincena", "2026-12-15")).toEqual({
      tipo: "quincena",
      desde: "2026-12-01",
      hasta: "2026-12-15",
    });
    expect(periodoDe("quincena", "2026-12-16")).toEqual({
      tipo: "quincena",
      desde: "2026-12-16",
      hasta: "2026-12-31",
    });
    expect(periodoDe("quincena", "2026-02-20")).toEqual({
      tipo: "quincena",
      desde: "2026-02-16",
      hasta: "2026-02-28",
    });
    expect(periodoDe("quincena", "2028-02-29")).toEqual({
      tipo: "quincena",
      desde: "2028-02-16",
      hasta: "2028-02-29",
    });
  });

  it("R-18: el mes es el del calendario", () => {
    expect(periodoDe("mes", "2026-12-10")).toEqual({
      tipo: "mes",
      desde: "2026-12-01",
      hasta: "2026-12-31",
    });
    expect(periodoDe("mes", "2026-11-30")).toEqual({
      tipo: "mes",
      desde: "2026-11-01",
      hasta: "2026-11-30",
    });
    expect(periodoDe("mes", "2026-02-01").hasta).toBe("2026-02-28");
  });

  it("R-18: periodo anterior y siguiente", () => {
    const semana = periodoDe("semana", "2026-12-07");
    expect(periodoVecino(semana, -1)).toEqual({
      tipo: "semana",
      desde: "2026-11-30",
      hasta: "2026-12-06",
    });
    expect(periodoVecino(semana, 1)).toEqual({
      tipo: "semana",
      desde: "2026-12-14",
      hasta: "2026-12-20",
    });
    const quincena = periodoDe("quincena", "2026-12-20");
    expect(periodoVecino(quincena, 1)).toEqual({
      tipo: "quincena",
      desde: "2027-01-01",
      hasta: "2027-01-15",
    });
    expect(periodoVecino(periodoDe("quincena", "2026-03-01"), -1)).toEqual({
      tipo: "quincena",
      desde: "2026-02-16",
      hasta: "2026-02-28",
    });
    expect(periodoVecino(periodoDe("mes", "2027-01-15"), -1)).toEqual({
      tipo: "mes",
      desde: "2026-12-01",
      hasta: "2026-12-31",
    });
  });

  it("R-18: nombre del periodo", () => {
    expect(nombrePeriodo(periodoDe("semana", "2026-12-10"))).toBe(
      "Del 7 al 13 de diciembre de 2026",
    );
    expect(nombrePeriodo(periodoDe("semana", "2026-12-01"))).toBe(
      "Del 30 de noviembre al 6 de diciembre de 2026",
    );
    expect(nombrePeriodo(periodoDe("semana", "2026-12-31"))).toBe(
      "Del 28 de diciembre de 2026 al 3 de enero de 2027",
    );
    expect(nombrePeriodo(periodoDe("quincena", "2026-12-02"))).toBe(
      "1.ª quincena de diciembre de 2026",
    );
    expect(nombrePeriodo(periodoDe("quincena", "2026-12-20"))).toBe(
      "2.ª quincena de diciembre de 2026",
    );
    expect(nombrePeriodo(periodoDe("mes", "2026-12-20"))).toBe("Diciembre de 2026");
  });

  it("R-18: tipo de periodo leído de la dirección", () => {
    expect(leerTipoPeriodo("mes")).toBe("mes");
    expect(leerTipoPeriodo("quincena")).toBe("quincena");
    expect(leerTipoPeriodo("año")).toBe("semana");
    expect(leerTipoPeriodo(undefined)).toBe("semana");
    expect(leerTipoPeriodo(["mes"])).toBe("semana");
  });

  it("R-18: fechas inválidas se rechazan", () => {
    expect(() => periodoDe("semana", "2026-02-30")).toThrow(ErrorCaja);
    expect(() => periodoDe("año" as never, "2026-12-01")).toThrow(ErrorCaja);
  });
});

// Caso calculado a mano --------------------------------------------------------------------------
// La caja abre el martes 1 de diciembre de 2026 con un ingreso de 1.000.000.
// A: tuyo, 100.000 al 10 % → 110.000; sale el 2/12; abonos de 55.000 el 5/12 y el 9/12.
// B: de Pedro (T1), 100.000 al 20 %/10 % → 120.000 (10.000 de Pedro); sale el 3/12; abonos de
//    60.000 el 8/12 y el 15/12. Se le pagan 5.000 a Pedro el 14/12.
// C: tuyo, de antes de abrir la caja (20/11): 200.000 → 220.000; abonos de 110.000 el 25/11 (antes
//    de abrir: ya está en el ingreso) y el 4/12.
// Retiro de 50.000 el 10/12.
const T1 = "t1";

function ciclo(
  prestamoId: string,
  total: number,
  entregado: number,
  desembolso: string,
  enCaja: boolean,
  extra: Partial<CicloCierre> = {},
): CicloCierre {
  return {
    prestamoId,
    estado: "activo",
    ciclo: 1,
    total,
    abonado: 0,
    entregado,
    enCaja,
    abonadoEnCaja: 0,
    trabajadorId: null,
    interesTrabajador: 0,
    desembolso,
    ...extra,
  };
}

const abono = (prestamoId: string, valor: number, fecha: string, c = 1): AbonoCierre => ({
  prestamoId,
  ciclo: c,
  valor,
  fecha,
});

const DATOS: DatosCierre = {
  inicioCaja: "2026-12-01",
  ciclos: [
    ciclo("A", 110_000, 100_000, "2026-12-02", true),
    // B se paga completo el 15/12; su parte de cada abono se le debe desde el día del abono (T-23).
    ciclo("B", 120_000, 100_000, "2026-12-03", true, {
      trabajadorId: T1,
      interesTrabajador: 10_000,
      estado: "pagado",
    }),
    ciclo("C", 220_000, 200_000, "2026-11-20", false),
  ],
  abonos: [
    abono("A", 55_000, "2026-12-05"),
    abono("A", 55_000, "2026-12-09"),
    abono("B", 60_000, "2026-12-08"),
    abono("B", 60_000, "2026-12-15"),
    abono("C", 110_000, "2026-11-25"),
    abono("C", 110_000, "2026-12-04"),
  ],
  movimientos: [
    { tipo: "ingreso", valor: 1_000_000, fecha: "2026-12-01" },
    { tipo: "retiro", valor: 50_000, fecha: "2026-12-10" },
  ],
  pagos: [{ trabajadorId: T1, valor: 5_000, fecha: "2026-12-14" }],
};

describe("R-18: cierre de un periodo con totales conocidos", () => {
  const cierre = calculadoraDeCierres(DATOS);

  it("R-18: semana de la apertura (30/11 al 6/12): préstamos que salen y abonos que entran", () => {
    const c = cierre(periodoDe("semana", "2026-12-01"));
    expect(c).toMatchObject({
      cajaAlInicio: 0,
      ingresos: 1_000_000,
      retiros: 0,
      prestado: 200_000,
      desembolsos: 2,
      // A 55.000 + C 110.000 (el de C del 25/11 fue antes de abrir).
      cobrado: 165_000,
      // A: 50.000 de capital; C: de 100.000 recuperados a 200.000.
      capital: 150_000,
      gananciaDueno: 15_000,
      parteTrabajador: 0,
      pagadoTrabajadores: 0,
      cajaAlCierre: 965_000,
      deudaAlInicio: 0,
      deudaAlCierre: 0,
    });
    expect(c.dueno).toEqual({
      prestado: 100_000,
      desembolsos: 1,
      cobrado: 165_000,
      capital: 150_000,
      gananciaDueno: 15_000,
      parteTrabajador: 0,
    });
    expect(c.trabajadores).toEqual([
      {
        trabajadorId: T1,
        prestado: 100_000,
        desembolsos: 1,
        cobrado: 0,
        capital: 0,
        gananciaDueno: 0,
        parteTrabajador: 0,
        pagado: 0,
        deudaAlInicio: 0,
        deudaAlCierre: 0,
      },
    ]);
  });

  it("R-18 · T-23: semana del 7 al 13: con el préstamo abierto, su parte del abono ya es deuda", () => {
    const c = cierre(periodoDe("semana", "2026-12-10"));
    expect(c).toMatchObject({
      cajaAlInicio: 965_000,
      ingresos: 0,
      retiros: 50_000,
      prestado: 0,
      cobrado: 115_000,
      capital: 100_000,
      gananciaDueno: 10_000,
      parteTrabajador: 5_000,
      cajaAlCierre: 1_030_000,
      deudaAlInicio: 0,
      deudaAlCierre: 5_000,
    });
    expect(c.trabajadores[0]).toMatchObject({
      cobrado: 60_000,
      capital: 50_000,
      gananciaDueno: 5_000,
      parteTrabajador: 5_000,
      pagado: 0,
      deudaAlCierre: 5_000,
    });
  });

  it("R-18 · T-23: semana del 14 al 20: se le debían 5.000, suma su parte del abono y el pago baja la deuda", () => {
    const c = cierre(periodoDe("semana", "2026-12-14"));
    expect(c).toMatchObject({
      cajaAlInicio: 1_030_000,
      cobrado: 60_000,
      parteTrabajador: 5_000,
      pagadoTrabajadores: 5_000,
      cajaAlCierre: 1_085_000,
      deudaAlInicio: 5_000,
      deudaAlCierre: 5_000,
    });
    expect(c.trabajadores[0]).toMatchObject({
      parteTrabajador: 5_000,
      pagado: 5_000,
      deudaAlInicio: 5_000,
      deudaAlCierre: 5_000,
    });
  });

  it("R-18: el mes suma sus semanas y cuadra con la caja de hoy", () => {
    const mes = cierre(periodoDe("mes", "2026-12-10"));
    expect(mes).toMatchObject({
      cajaAlInicio: 0,
      ingresos: 1_000_000,
      retiros: 50_000,
      prestado: 200_000,
      cobrado: 340_000,
      capital: 300_000,
      gananciaDueno: 30_000,
      parteTrabajador: 10_000,
      pagadoTrabajadores: 5_000,
      cajaAlCierre: 1_085_000,
      deudaAlCierre: 5_000,
    });
    // La caja de siempre, con los mismos datos sumados por ciclo.
    const ciclos: CicloCaja[] = [
      { ...DATOS.ciclos[0], abonado: 110_000, abonadoEnCaja: 110_000 },
      { ...DATOS.ciclos[1], abonado: 120_000, abonadoEnCaja: 120_000 },
      { ...DATOS.ciclos[2], abonado: 220_000, abonadoEnCaja: 110_000 },
    ];
    const r = resumenCaja(ciclos, DATOS.movimientos, DATOS.pagos);
    expect(r.efectivo).toBe(1_085_000);
    expect(r.deudaTrabajadores).toBe(5_000);
    expect(r.disponible).toBe(1_080_000);
  });

  it("R-18: periodos antes de abrir la caja quedan en cero", () => {
    const c = cierre(periodoDe("mes", "2026-11-10"));
    expect(c).toMatchObject({
      cajaAlInicio: 0,
      cajaAlCierre: 0,
      prestado: 0,
      cobrado: 0,
      capital: 0,
    });
  });

  it("R-18: sin ingresos la caja no ha abierto: solo cuentan los movimientos", () => {
    const c = cierreDe(
      {
        ...DATOS,
        inicioCaja: null,
        movimientos: [{ tipo: "retiro", valor: 1_000, fecha: "2026-12-02" }],
        pagos: [],
      },
      periodoDe("mes", "2026-12-01"),
    );
    expect(c).toMatchObject({ prestado: 0, cobrado: 0, retiros: 1_000, cajaAlCierre: -1_000 });
  });

  it("R-18: un préstamo anulado no cuenta, ni sus abonos", () => {
    const c = cierreDe(
      {
        ...DATOS,
        ciclos: [
          ...DATOS.ciclos,
          ciclo("X", 110_000, 100_000, "2026-12-08", true, { estado: "anulado" }),
        ],
        abonos: [...DATOS.abonos, abono("X", 10_000, "2026-12-09")],
      },
      periodoDe("semana", "2026-12-10"),
    );
    expect(c.prestado).toBe(0);
    expect(c.cobrado).toBe(115_000);
  });
});

describe("R-18: renovación y redondeos", () => {
  it("R-18: renovación: el interés rodado no cuenta como capital", () => {
    // Ciclo 1: 100.000 → 110.000; abona 60.000 el 3/12 y renueva el 10/12 con 50.000 de saldo + 50.000
    // entregados = 100.000 de capital nuevo → 110.000; lo paga el 20/12.
    const datos: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [
        ciclo("R", 110_000, 100_000, "2026-12-01", true, { estado: "pagado" }),
        ciclo("R", 110_000, 50_000, "2026-12-10", true, { estado: "pagado", ciclo: 2 }),
      ],
      abonos: [abono("R", 60_000, "2026-12-03"), abono("R", 110_000, "2026-12-20", 2)],
      movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2026-12-01" }],
      pagos: [],
    };
    const cierre = calculadoraDeCierres(datos);
    const primera = cierre({ tipo: "quincena", desde: "2026-12-01", hasta: "2026-12-15" });
    // 60.000 × 100.000 / 110.000 = 54.545 de capital.
    expect(primera).toMatchObject({
      prestado: 150_000,
      desembolsos: 2,
      cobrado: 60_000,
      capital: 54_545,
      gananciaDueno: 5_455,
    });
    const segunda = cierre({ tipo: "quincena", desde: "2026-12-16", hasta: "2026-12-31" });
    // Capital real que quedaba: 45.455 + 50.000 = 95.455; pagado completo se recupera todo.
    expect(segunda).toMatchObject({
      prestado: 0,
      cobrado: 110_000,
      capital: 95_455,
      gananciaDueno: 14_545,
    });
    expect(primera.gananciaDueno + segunda.gananciaDueno).toBe(20_000);
  });

  it("R-18: la parte del trabajador se redondea sobre lo acumulado: los cierres suman el total", () => {
    // 100.000 al 20 %/10 % en 3 abonos de 40.000: la parte del dueño de 40.000 es 36.666,67.
    const datos: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [
        ciclo("B", 120_000, 100_000, "2026-12-01", true, {
          trabajadorId: T1,
          interesTrabajador: 10_000,
          estado: "pagado",
        }),
      ],
      abonos: [
        abono("B", 40_000, "2026-12-02"),
        abono("B", 40_000, "2026-12-09"),
        abono("B", 40_000, "2026-12-16"),
      ],
      movimientos: [{ tipo: "ingreso", valor: 100_000, fecha: "2026-12-01" }],
      pagos: [],
    };
    const cierre = calculadoraDeCierres(datos);
    const semanas = [
      cierre(periodoDe("semana", "2026-12-02")),
      cierre(periodoDe("semana", "2026-12-09")),
      cierre(periodoDe("semana", "2026-12-16")),
    ];
    // Dueño acumulado: 36.666, 73.333, 110.000 → parte del trabajador 3.334, 3.333, 3.333.
    expect(semanas.map((s) => s.parteTrabajador)).toEqual([3_334, 3_333, 3_333]);
    expect(semanas.reduce((s, c) => s + c.parteTrabajador, 0)).toBe(10_000);
    expect(semanas.reduce((s, c) => s + c.capital, 0)).toBe(100_000);
    // T-23: se le debe su parte de cada abono desde ese día, aunque el préstamo siga abierto.
    expect(semanas.map((s) => s.deudaAlCierre)).toEqual([3_334, 6_667, 10_000]);
  });
});

describe("R-18: datos inválidos", () => {
  it("R-18: un abono de un ciclo que no existe es un error", () => {
    expect(() =>
      calculadoraDeCierres({ ...DATOS, abonos: [abono("Z", 1_000, "2026-12-02")] }),
    ).toThrow("Hay un abono de un préstamo o ciclo que no existe; revisa su historial.");
    expect(() =>
      calculadoraDeCierres({ ...DATOS, abonos: [abono("A", 1_000, "2026-12-02", 2)] }),
    ).toThrow(ErrorCaja);
  });

  it("R-18: un ciclo de la caja sin fecha es un error", () => {
    expect(() =>
      calculadoraDeCierres({
        ...DATOS,
        ciclos: [ciclo("A", 110_000, 100_000, null as never, true)],
        abonos: [],
      }),
    ).toThrow("Falta la fecha del ciclo 1 de un préstamo; revisa su historial.");
  });

  it("R-18: montos que no son pesos enteros se rechazan", () => {
    expect(() =>
      calculadoraDeCierres({ ...DATOS, abonos: [abono("A", 0.5, "2026-12-02")] }),
    ).toThrow(ErrorCaja);
    expect(() =>
      calculadoraDeCierres({
        ...DATOS,
        pagos: [{ trabajadorId: T1, valor: 0, fecha: "2026-12-02" }],
      }),
    ).toThrow(ErrorCaja);
    expect(() =>
      calculadoraDeCierres({
        ...DATOS,
        movimientos: [{ tipo: "ingreso", valor: -1, fecha: "2026-12-02" }],
      }),
    ).toThrow(ErrorCaja);
    expect(() =>
      calculadoraDeCierres({
        ...DATOS,
        ciclos: [ciclo("A", 110_000, null as never, "2026-12-02", true)],
      }),
    ).toThrow(ErrorCaja);
  });

  it("R-18: un periodo al revés se rechaza", () => {
    expect(() =>
      cierreDe(DATOS, { tipo: "semana", desde: "2026-12-10", hasta: "2026-12-01" }),
    ).toThrow(ErrorCaja);
  });
});

// Invariantes con carteras pseudoaleatorias ------------------------------------------------------
function generador(semilla: number) {
  let s = semilla >>> 0;
  return (n: number) => {
    s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
    return s % n;
  };
}

function carteraAleatoria(semilla: number): DatosCierre {
  const azar = generador(semilla);
  const dia = (n: number) => sumarDiasIso("2026-10-01", n) as string;
  const inicioDia = 10 + azar(40);
  const inicioCaja = dia(inicioDia);
  const ciclos: CicloCierre[] = [];
  const abonos: AbonoCierre[] = [];
  const trabajadores = ["t1", "t2", null];
  for (let i = 0; i < 6; i++) {
    const id = `P${i}`;
    const trabajadorId = trabajadores[azar(3)];
    const capital = (1 + azar(50)) * 10_000 + azar(1_000);
    const interes = Math.round(capital * (trabajadorId ? 0.2 : 0.1));
    const total = capital + interes;
    const interesTrabajador = trabajadorId ? interes - Math.round(capital * 0.1) : 0;
    const salida = azar(80);
    const abonosCiclo: number[] = [];
    let resto = total;
    let d = salida;
    while (resto > 0 && abonosCiclo.length < 5) {
      d += 1 + azar(10);
      const v = Math.min(resto, 1 + azar(Math.ceil(total / 2)));
      abonos.push(abono(id, v, dia(d)));
      abonosCiclo.push(v);
      resto -= v;
    }
    ciclos.push(
      ciclo(id, total, capital, dia(salida), salida >= inicioDia, {
        estado: resto === 0 ? "pagado" : "activo",
        trabajadorId,
        interesTrabajador,
      }),
    );
  }
  const movimientos = [
    { tipo: "ingreso" as const, valor: 2_000_000, fecha: inicioCaja },
    { tipo: "retiro" as const, valor: 1 + azar(100_000), fecha: dia(inicioDia + azar(60)) },
    { tipo: "ingreso" as const, valor: 1 + azar(100_000), fecha: dia(inicioDia + azar(60)) },
  ];
  const pagos = [
    { trabajadorId: "t1", valor: 1 + azar(5_000), fecha: dia(inicioDia + azar(90)) },
    { trabajadorId: "t2", valor: 1 + azar(5_000), fecha: dia(inicioDia + azar(90)) },
  ];
  return { inicioCaja, ciclos, abonos, movimientos, pagos };
}

describe("R-18: invariantes de los cierres", () => {
  it("R-18: en 200 carteras, las semanas encadenan la caja, cada cierre cuadra y el total coincide con la caja", () => {
    for (let semilla = 1; semilla <= 200; semilla++) {
      const datos = carteraAleatoria(semilla);
      const cierre = calculadoraDeCierres(datos);
      let p: Periodo = periodoDe("semana", "2026-09-28");
      let anterior: ReturnType<typeof cierre> | null = null;
      const suma = { cobrado: 0, capital: 0, gananciaDueno: 0, parteTrabajador: 0, prestado: 0 };
      while (p.desde <= "2027-03-31") {
        const c = cierre(p);
        if (anterior) {
          expect(c.cajaAlInicio).toBe(anterior.cajaAlCierre);
          expect(c.deudaAlInicio).toBe(anterior.deudaAlCierre);
        }
        expect(c.cajaAlCierre).toBe(
          c.cajaAlInicio + c.ingresos - c.retiros - c.prestado + c.cobrado - c.pagadoTrabajadores,
        );
        // T-23: la deuda crece con su parte de cada abono del periodo y baja con los pagos.
        expect(c.deudaAlCierre).toBe(c.deudaAlInicio + c.parteTrabajador - c.pagadoTrabajadores);
        expect(c.cobrado).toBe(c.capital + c.gananciaDueno + c.parteTrabajador);
        expect(c.cobrado).toBe(c.dueno.cobrado + c.trabajadores.reduce((s, t) => s + t.cobrado, 0));
        for (const k of Object.keys(suma) as (keyof typeof suma)[]) suma[k] += c[k];
        anterior = c;
        p = periodoVecino(p, 1);
      }

      // La caja de hoy con los mismos datos sumados por ciclo.
      const ciclos: CicloCaja[] = datos.ciclos.map((c) => {
        const propios = datos.abonos.filter((a) => a.prestamoId === c.prestamoId);
        return {
          ...c,
          abonado: propios.reduce((s, a) => s + a.valor, 0),
          abonadoEnCaja: propios.reduce(
            (s, a) => (a.fecha >= (datos.inicioCaja as string) ? s + a.valor : s),
            0,
          ),
        };
      });
      const r = resumenCaja(ciclos, datos.movimientos, datos.pagos);
      const ultimo = anterior as ReturnType<typeof cierre>;
      expect(ultimo.cajaAlCierre).toBe(r.efectivo);
      expect(ultimo.deudaAlCierre).toBe(r.deudaTrabajadores);
      expect(suma.prestado).toBe(r.prestadoEnCaja);
      expect(suma.cobrado).toBe(r.cobradoEnCaja + r.deudaTrabajadores + r.pagadoTrabajadores);

      // Un mes es la suma de sus días (cualquier corte da lo mismo).
      const mes = cierre(periodoDe("mes", "2026-11-15"));
      let cobradoDias = 0;
      for (let d = mes.periodo.desde; d <= mes.periodo.hasta; d = sumarDiasIso(d, 1) as string) {
        cobradoDias += cierre({ tipo: "mes", desde: d, hasta: d }).cobrado;
      }
      expect(cobradoDias).toBe(mes.cobrado);
    }
  });
});

// Bordes (probador T-17) -------------------------------------------------------------------------
describe("R-18: periodos, bordes de calendario (probador T-17)", () => {
  it("R-18: febrero de un año bisiesto tiene 29 días; 2100 no es bisiesto y 2000 sí", () => {
    expect(periodoDe("mes", "2028-02-10")).toEqual({
      tipo: "mes",
      desde: "2028-02-01",
      hasta: "2028-02-29",
    });
    expect(periodoDe("mes", "2100-02-10").hasta).toBe("2100-02-28");
    expect(periodoDe("mes", "2000-02-10").hasta).toBe("2000-02-29");
    expect(periodoDe("quincena", "2100-02-28").hasta).toBe("2100-02-28");
    expect(() => periodoDe("mes", "2100-02-29")).toThrow(ErrorCaja);
  });

  it("R-18: la semana del 29 de febrero de 2028 (martes) cruza a marzo", () => {
    const p = periodoDe("semana", "2028-02-29");
    expect(p).toEqual({ tipo: "semana", desde: "2028-02-28", hasta: "2028-03-05" });
    expect(nombrePeriodo(p)).toBe("Del 28 de febrero al 5 de marzo de 2028");
    expect(periodoVecino(periodoDe("quincena", "2028-02-29"), 1)).toEqual({
      tipo: "quincena",
      desde: "2028-03-01",
      hasta: "2028-03-15",
    });
    expect(periodoVecino(periodoDe("mes", "2028-03-01"), -1).hasta).toBe("2028-02-29");
  });

  it("R-18: fin de año: el 1 de enero de 2027 (viernes) es de la semana que empezó el 28 de diciembre", () => {
    expect(periodoDe("semana", "2027-01-01")).toEqual({
      tipo: "semana",
      desde: "2026-12-28",
      hasta: "2027-01-03",
    });
    // 31/12/2028 es domingo: cierra su semana; el 1/1/2029 (lunes) abre otra.
    expect(periodoDe("semana", "2028-12-31")).toEqual({
      tipo: "semana",
      desde: "2028-12-25",
      hasta: "2028-12-31",
    });
    expect(periodoDe("semana", "2029-01-01").desde).toBe("2029-01-01");
    expect(nombrePeriodo(periodoDe("semana", "2028-12-31"))).toBe(
      "Del 25 al 31 de diciembre de 2028",
    );
    expect(nombrePeriodo(periodoDe("mes", "2027-01-31"))).toBe("Enero de 2027");
    expect(nombrePeriodo(periodoDe("quincena", "2027-01-16"))).toBe(
      "2.ª quincena de enero de 2027",
    );
  });

  it("R-18: los periodos de cada tipo se encadenan sin huecos ni cruces durante dos años, con bisiesto", () => {
    for (const tipo of ["semana", "quincena", "mes"] as const) {
      let p = periodoDe(tipo, "2027-11-20");
      let cuenta = 0;
      // Con tope de vueltas: si un periodo no avanzara, la prueba falla en vez de colgarse.
      while (p.desde <= "2029-02-01" && cuenta < 100) {
        // Cada día del periodo pertenece a ese mismo periodo.
        for (let d = p.desde; d <= p.hasta; d = sumarDiasIso(d, 1) as string) {
          expect(periodoDe(tipo, d)).toEqual(p);
        }
        if (tipo === "semana") expect(sumarDiasIso(p.desde, 6)).toBe(p.hasta);
        const siguiente = periodoVecino(p, 1);
        expect(siguiente.desde).toBe(sumarDiasIso(p.hasta, 1));
        expect(periodoVecino(siguiente, -1)).toEqual(p);
        p = siguiente;
        cuenta += 1;
      }
      // Del 15/11/2027 al 1/2/2029: 64 semanas, 30 quincenas y 16 meses.
      expect(cuenta).toBe({ semana: 64, quincena: 30, mes: 16 }[tipo]);
    }
  });
});

describe("R-18: cierres, bordes de la caja y de los trabajadores (probador T-17)", () => {
  const T2 = "t2";

  it("R-18: el día de la apertura cuenta: lo prestado y lo abonado ese día entran; lo del día antes no", () => {
    const datos: DatosCierre = {
      inicioCaja: "2026-12-07",
      ciclos: [
        ciclo("A", 110_000, 100_000, "2026-12-07", true),
        ciclo("V", 110_000, 100_000, "2026-11-01", false),
      ],
      abonos: [
        abono("A", 10_000, "2026-12-07"),
        abono("V", 20_000, "2026-12-06"),
        abono("V", 30_000, "2026-12-07"),
      ],
      movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2026-12-07" }],
      pagos: [],
    };
    const cierre = calculadoraDeCierres(datos);
    const dia = cierre({ tipo: "semana", desde: "2026-12-07", hasta: "2026-12-07" });
    expect(dia).toMatchObject({
      cajaAlInicio: 0,
      prestado: 100_000,
      desembolsos: 1,
      cobrado: 40_000,
      cajaAlCierre: 440_000,
    });
    const antes = cierre({ tipo: "semana", desde: "2026-12-06", hasta: "2026-12-06" });
    expect(antes).toMatchObject({ prestado: 0, cobrado: 0, cajaAlCierre: 0, capital: 0 });
  });

  it("R-18 · T-23: préstamo de un trabajador de antes de abrir la caja: solo lo abonado desde la apertura se le debe, aunque siga abierto", () => {
    // 100.000 al 20 %/10 % → 120.000 (10.000 del trabajador). 20.000 antes de abrir y 40.000 después.
    // Parte del dueño acumulada: 18.333 antes y 55.000 al final → 36.667 en caja; del trabajador 3.333.
    const datos: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [
        ciclo("B", 120_000, 100_000, "2026-11-01", false, {
          trabajadorId: T1,
          interesTrabajador: 10_000,
        }),
      ],
      abonos: [abono("B", 20_000, "2026-11-20"), abono("B", 40_000, "2026-12-03")],
      movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2026-12-01" }],
      pagos: [],
    };
    const c = cierreDe(datos, periodoDe("mes", "2026-12-01"));
    expect(c).toMatchObject({
      prestado: 0,
      cobrado: 40_000,
      parteTrabajador: 3_333,
      // T-23: sigue abierto, pero los 3.333 ya se le deben.
      deudaAlCierre: 3_333,
      cajaAlCierre: 540_000,
    });
    expect(c.gananciaDueno + c.capital).toBe(36_667);
    const r = resumenCaja(
      [{ ...datos.ciclos[0], abonado: 60_000, abonadoEnCaja: 40_000 }],
      datos.movimientos,
    );
    expect(r.deudaTrabajadores).toBe(c.deudaAlCierre);
    expect(r.efectivo).toBe(c.cajaAlCierre);
    expect(r.cobradoEnCaja).toBe(36_667);
    // Que el préstamo quede pagado no cambia la deuda.
    const pagado = { ...datos, ciclos: [{ ...datos.ciclos[0], estado: "pagado" as const }] };
    expect(cierreDe(pagado, periodoDe("mes", "2026-12-01")).deudaAlCierre).toBe(3_333);
  });

  it("R-18: varios trabajadores: cada uno con su deuda y sus pagos, en días distintos", () => {
    const datos: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [
        ciclo("B", 120_000, 100_000, "2026-12-01", true, {
          trabajadorId: T1,
          interesTrabajador: 10_000,
          estado: "pagado",
        }),
        ciclo("C", 240_000, 200_000, "2026-12-02", true, {
          trabajadorId: T2,
          interesTrabajador: 20_000,
          estado: "pagado",
        }),
      ],
      abonos: [abono("B", 120_000, "2026-12-04"), abono("C", 240_000, "2026-12-05")],
      movimientos: [{ tipo: "ingreso", valor: 1_000_000, fecha: "2026-12-01" }],
      pagos: [
        // T1: uno el domingo (último día de la semana) y otro el lunes siguiente.
        { trabajadorId: T1, valor: 4_000, fecha: "2026-12-06" },
        { trabajadorId: T1, valor: 6_000, fecha: "2026-12-07" },
        // T2: dos pagos el mismo día.
        { trabajadorId: T2, valor: 5_000, fecha: "2026-12-09" },
        { trabajadorId: T2, valor: 5_000, fecha: "2026-12-09" },
      ],
    };
    const cierre = calculadoraDeCierres(datos);
    const s1 = cierre(periodoDe("semana", "2026-12-01"));
    expect(s1.trabajadores.map((t) => [t.trabajadorId, t.pagado, t.deudaAlCierre])).toEqual([
      [T1, 4_000, 6_000],
      [T2, 0, 20_000],
    ]);
    expect(s1).toMatchObject({
      pagadoTrabajadores: 4_000,
      deudaAlCierre: 26_000,
      parteTrabajador: 30_000,
    });
    const s2 = cierre(periodoDe("semana", "2026-12-07"));
    expect(
      s2.trabajadores.map((t) => [t.trabajadorId, t.pagado, t.deudaAlInicio, t.deudaAlCierre]),
    ).toEqual([
      [T1, 6_000, 6_000, 0],
      [T2, 10_000, 20_000, 10_000],
    ]);
    expect(s2).toMatchObject({
      pagadoTrabajadores: 16_000,
      deudaAlInicio: 26_000,
      deudaAlCierre: 10_000,
      cajaAlCierre: s1.cajaAlCierre - 16_000,
    });
    expect(s2.trabajadores[0]).toMatchObject({ cobrado: 0, parteTrabajador: 0 });
  });

  it("R-18: deuda negativa: un pago con fecha anterior a lo cobrado deja la deuda en negativo en ese cierre, y cuadra después", () => {
    const datos: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [
        ciclo("B", 120_000, 100_000, "2026-12-01", true, {
          trabajadorId: T1,
          interesTrabajador: 10_000,
          estado: "pagado",
        }),
      ],
      abonos: [abono("B", 120_000, "2026-12-15")],
      movimientos: [{ tipo: "ingreso", valor: 200_000, fecha: "2026-12-01" }],
      pagos: [{ trabajadorId: T1, valor: 10_000, fecha: "2026-12-02" }],
    };
    const cierre = calculadoraDeCierres(datos);
    const s1 = cierre(periodoDe("semana", "2026-12-01"));
    expect(s1.deudaAlCierre).toBe(-10_000);
    expect(s1.trabajadores[0].deudaAlCierre).toBe(-10_000);
    expect(s1.cajaAlCierre).toBe(90_000);
    const mes = cierre(periodoDe("mes", "2026-12-01"));
    expect(mes).toMatchObject({ deudaAlCierre: 0, cajaAlCierre: 210_000, parteTrabajador: 10_000 });
  });

  it("R-18: un trabajador sin préstamos pero con un pago aparece con deuda negativa", () => {
    const c = cierreDe(
      {
        ...DATOS,
        pagos: [...DATOS.pagos, { trabajadorId: T2, valor: 1_000, fecha: "2026-12-10" }],
      },
      periodoDe("semana", "2026-12-10"),
    );
    expect(c.trabajadores.map((t) => t.trabajadorId)).toEqual([T1, T2]);
    expect(c.trabajadores[1]).toMatchObject({
      prestado: 0,
      cobrado: 0,
      pagado: 1_000,
      deudaAlInicio: 0,
      deudaAlCierre: -1_000,
    });
    // T-23: a T1 se le deben 5.000 del abono del 8/12, aunque su préstamo sigue abierto.
    expect(c.deudaAlCierre).toBe(5_000 - 1_000);
  });

  it("R-18: el préstamo anulado de un trabajador no lo hace aparecer ni crea deuda", () => {
    const c = cierreDe(
      {
        ...DATOS,
        ciclos: [
          ...DATOS.ciclos,
          ciclo("X", 120_000, 100_000, "2026-12-08", true, {
            estado: "anulado",
            trabajadorId: T2,
            interesTrabajador: 10_000,
          }),
        ],
        abonos: [...DATOS.abonos, abono("X", 120_000, "2026-12-09")],
      },
      periodoDe("semana", "2026-12-10"),
    );
    expect(c.trabajadores.map((t) => t.trabajadorId)).toEqual([T1]);
    expect(c.deudaAlCierre).toBe(5_000); // T-23: su parte del abono de B del 8/12
    expect(c.cajaAlCierre).toBe(1_030_000);
  });

  it("R-18: renovación de un préstamo de trabajador: cada ciclo con su interés y la deuda suma ambos", () => {
    // Ciclo 1: 100.000 al 20 %/10 % → 120.000 (10.000 de T1); abona 60.000 y renueva.
    // Ciclo 2: saldo 60.000 + 40.000 entregados = 100.000 → 120.000 (10.000 de T1); lo paga.
    const datos: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [
        ciclo("R", 120_000, 100_000, "2026-12-01", true, {
          estado: "pagado",
          trabajadorId: T1,
          interesTrabajador: 10_000,
        }),
        ciclo("R", 120_000, 40_000, "2026-12-10", true, {
          estado: "pagado",
          ciclo: 2,
          trabajadorId: T1,
          interesTrabajador: 10_000,
        }),
      ],
      abonos: [abono("R", 60_000, "2026-12-05"), abono("R", 120_000, "2026-12-20", 2)],
      movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2026-12-01" }],
      pagos: [],
    };
    const cierre = calculadoraDeCierres(datos);
    const q1 = cierre(periodoDe("quincena", "2026-12-01"));
    const q2 = cierre(periodoDe("quincena", "2026-12-16"));
    // T-23: su parte del ciclo 1 se le debe desde el día del abono (5/12), no desde la renovación.
    expect(q1.trabajadores[0]).toMatchObject({ parteTrabajador: 5_000, deudaAlCierre: 5_000 });
    const dia = (d: string) => cierre({ tipo: "semana", desde: d, hasta: d }).deudaAlCierre;
    expect(dia("2026-12-04")).toBe(0);
    expect(dia("2026-12-05")).toBe(5_000);
    expect(dia("2026-12-09")).toBe(5_000);
    expect(dia("2026-12-10")).toBe(5_000);
    expect(dia("2026-12-19")).toBe(5_000);
    expect(dia("2026-12-20")).toBe(15_000);
    expect(q1).toMatchObject({
      prestado: 140_000,
      desembolsos: 2,
      cobrado: 60_000,
      parteTrabajador: 5_000,
    });
    expect(q2).toMatchObject({
      prestado: 0,
      cobrado: 120_000,
      parteTrabajador: 10_000,
      deudaAlCierre: 15_000,
    });
    // El capital real (140.000) vuelve completo al pagar el último ciclo.
    expect(q1.capital + q2.capital).toBe(140_000);
    expect(q1.gananciaDueno + q2.gananciaDueno).toBe(180_000 - 15_000 - 140_000);
    const ciclos: CicloCaja[] = [
      { ...datos.ciclos[0], abonado: 60_000, abonadoEnCaja: 60_000 },
      { ...datos.ciclos[1], abonado: 120_000, abonadoEnCaja: 120_000 },
    ];
    const r = resumenCaja(ciclos, datos.movimientos);
    expect(r.efectivo).toBe(q2.cajaAlCierre);
    expect(r.deudaTrabajadores).toBe(15_000);
  });

  it("R-18: el préstamo cerrado con faltante no deja pérdida en el cierre; solo cuenta lo cobrado", () => {
    const datos: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [ciclo("F", 110_000, 100_000, "2026-12-01", true, { estado: "pagado" })],
      abonos: [abono("F", 80_000, "2026-12-05")],
      movimientos: [{ tipo: "ingreso", valor: 200_000, fecha: "2026-12-01" }],
      pagos: [],
    };
    const c = cierreDe(datos, periodoDe("mes", "2026-12-01"));
    // 80.000 × 100.000 / 110.000 = 72.727 de capital.
    expect(c).toMatchObject({
      cobrado: 80_000,
      capital: 72_727,
      gananciaDueno: 7_273,
      cajaAlCierre: 180_000,
    });
    const r = resumenCaja(
      [{ ...datos.ciclos[0], abonado: 80_000, abonadoEnCaja: 80_000 }],
      datos.movimientos,
    );
    expect(r.efectivo).toBe(c.cajaAlCierre);
  });

  it("R-18: un pago con fecha inválida se rechaza", () => {
    expect(() =>
      calculadoraDeCierres({
        ...DATOS,
        pagos: [{ trabajadorId: T1, valor: 1, fecha: "2026-02-30" }],
      }),
    ).toThrow(ErrorCaja);
    expect(() =>
      calculadoraDeCierres({
        ...DATOS,
        movimientos: [{ tipo: "otro" as never, valor: 1, fecha: "2026-12-01" }],
      }),
    ).toThrow("Un movimiento de caja no es ingreso ni retiro.");
    expect(() => calculadoraDeCierres({ ...DATOS, inicioCaja: "2026-13-01" })).toThrow(ErrorCaja);
  });

  it("R-18: los ciclos de un préstamo deben ir seguidos desde el 1", () => {
    expect(() =>
      calculadoraDeCierres({
        ...DATOS,
        ciclos: [ciclo("A", 110_000, 100_000, "2026-12-02", true, { ciclo: 2 })],
        abonos: [],
      }),
    ).toThrow("Los ciclos de un préstamo no van seguidos desde el 1; revisa su historial.");
  });
});

// Carteras con renovaciones, varios trabajadores, anulados y pagos de más ----------------------
function carteraConRenovaciones(semilla: number): DatosCierre {
  const azar = generador(semilla);
  const dia = (n: number) => sumarDiasIso("2027-12-01", n) as string; // cruza el 29/02/2028
  const inicioDia = 5 + azar(40);
  const ciclos: CicloCierre[] = [];
  const abonos: AbonoCierre[] = [];
  const trabajadores = ["t1", "t2", "t3", null];
  for (let i = 0; i < 6; i++) {
    const id = `P${i}`;
    const trabajadorId = trabajadores[azar(4)];
    const estadoFinal = azar(8) === 0 ? "anulado" : null;
    const numCiclos = 1 + azar(3);
    let d = azar(70);
    let saldo = 0;
    for (let k = 1; k <= numCiclos; k++) {
      const entregado = (k === 1 ? 10_000 : 0) + azar(40) * 1_000 + azar(999);
      const capital = saldo + entregado;
      const interes = Math.round(capital * (trabajadorId ? 0.2 : 0.1)) + 1;
      const total = capital + interes;
      const interesTrabajador = trabajadorId ? interes - Math.round(capital * 0.1) : 0;
      const desembolso = dia(d);
      const ultimo = k === numCiclos;
      // En los ciclos renovados se abona una parte; en el último, hasta pagarlo o no.
      const meta = ultimo ? (azar(2) ? total : 1 + azar(total)) : 1 + azar(total - 1);
      let abonado = 0;
      while (abonado < meta && abonos.length < 200) {
        d += azar(6);
        const v = Math.min(meta - abonado, 1 + azar(Math.ceil(total / 3)));
        abonos.push(abono(id, v, dia(d), k));
        abonado += v;
      }
      d += 1;
      ciclos.push(
        // en_caja como la vista ciclos_caja: desembolso >= día del primer ingreso.
        ciclo(id, total, entregado, desembolso, desembolso >= dia(inicioDia), {
          ciclo: k,
          estado: estadoFinal ?? (ultimo && abonado >= total ? "pagado" : "activo"),
          trabajadorId,
          interesTrabajador,
        }),
      );
      saldo = total - abonado;
    }
  }
  const movimientos = [
    { tipo: "ingreso" as const, valor: 3_000_000, fecha: dia(inicioDia) },
    { tipo: "retiro" as const, valor: 1 + azar(100_000), fecha: dia(inicioDia + azar(60)) },
    { tipo: "retiro" as const, valor: 1 + azar(1_000), fecha: dia(azar(inicioDia + 1)) },
  ];
  const pagos = ["t1", "t2", "t3", "t4"].flatMap((t) =>
    Array.from({ length: azar(3) }, () => ({
      trabajadorId: t,
      valor: 1 + azar(8_000),
      fecha: dia(azar(150)),
    })),
  );
  return { inicioCaja: dia(inicioDia), ciclos, abonos, movimientos, pagos };
}

describe("R-18: invariantes con renovaciones, varios trabajadores, anulados y bisiesto (probador T-17)", () => {
  it("R-18: en 150 carteras, quincenas y meses encadenan, suman lo mismo y coinciden con la caja y la deuda de cada trabajador", () => {
    for (let semilla = 1; semilla <= 150; semilla++) {
      const datos = carteraConRenovaciones(semilla);
      const cierre = calculadoraDeCierres(datos);
      const totales: Record<string, number>[] = [];
      let ultimo: ReturnType<typeof cierre> | null = null;
      for (const tipo of ["quincena", "mes"] as const) {
        let p: Periodo = periodoDe(tipo, "2027-11-20");
        let anterior: ReturnType<typeof cierre> | null = null;
        const suma: Record<string, number> = {
          cobrado: 0,
          prestado: 0,
          capital: 0,
          gananciaDueno: 0,
          parteTrabajador: 0,
          pagadoTrabajadores: 0,
        };
        let vueltas = 0;
        while (p.desde <= "2028-06-30") {
          // Si un periodo no avanzara, falla en vez de colgarse.
          expect((vueltas += 1)).toBeLessThan(30);
          const c = cierre(p);
          if (anterior) {
            expect(c.cajaAlInicio).toBe(anterior.cajaAlCierre);
            c.trabajadores.forEach((t, i) =>
              expect(t.deudaAlInicio).toBe((anterior as typeof c).trabajadores[i].deudaAlCierre),
            );
          }
          expect(c.cajaAlCierre).toBe(
            c.cajaAlInicio + c.ingresos - c.retiros - c.prestado + c.cobrado - c.pagadoTrabajadores,
          );
          for (const t of c.trabajadores) {
            // T-23: deuda al inicio + su parte de lo cobrado − lo pagado = deuda al cierre.
            expect(t.deudaAlCierre).toBe(t.deudaAlInicio + t.parteTrabajador - t.pagado);
            expect(t.cobrado).toBe(t.capital + t.gananciaDueno + t.parteTrabajador);
          }
          expect(c.dueno.parteTrabajador).toBe(0);
          for (const k of Object.keys(suma)) suma[k] += c[k as keyof typeof c] as number;
          anterior = c;
          p = periodoVecino(p, 1);
        }
        totales.push(suma);
        ultimo = anterior;
      }
      // Quincenas y meses suman lo mismo.
      expect(totales[0]).toEqual(totales[1]);

      const ciclos: CicloCaja[] = datos.ciclos.map((c) => {
        const propios = datos.abonos.filter(
          (a) => a.prestamoId === c.prestamoId && a.ciclo === c.ciclo,
        );
        return {
          ...c,
          abonado: propios.reduce((s, a) => s + a.valor, 0),
          abonadoEnCaja: propios.reduce(
            (s, a) => (a.fecha >= (datos.inicioCaja as string) ? s + a.valor : s),
            0,
          ),
        };
      });
      const r = resumenCaja(ciclos, datos.movimientos, datos.pagos);
      const fin = ultimo as NonNullable<typeof ultimo>;
      expect(fin.cajaAlCierre).toBe(r.efectivo);
      expect(fin.deudaAlCierre).toBe(r.deudaTrabajadores);
      expect(totales[0].prestado).toBe(r.prestadoEnCaja);
      expect(totales[0].cobrado - totales[0].parteTrabajador).toBe(r.cobradoEnCaja);
      const deudas = deudasConTrabajadores(ciclos, datos.pagos);
      for (const t of fin.trabajadores)
        expect(t.deudaAlCierre).toBe(deudas.get(t.trabajadorId) ?? 0);
      expect([...deudas.keys()].sort()).toEqual(fin.trabajadores.map((t) => t.trabajadorId).sort());
    }
  });
});

describe("R-18: redondeo del capital que vuelve en cada cierre (probador T-17, 2.ª pasada)", () => {
  // Caja abierta el lunes 4/1/2027. D: del dueño, 100.000 → 110.000. W: de un trabajador,
  // 100.000 → 120.000 (10.000 del trabajador, total del dueño 110.000).
  const datos: DatosCierre = {
    inicioCaja: "2027-01-04",
    ciclos: [
      ciclo("D", 110_000, 100_000, "2027-01-04", true),
      ciclo("W", 120_000, 100_000, "2027-01-04", true, {
        trabajadorId: T1,
        interesTrabajador: 10_000,
      }),
    ],
    abonos: [
      abono("D", 6_000, "2027-01-05"),
      abono("D", 6_000, "2027-01-12"),
      abono("W", 7_000, "2027-01-06"),
    ],
    movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2027-01-04" }],
    pagos: [],
  };
  const cierre = calculadoraDeCierres(datos);

  it("R-18: el capital se redondea al peso más cercano sobre lo acumulado (5.454,5 → 5.455, luego 5.454)", () => {
    // D: 6.000 × 100.000 / 110.000 = 5.454,54 → 5.455; acumulado 12.000 → 10.909,09 → 10.909.
    // W: parte del dueño de 7.000 = 7.000 × 110.000 / 120.000 = 6.416,6 → 6.416 (hacia abajo);
    //    capital = 6.416 × 100.000 / 110.000 = 5.832,7 → 5.833; del trabajador 584.
    const s1 = cierre(periodoDe("semana", "2027-01-04"));
    expect(s1.dueno).toMatchObject({ cobrado: 6_000, capital: 5_455, gananciaDueno: 545 });
    expect(s1.trabajadores[0]).toMatchObject({
      cobrado: 7_000,
      capital: 5_833,
      gananciaDueno: 583,
      parteTrabajador: 584,
      deudaAlCierre: 584, // T-23: W sigue abierto, pero su parte del abono ya se le debe
    });
    const s2 = cierre(periodoDe("semana", "2027-01-11"));
    expect(s2.dueno).toMatchObject({ cobrado: 6_000, capital: 5_454, gananciaDueno: 546 });
  });

  it("R-18: el capital del mes es el que la caja da por recuperado (capital en la calle)", () => {
    const mes = cierre(periodoDe("mes", "2027-01-20"));
    expect(mes.capital).toBe(10_909 + 5_833);
    const ciclos: CicloCaja[] = [
      {
        ...ciclo("D", 110_000, 100_000, "2027-01-04", true),
        abonado: 12_000,
        abonadoEnCaja: 12_000,
      },
      {
        ...ciclo("W", 120_000, 100_000, "2027-01-04", true, {
          trabajadorId: T1,
          interesTrabajador: 10_000,
        }),
        abonado: 7_000,
        abonadoEnCaja: 7_000,
      },
    ];
    const caja = resumenCaja(ciclos, [{ tipo: "ingreso", valor: 500_000 }]);
    expect(caja.capitalEnCalle).toBe(200_000 - mes.capital);
    expect(mes.cajaAlCierre).toBe(caja.efectivo);
    expect(mes.deudaAlCierre).toBe(caja.deudaTrabajadores);
  });
});

// Probador T-23: la deuda es su parte de lo cobrado hasta ese día, con renovaciones de antes de abrir
// la caja, varios trabajadores y abonos anulados después de pagarle.
describe("R-18: lo cobrado hasta la fecha en los cierres, casos combinados (probador T-23)", () => {
  const deT = (trabajadorId: string) => ({ trabajadorId, interesTrabajador: 10_000 });
  // Todos: 100.000 al 20 %/10 % → 120.000 (10.000 del trabajador). La caja abre el 1/12.
  const DATOS_T23: DatosCierre = {
    inicioCaja: "2026-12-01",
    ciclos: [
      // R (t1): de antes de abrir; renovado el 10/12 con 40.000 nuevos.
      ciclo("R", 120_000, 100_000, "2026-11-01", false, deT("t1")),
      ciclo("R", 120_000, 40_000, "2026-12-10", true, { ...deT("t1"), ciclo: 2 }),
      // S (t2): abierto.
      ciclo("S", 120_000, 100_000, "2026-12-02", true, deT("t2")),
      // U (t3): su abono se anuló después de pagarle 2.000.
      ciclo("U", 120_000, 100_000, "2026-12-02", true, deT("t3")),
    ],
    abonos: [
      abono("R", 20_000, "2026-11-20"),
      abono("R", 40_000, "2026-12-03"),
      abono("R", 30_000, "2026-12-12", 2),
      abono("S", 60_000, "2026-12-06"),
    ],
    movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2026-12-01" }],
    pagos: [
      { trabajadorId: "t3", valor: 2_000, fecha: "2026-12-05" },
      { trabajadorId: "t1", valor: 4_000, fecha: "2026-12-11" },
    ],
  };
  const cierre = calculadoraDeCierres(DATOS_T23);
  const deudaDe = (t: string, d: string) =>
    cierre({ tipo: "semana", desde: d, hasta: d }).trabajadores.find((x) => x.trabajadorId === t)
      ?.deudaAlCierre;

  it("T-23 · R-18: renovado de antes de abrir: se le debe desde cada abono en caja; renovar no cambia la deuda", () => {
    expect(deudaDe("t1", "2026-12-02")).toBe(0); // el abono del 20/11 fue antes de abrir
    expect(deudaDe("t1", "2026-12-03")).toBe(3_333);
    expect(deudaDe("t1", "2026-12-09")).toBe(3_333);
    expect(deudaDe("t1", "2026-12-10")).toBe(3_333); // día de la renovación
    expect(deudaDe("t1", "2026-12-11")).toBe(3_333 - 4_000);
    expect(deudaDe("t1", "2026-12-12")).toBe(3_333 + 2_500 - 4_000);
  });

  it("T-23 · R-18: varios trabajadores: cada uno con su deuda desde el día de su abono o su pago", () => {
    expect(deudaDe("t2", "2026-12-05")).toBe(0);
    expect(deudaDe("t2", "2026-12-06")).toBe(5_000); // S sigue abierto
    expect(deudaDe("t3", "2026-12-04")).toBe(0);
    expect(deudaDe("t3", "2026-12-05")).toBe(-2_000); // adelanto
    const mes = cierre(periodoDe("mes", "2026-12-01"));
    expect(
      mes.trabajadores.map((t) => [t.trabajadorId, t.parteTrabajador, t.deudaAlCierre]),
    ).toEqual(
      expect.arrayContaining([
        ["t1", 5_833, 1_833],
        ["t2", 5_000, 5_000],
        ["t3", 0, -2_000],
      ]),
    );
    expect(mes).toMatchObject({
      cobrado: 130_000,
      parteTrabajador: 10_833,
      pagadoTrabajadores: 6_000,
      deudaAlInicio: 0,
      deudaAlCierre: 4_833,
      cajaAlCierre: 384_000,
    });
    // Coincide con la caja de hoy y con la deuda de cada trabajador.
    const ciclos: CicloCaja[] = [
      { ...DATOS_T23.ciclos[0], abonado: 60_000, abonadoEnCaja: 40_000 },
      { ...DATOS_T23.ciclos[1], abonado: 30_000, abonadoEnCaja: 30_000 },
      { ...DATOS_T23.ciclos[2], abonado: 60_000, abonadoEnCaja: 60_000 },
      { ...DATOS_T23.ciclos[3] },
    ];
    const r = resumenCaja(ciclos, DATOS_T23.movimientos, DATOS_T23.pagos);
    expect(r.efectivo).toBe(mes.cajaAlCierre);
    expect(r.deudaTrabajadores).toBe(mes.deudaAlCierre);
    expect(r.disponible).toBe(379_167);
    const deudas = deudasConTrabajadores(ciclos, DATOS_T23.pagos);
    for (const t of mes.trabajadores) expect(deudas.get(t.trabajadorId)).toBe(t.deudaAlCierre);
  });

  it("T-23 · R-18: anular un abono ya pagado: la deuda pasa a adelanto desde el pago y lo cobrado desaparece del cierre", () => {
    const conAbono: DatosCierre = {
      inicioCaja: "2026-12-01",
      ciclos: [ciclo("U", 120_000, 100_000, "2026-12-02", true, deT("t3"))],
      abonos: [abono("U", 60_000, "2026-12-03")],
      movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2026-12-01" }],
      pagos: [{ trabajadorId: "t3", valor: 5_000, fecha: "2026-12-05" }],
    };
    const anulado: DatosCierre = { ...conAbono, abonos: [] };
    const semana = periodoDe("semana", "2026-12-01");
    expect(cierreDe(conAbono, semana).trabajadores[0]).toMatchObject({
      parteTrabajador: 5_000,
      pagado: 5_000,
      deudaAlCierre: 0,
    });
    expect(cierreDe(anulado, semana).trabajadores[0]).toMatchObject({
      cobrado: 0,
      parteTrabajador: 0,
      pagado: 5_000,
      deudaAlCierre: -5_000,
    });
    // Y sigue así en la semana siguiente, que empieza con el adelanto.
    expect(cierreDe(anulado, periodoDe("semana", "2026-12-08")).trabajadores[0]).toMatchObject({
      deudaAlInicio: -5_000,
      deudaAlCierre: -5_000,
    });
  });
});

// Probador T-24: abonos después de renovar con el interés del trabajador arrastrado.
describe("R-18: cierres tras renovar con interés del trabajador arrastrado (probador T-24)", () => {
  // 300.000 al 20 % (dueño 10 %): 360.000, 30.000 de T1. Pagó 180.000 el 5/12 (15.000 suyos) y
  // renovó el 10/12 con 120.000: el ciclo 2 trae 30.000 + 15.000 arrastrados = 45.000. Abona
  // 180.000 el 12/12 (22.500 suyos) y 180.000 el 20/12 (otros 22.500).
  const datos: DatosCierre = {
    inicioCaja: "2026-12-01",
    ciclos: [
      ciclo("R", 360_000, 300_000, "2026-12-01", true, {
        estado: "pagado",
        trabajadorId: T1,
        interesTrabajador: 30_000,
      }),
      ciclo("R", 360_000, 120_000, "2026-12-10", true, {
        estado: "pagado",
        ciclo: 2,
        trabajadorId: T1,
        interesTrabajador: 45_000,
      }),
    ],
    abonos: [
      abono("R", 180_000, "2026-12-05"),
      abono("R", 180_000, "2026-12-12", 2),
      abono("R", 180_000, "2026-12-20", 2),
    ],
    movimientos: [{ tipo: "ingreso", valor: 500_000, fecha: "2026-12-01" }],
    pagos: [],
  };

  it("T-24 · R-18: la deuda con el trabajador sube con su parte de 45.000/360.000 desde cada abono", () => {
    const cierre = calculadoraDeCierres(datos);
    const dia = (d: string) => cierre({ tipo: "semana", desde: d, hasta: d }).deudaAlCierre;
    expect(dia("2026-12-04")).toBe(0);
    expect(dia("2026-12-05")).toBe(15_000);
    expect(dia("2026-12-10")).toBe(15_000); // renovar no le debe nada nuevo
    expect(dia("2026-12-11")).toBe(15_000);
    expect(dia("2026-12-12")).toBe(37_500);
    expect(dia("2026-12-20")).toBe(60_000);
    const q1 = cierre(periodoDe("quincena", "2026-12-01"));
    const q2 = cierre(periodoDe("quincena", "2026-12-16"));
    expect(q1.trabajadores[0]).toMatchObject({ parteTrabajador: 37_500, deudaAlCierre: 37_500 });
    expect(q2.trabajadores[0]).toMatchObject({ parteTrabajador: 22_500, deudaAlCierre: 60_000 });
    // El dueño gana sus 30.000 de cada ciclo: 540.000 cobrados − 420.000 de capital − 60.000.
    expect(q1.gananciaDueno + q2.gananciaDueno).toBe(540_000 - 420_000 - 60_000);
  });

  it("T-24 · R-18: los cierres cuadran con la caja del dueño", () => {
    const q2 = calculadoraDeCierres(datos)(periodoDe("quincena", "2026-12-16"));
    const ciclos: CicloCaja[] = [
      { ...datos.ciclos[0], abonado: 180_000, abonadoEnCaja: 180_000 },
      { ...datos.ciclos[1], abonado: 360_000, abonadoEnCaja: 360_000 },
    ];
    const r = resumenCaja(ciclos, datos.movimientos);
    expect(r.deudaTrabajadores).toBe(q2.deudaAlCierre);
    expect(r.efectivo).toBe(q2.cajaAlCierre);
    expect(deudasConTrabajadores(ciclos, []).get(T1)).toBe(60_000);
  });
});
