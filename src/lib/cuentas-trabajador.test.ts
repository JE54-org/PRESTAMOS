import { describe, expect, it } from "vitest";
import { calculadoraDeCierres, periodoDe, type CicloCierre, type DatosCierre } from "./cierres";
import {
  calculadoraDelTrabajador,
  cuentasTrabajador,
  type DatosTrabajador,
} from "./cuentas-trabajador";

// Datos sintéticos. 100.000 al 20 % (cliente) y 10 % (dueño), 1 mes → 120.000; 10.000 del
// trabajador. A: pagado completo el 15/12. B: abierto con 60.000 abonados. La caja abre el 1/12.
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
  it("espera ganar lo de sus préstamos abiertos, ya ganó lo de los cerrados y se le debe lo cerrado menos lo pagado", () => {
    expect(cuentasTrabajador(DATOS)).toEqual({
      esperaGanar: 10_000, // B
      yaGano: 10_000, // A
      pagado: 4_000,
      deuda: 10_000 - 4_000,
      guardado: 5_000, // su parte de los 60.000 de B
      prestamosActivos: 1,
    });
  });

  it("sin préstamos ni pagos todo es cero", () => {
    expect(cuentasTrabajador({ inicioCaja: null, ciclos: [], abonos: [], pagos: [] })).toEqual({
      esperaGanar: 0,
      yaGano: 0,
      pagado: 0,
      deuda: 0,
      guardado: 0,
      prestamosActivos: 0,
    });
  });

  it("si le pagaron de más, la deuda queda negativa (adelanto)", () => {
    const r = cuentasTrabajador({ ...DATOS, pagos: [{ valor: 15_000, fecha: "2026-12-16" }] });
    expect(r.deuda).toBe(-5_000);
  });
});

describe("T-22 · R-18: cierres del trabajador", () => {
  const cierre = calculadoraDelTrabajador(DATOS);

  it("cada semana con lo cobrado, su parte, lo que se cerró, lo pagado y la deuda", () => {
    expect(cierre(periodoDe("semana", "2026-12-08"))).toMatchObject({
      cobrado: 60_000,
      parteTrabajador: 5_000,
      debido: 0,
      pagado: 0,
      deudaAlInicio: 0,
      deudaAlCierre: 0,
    });
    expect(cierre(periodoDe("semana", "2026-12-15"))).toMatchObject({
      cobrado: 60_000,
      debido: 10_000, // A se cerró el 15/12
      pagado: 4_000,
      deudaAlInicio: 0,
      deudaAlCierre: 6_000,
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
