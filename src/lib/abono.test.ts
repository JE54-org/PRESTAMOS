// R-04 (T-07c): lógica pura de la pantalla de abonar.
import { describe, expect, it } from "vitest";
import {
  buscarPrestamos,
  prestamoParaAbonar,
  validarAbonoNuevo,
  validarAnulacion,
  type PrestamoConCliente,
} from "./abono";

const ID = "00000000-0000-4000-9000-000000000701";
const ID_ABONO = "00000000-0000-4000-9000-0000000007aa";

// 300.000 al 10 % en 4 cuotas semanales de 82.500 (total 330.000), desembolso 1 de diciembre.
function prestamo(extra: Partial<PrestamoConCliente> = {}): PrestamoConCliente {
  return {
    id: ID,
    desembolso: "2026-12-01",
    cliente: {
      nombre: "Ana Prueba",
      cedula: "1000000001",
      telefono: "3000000001",
      barrio: "Centro",
    },
    trabajador: null,
    cuotas: [1, 2, 3, 4].map((n) => ({
      numero: n,
      vence: `2026-12-${String(1 + 7 * n).padStart(2, "0")}`,
      valor: 82_500,
    })),
    abonos: [],
    ...extra,
  };
}

describe("R-04: prestamoParaAbonar", () => {
  it("R-04: sin abonos sugiere la primera cuota y marca la mora a la fecha", () => {
    const p = prestamoParaAbonar(prestamo(), "2026-12-11");
    expect(p.saldo).toBe(330_000);
    expect(p.total).toBe(330_000);
    expect(p.sugerido).toBe(82_500);
    expect(p.proximaVence).toBe("2026-12-08");
    expect(p.vencido).toBe(82_500);
    expect(p.diasAtraso).toBe(3);
  });

  it("R-04: con un abono parcial sugiere lo que falta de esa cuota", () => {
    const p = prestamoParaAbonar(
      prestamo({ abonos: [{ id: ID_ABONO, valor: 100_000, fecha: "2026-12-08" }] }),
      "2026-12-11",
    );
    expect(p.saldo).toBe(230_000);
    expect(p.sugerido).toBe(65_000);
    expect(p.proximaVence).toBe("2026-12-15");
    expect(p.vencido).toBe(0);
    expect(p.diasAtraso).toBe(0);
  });

  it("R-04: un abono con fecha futura cuenta para el saldo (no se sugiere pasar del saldo)", () => {
    const p = prestamoParaAbonar(
      prestamo({ abonos: [{ id: ID_ABONO, valor: 330_000, fecha: "2026-12-20" }] }),
      "2026-12-11",
    );
    expect(p.saldo).toBe(0);
    expect(p.sugerido).toBe(0);
    expect(p.proximaVence).toBeNull();
  });

  it("R-04: los abonos van del más reciente al más viejo", () => {
    const p = prestamoParaAbonar(
      prestamo({
        abonos: [
          { id: "a", valor: 1_000, fecha: "2026-12-02" },
          { id: "b", valor: 1_000, fecha: "2026-12-09" },
          { id: "c", valor: 1_000, fecha: "2026-12-05" },
        ],
      }),
      "2026-12-11",
    );
    expect(p.abonos.map((a) => a.id)).toEqual(["b", "c", "a"]);
  });
});

describe("R-04: buscarPrestamos", () => {
  const lista = [
    prestamoParaAbonar(prestamo(), "2026-12-11"),
    prestamoParaAbonar(
      prestamo({
        id: "otro",
        cliente: { nombre: "Ángela Ruiz", cedula: "2000000002", telefono: "3", barrio: "Chipre" },
        abonos: [{ id: ID_ABONO, valor: 82_500, fecha: "2026-12-08" }],
      }),
      "2026-12-11",
    ),
  ];

  it("R-04: por nombre sin tildes, por barrio y por cédula", () => {
    expect(buscarPrestamos(lista, "angela").map((p) => p.id)).toEqual(["otro"]);
    expect(buscarPrestamos(lista, "chipre").map((p) => p.id)).toEqual(["otro"]);
    expect(buscarPrestamos(lista, "1.000").map((p) => p.id)).toEqual([ID]);
  });

  it("R-04: sin búsqueda, los atrasados primero", () => {
    expect(buscarPrestamos(lista, "").map((p) => p.id)).toEqual([ID, "otro"]);
  });
});

describe("R-04: validarAbonoNuevo", () => {
  const hoy = "2026-12-11";
  const bueno = { prestamo: ID, monto: "82.500", fecha: "2026-12-11" };

  it("R-04: un abono correcto sale en pesos enteros", () => {
    expect(validarAbonoNuevo(bueno, { hoy })).toEqual({
      ok: true,
      valor: { prestamoId: ID, valor: 82_500, fecha: "2026-12-11" },
    });
  });

  it("R-04: monto vacío, en cero, con centavos o que pasa del saldo", () => {
    const errores = (monto: string, saldo?: number) => {
      const r = validarAbonoNuevo({ ...bueno, monto }, { hoy, saldo });
      return r.ok ? null : r.errores.monto;
    };
    expect(errores("")).toMatch(/cuánto pagó/);
    expect(errores("0")).toMatch(/mayor que cero/);
    expect(errores("1000,50")).toMatch(/entero/);
    expect(errores("330.001", 330_000)).toMatch(/pasa del saldo/);
    expect(errores("330.000", 330_000)).toBeNull();
  });

  it("R-04: fecha vacía, futura o antes del desembolso", () => {
    const error = (fecha: string) => {
      const r = validarAbonoNuevo({ ...bueno, fecha }, { hoy, desembolso: "2026-12-01" });
      return r.ok ? null : r.errores.fecha;
    };
    expect(error("")).toMatch(/fecha/);
    expect(error("2026-12-12")).toMatch(/después de hoy/);
    expect(error("2026-11-30")).toMatch(/antes del desembolso/);
    expect(error("2026-12-01")).toBeNull();
  });

  it("R-04: el préstamo debe ser un id válido", () => {
    const r = validarAbonoNuevo({ ...bueno, prestamo: "1; drop table" }, { hoy });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.prestamo).toBeDefined();
  });
});

describe("R-04: validarAnulacion", () => {
  it("R-04: pide id válido y un motivo de 3 a 200 letras, sin espacios de sobra", () => {
    expect(validarAnulacion({ abono: ID_ABONO, motivo: "  Repetido  " })).toEqual({
      ok: true,
      abonoId: ID_ABONO,
      motivo: "Repetido",
    });
    expect(validarAnulacion({ abono: ID_ABONO, motivo: " no " }).ok).toBe(false);
    expect(validarAnulacion({ abono: ID_ABONO, motivo: "x".repeat(201) }).ok).toBe(false);
    expect(validarAnulacion({ abono: "nada", motivo: "Repetido" }).ok).toBe(false);
  });
});
