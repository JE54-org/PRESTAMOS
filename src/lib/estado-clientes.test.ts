import { describe, expect, it } from "vitest";
import {
  contarPorFiltro,
  cumpleFiltro,
  enlaceAbonar,
  estadoDeClientes,
  leerFiltroEstado,
} from "./estado-clientes";
import { resumenPanel, type PrestamoPanel } from "./panel";
import { calendarioCuotas } from "./prestamo";

// Datos sintéticos. 300.000 a 1 mes semanal desde el 1 de diciembre de 2026 → 330.000 en
// 4 cuotas de 82.500 que vencen el 8, 15, 22 y 29 de diciembre.
function prestamo(
  id: string,
  clienteId: string,
  abonos: PrestamoPanel["abonos"] = [],
): PrestamoPanel {
  return {
    id,
    clienteId,
    cliente: { nombre: `Cliente ${clienteId}`, telefono: "3000000000", barrio: "Centro" },
    cuotas: calendarioCuotas(
      { capital: 300_000, meses: 1, frecuencia: "semanal", tasa: 1000 },
      "2026-12-01",
    ),
    abonos,
  };
}

const HOY = "2026-12-16"; // vencieron las cuotas del 8 y del 15

// a: dos préstamos, uno al día y otro en mora; b: pagado; c: al día; d: sin préstamos.
const PRESTAMOS = [
  prestamo("p1", "a", [{ valor: 165_000, fecha: "2026-12-15" }]),
  prestamo("p2", "a", [{ valor: 100_000, fecha: "2026-12-08" }]),
  prestamo("p3", "b", [{ valor: 330_000, fecha: "2026-12-10" }]),
  prestamo("p4", "c", [{ valor: 165_000, fecha: "2026-12-14" }]),
];
const CLIENTES = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

describe("T-20 · R-09: estado de cada cliente", () => {
  it("suma el saldo y lo vencido de todos sus préstamos y toma el mayor atraso", () => {
    const e = estadoDeClientes(PRESTAMOS, HOY);
    expect(e.a).toEqual({
      prestamosActivos: 2,
      saldo: 165_000 + 230_000,
      vencido: 65_000,
      diasAtraso: 1, // cuota del 15 de p2, cubierta en parte
      prestamosConSaldo: ["p1", "p2"],
    });
    expect(e.b).toEqual({
      prestamosActivos: 1,
      saldo: 0,
      vencido: 0,
      diasAtraso: 0,
      prestamosConSaldo: [],
    });
    expect(e.c.saldo).toBe(165_000);
    expect(e.c.vencido).toBe(0);
    expect(e.d).toBeUndefined();
  });

  it("toma el atraso de la cuota más vieja entre sus préstamos", () => {
    const e = estadoDeClientes([prestamo("p1", "a"), prestamo("p2", "a")], HOY);
    expect(e.a.diasAtraso).toBe(8); // cuota del 8 sin pagar
    expect(e.a.vencido).toBe(330_000);
  });

  it("la cuota que vence hoy no es mora", () => {
    const e = estadoDeClientes([prestamo("p1", "a")], "2026-12-08");
    expect(e.a.vencido).toBe(0);
    expect(cumpleFiltro(e.a, "mora")).toBe(false);
    expect(cumpleFiltro(e.a, "deben")).toBe(true);
  });

  it("los filtros dan las mismas cuentas que «Quién te debe» del panel", () => {
    const e = estadoDeClientes(PRESTAMOS, HOY);
    const cuenta = contarPorFiltro(CLIENTES, e);
    const panel = resumenPanel(PRESTAMOS, HOY).deudores;
    expect(cuenta.deben).toBe(panel.clientesConSaldo);
    expect(cuenta.mora).toBe(panel.clientesEnMora);
    expect(Object.values(e).reduce((s, c) => s + c.vencido, 0)).toBe(panel.valorVencido);
    expect(Object.values(e).reduce((s, c) => s + c.prestamosActivos, 0)).toBe(
      panel.prestamosActivos,
    );
    expect(cuenta).toEqual({ todos: 4, deben: 2, mora: 1, activos: 3 });
  });

  it("un cliente sin préstamos activos solo entra en «todos»", () => {
    expect(cumpleFiltro(undefined, "todos")).toBe(true);
    expect(cumpleFiltro(undefined, "deben")).toBe(false);
    expect(cumpleFiltro(undefined, "mora")).toBe(false);
    expect(cumpleFiltro(undefined, "activos")).toBe(false);
  });
});

describe("T-20: filtro de la dirección", () => {
  it("acepta los cuatro filtros y lo demás es «todos»", () => {
    expect(leerFiltroEstado("deben")).toBe("deben");
    expect(leerFiltroEstado("mora")).toBe("mora");
    expect(leerFiltroEstado("activos")).toBe("activos");
    expect(leerFiltroEstado("todos")).toBe("todos");
    expect(leerFiltroEstado("MORA")).toBe("todos");
    expect(leerFiltroEstado(["mora"])).toBe("todos");
    expect(leerFiltroEstado(undefined)).toBe("todos");
    expect(leerFiltroEstado("toString")).toBe("todos");
  });
});

describe("T-20 · R-04: botón Abonar", () => {
  const e = estadoDeClientes(PRESTAMOS, HOY);
  it("con un préstamo con saldo lleva a ese préstamo", () => {
    expect(enlaceAbonar(e.c, "123")).toBe("/admin/abonar?prestamo=p4");
  });
  it("con varios lleva a la búsqueda por su cédula", () => {
    expect(enlaceAbonar(e.a, "1.234 5")).toBe("/admin/abonar?buscar=1.234%205");
  });
  it("sin saldo o sin préstamos no hay botón", () => {
    expect(enlaceAbonar(e.b, "123")).toBeNull();
    expect(enlaceAbonar(undefined, "123")).toBeNull();
  });
});
