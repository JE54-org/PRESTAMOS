import { describe, expect, it } from "vitest";
import { deudasConTrabajadores, resumenTrabajadores } from "./caja";
import { calculadoraDeCierres, periodoDe, type CicloCierre, type DatosCierre } from "./cierres";
import {
  calculadoraDelTrabajador,
  cuentasTrabajador,
  type DatosTrabajador,
} from "./cuentas-trabajador";

// Datos sintéticos. 100.000 al 20 % (cliente) y 10 % (dueño), 1 mes → 120.000; 10.000 del
// trabajador. A: pagado completo el 15/12. B: abierto con 60.000 abonados. La caja abre el 1/12.
// T-23: se le paga su parte de lo cobrado hasta la fecha, aunque el préstamo siga abierto.
function ciclo(prestamoId: string, abonado: number, estado: CicloCierre["estado"]) {
  return {
    prestamoId,
    estado,
    ciclo: 1,
    total: 120_000,
    abonado,
    entregado: 100_000,
    enCaja: true,
    abonadoEnCaja: abonado,
    interesTrabajador: 10_000,
    desembolso: "2026-12-01",
  };
}

const DATOS: DatosTrabajador = {
  inicioCaja: "2026-12-01",
  ciclos: [ciclo("A", 120_000, "pagado"), ciclo("B", 60_000, "activo")],
  abonos: [
    { prestamoId: "A", ciclo: 1, valor: 60_000, fecha: "2026-12-05" },
    { prestamoId: "A", ciclo: 1, valor: 60_000, fecha: "2026-12-15" },
    { prestamoId: "B", ciclo: 1, valor: 60_000, fecha: "2026-12-08" },
  ],
  pagos: [{ valor: 4_000, fecha: "2026-12-16" }],
};

describe("T-22 · R-16: cuentas del trabajador", () => {
  it("T-23: ya ganó su parte de todo lo cobrado, le falta lo de sus préstamos activos y se le debe lo cobrado menos lo pagado", () => {
    expect(cuentasTrabajador(DATOS)).toEqual({
      porGanar: 5_000, // lo que falta de B
      yaGano: 10_000 + 5_000, // A completo y su parte de los 60.000 de B (abierto)
      antesDeLaCaja: 0,
      pagado: 4_000,
      deuda: 15_000 - 4_000,
      prestamosActivos: 1,
    });
  });

  it("T-23: lo que ve el trabajador es lo mismo que ve el dueño en la caja", () => {
    const ciclos = DATOS.ciclos.map((c) => ({ ...c, trabajadorId: "t1" }));
    const pagos = DATOS.pagos.map((p) => ({ ...p, trabajadorId: "t1" }));
    const r = cuentasTrabajador(DATOS);
    const delDueno = resumenTrabajadores(ciclos).get("t1");
    expect(r.yaGano).toBe(delDueno?.gananciaTrabajadorCobrada);
    expect(r.porGanar).toBe(delDueno?.gananciaTrabajadorPorCobrar);
    expect(r.prestamosActivos).toBe(delDueno?.prestamosActivos);
    expect(r.deuda).toBe(deudasConTrabajadores(ciclos, pagos).get("t1"));
    expect(r.antesDeLaCaja).toBe(delDueno?.gananciaTrabajadorAntesDeCaja);
  });

  it("sin préstamos ni pagos todo es cero", () => {
    expect(cuentasTrabajador({ inicioCaja: null, ciclos: [], abonos: [], pagos: [] })).toEqual({
      porGanar: 0,
      yaGano: 0,
      antesDeLaCaja: 0,
      pagado: 0,
      deuda: 0,
      prestamosActivos: 0,
    });
  });

  it("si le pagaron de más, la deuda queda negativa (adelanto)", () => {
    const r = cuentasTrabajador({ ...DATOS, pagos: [{ valor: 20_000, fecha: "2026-12-16" }] });
    expect(r.deuda).toBe(-5_000);
  });
});

describe("T-22 · R-18: cierres del trabajador", () => {
  const cierre = calculadoraDelTrabajador(DATOS);

  it("T-23: cada semana con lo cobrado, su parte, lo pagado y la deuda (deuda al inicio + su parte − pagado)", () => {
    // Semana del 30/11: su parte del abono de A del 5/12.
    expect(cierre(periodoDe("semana", "2026-12-01"))).toMatchObject({
      cobrado: 60_000,
      parteTrabajador: 5_000,
      pagado: 0,
      deudaAlInicio: 0,
      deudaAlCierre: 5_000,
    });
    // B sigue abierto: su parte del abono del 8/12 se le debe ya.
    expect(cierre(periodoDe("semana", "2026-12-08"))).toMatchObject({
      cobrado: 60_000,
      parteTrabajador: 5_000,
      pagado: 0,
      deudaAlInicio: 5_000,
      deudaAlCierre: 10_000,
    });
    expect(cierre(periodoDe("semana", "2026-12-15"))).toMatchObject({
      cobrado: 60_000,
      parteTrabajador: 5_000,
      pagado: 4_000,
      deudaAlInicio: 10_000,
      deudaAlCierre: 11_000,
    });
  });

  it("coincide con el cierre que ve el dueño para ese trabajador", () => {
    const delDueno: DatosCierre = {
      inicioCaja: DATOS.inicioCaja,
      ciclos: DATOS.ciclos.map((c) => ({ ...c, trabajadorId: "t1" })),
      abonos: DATOS.abonos,
      movimientos: [{ tipo: "ingreso", valor: 1_000_000, fecha: "2026-12-01" }],
      pagos: DATOS.pagos.map((p) => ({ ...p, trabajadorId: "t1" })),
    };
    for (const fecha of ["2026-12-01", "2026-12-10", "2026-12-20"]) {
      const p = periodoDe("semana", fecha);
      expect({ ...cierre(p), trabajadorId: "t1" }).toEqual(
        calculadoraDeCierres(delDueno)(p).trabajadores[0],
      );
    }
  });

  it("sin datos, el cierre es cero", () => {
    const vacio = calculadoraDelTrabajador({ inicioCaja: null, ciclos: [], abonos: [], pagos: [] });
    expect(vacio(periodoDe("mes", "2026-12-01"))).toMatchObject({ cobrado: 0, deudaAlCierre: 0 });
  });
});

// Probador T-23: préstamo renovado de antes de abrir la caja, visto por el trabajador.
describe("T-23 · R-18: cuentas del trabajador con un préstamo renovado de antes de abrir la caja", () => {
  // Ciclo 1 de antes de abrir: 20.000 abonados antes y 40.000 después (3.333 suyos en caja). Se
  // renueva el 10/12 con 40.000 nuevos y se abonan 30.000 (2.500 suyos). Le pagaron 4.000.
  const RENOVADO: DatosTrabajador = {
    inicioCaja: "2026-12-01",
    ciclos: [
      {
        ...ciclo("R", 60_000, "activo"),
        enCaja: false,
        abonadoEnCaja: 40_000,
        desembolso: "2026-11-01",
      },
      { ...ciclo("R", 30_000, "activo"), ciclo: 2, entregado: 40_000, desembolso: "2026-12-10" },
    ],
    abonos: [
      { prestamoId: "R", ciclo: 1, valor: 20_000, fecha: "2026-11-20" },
      { prestamoId: "R", ciclo: 1, valor: 40_000, fecha: "2026-12-03" },
      { prestamoId: "R", ciclo: 2, valor: 30_000, fecha: "2026-12-12" },
    ],
    pagos: [{ valor: 4_000, fecha: "2026-12-11" }],
  };

  it("T-23: se le debe lo cobrado en caja en los dos ciclos − lo pagado, aunque el préstamo siga abierto", () => {
    expect(cuentasTrabajador(RENOVADO)).toEqual({
      porGanar: 7_500, // 10.000 del ciclo vigente − 2.500 cobrados
      yaGano: 5_000 + 2_500, // incluye lo cobrado antes de abrir la caja
      antesDeLaCaja: 5_000 - 3_333, // su parte de los 20.000 de antes de abrir: saldada por fuera
      pagado: 4_000,
      deuda: 3_333 + 2_500 - 4_000,
      prestamosActivos: 1,
    });
  });

  it("T-23: ya ganó = lo de antes de abrir la caja + lo pagado + lo que se le debe", () => {
    for (const pagos of [[], RENOVADO.pagos, [{ valor: 9_000, fecha: "2026-12-11" }]]) {
      const r = cuentasTrabajador({ ...RENOVADO, pagos });
      expect(r.yaGano).toBe(r.antesDeLaCaja + r.pagado + r.deuda);
      expect(r.antesDeLaCaja).toBe(1_667);
    }
  });

  it("T-23: su cierre del mes termina en la misma deuda", () => {
    const mes = calculadoraDelTrabajador(RENOVADO)(periodoDe("mes", "2026-12-01"));
    expect(mes).toMatchObject({ parteTrabajador: 5_833, pagado: 4_000, deudaAlCierre: 1_833 });
  });
});

describe("T-24 · R-15: cuentas del trabajador tras renovar con su interés sin pagar", () => {
  // 300.000 al 20 % (dueño 10 %): 360.000, 30.000 suyos. Pagó 180.000 el 5/12 (15.000 suyos) y se
  // renueva el 10/12 con 120.000: el ciclo nuevo trae sus 30.000 + 15.000 arrastrados = 45.000.
  const RENOVADO: DatosTrabajador = {
    inicioCaja: "2026-12-01",
    ciclos: [
      {
        ...ciclo("R", 180_000, "activo"),
        total: 360_000,
        entregado: 300_000,
        interesTrabajador: 30_000,
      },
      {
        ...ciclo("R", 0, "activo"),
        ciclo: 2,
        total: 360_000,
        entregado: 120_000,
        interesTrabajador: 45_000,
        desembolso: "2026-12-10",
      },
    ],
    abonos: [{ prestamoId: "R", ciclo: 1, valor: 180_000, fecha: "2026-12-05" }],
    pagos: [],
  };

  it("T-24: ya ganó 15.000 y le faltan 45.000 (60.000 en total)", () => {
    expect(cuentasTrabajador(RENOVADO)).toMatchObject({
      porGanar: 45_000,
      yaGano: 15_000,
      deuda: 15_000,
      prestamosActivos: 1,
    });
  });
});

// Probador T-24: el trabajador ve lo mismo que el dueño tras abonar al ciclo renovado.
describe("T-24 · R-16: cuentas del trabajador al abonar el ciclo renovado (probador T-24)", () => {
  const DATOS_ABONADO: DatosTrabajador = {
    inicioCaja: "2026-12-01",
    ciclos: [
      {
        ...ciclo("R", 180_000, "activo"),
        total: 360_000,
        entregado: 300_000,
        interesTrabajador: 30_000,
      },
      {
        ...ciclo("R", 180_000, "activo"),
        ciclo: 2,
        total: 360_000,
        entregado: 120_000,
        interesTrabajador: 45_000,
        desembolso: "2026-12-10",
      },
    ],
    abonos: [
      { prestamoId: "R", ciclo: 1, valor: 180_000, fecha: "2026-12-05" },
      { prestamoId: "R", ciclo: 2, valor: 180_000, fecha: "2026-12-12" },
    ],
    pagos: [{ valor: 10_000, fecha: "2026-12-13" }],
  };

  it("T-24: ya ganó 15.000 + 22.500, le faltan 22.500 y se le deben 37.500 − 10.000", () => {
    expect(cuentasTrabajador(DATOS_ABONADO)).toMatchObject({
      porGanar: 22_500,
      yaGano: 37_500,
      pagado: 10_000,
      deuda: 27_500,
      prestamosActivos: 1,
    });
  });

  it("T-24: es lo mismo que ve el dueño en la caja y en sus cierres", () => {
    const ciclos = DATOS_ABONADO.ciclos.map((c) => ({ ...c, trabajadorId: "t1" }));
    const pagos = DATOS_ABONADO.pagos.map((p) => ({ ...p, trabajadorId: "t1" }));
    const r = cuentasTrabajador(DATOS_ABONADO);
    const delDueno = resumenTrabajadores(ciclos).get("t1");
    expect(r.yaGano).toBe(delDueno?.gananciaTrabajadorCobrada);
    expect(r.porGanar).toBe(delDueno?.gananciaTrabajadorPorCobrar);
    expect(r.deuda).toBe(deudasConTrabajadores(ciclos, pagos).get("t1"));
    const cierre = calculadoraDeCierres({
      inicioCaja: DATOS_ABONADO.inicioCaja,
      ciclos: ciclos.map((c) => ({ ...c, abonado: 0, abonadoEnCaja: 0 })),
      abonos: DATOS_ABONADO.abonos,
      movimientos: [],
      pagos,
    })(periodoDe("mes", "2026-12-01"));
    expect(cierre.trabajadores[0]).toMatchObject({
      deudaAlCierre: 27_500,
      parteTrabajador: 37_500,
    });
  });
});
