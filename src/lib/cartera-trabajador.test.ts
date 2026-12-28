// R-16: cartera del trabajador en su área (T-14a).
import { describe, expect, it } from "vitest";
import { carteraTrabajador, type PrestamoTrabajador } from "./cartera-trabajador";

const HOY = "2026-12-10";

// 100.000 a 1 mes, semanal, cliente al 20 % y dueño al 10 %: 120.000 en 4 cuotas de 30.000;
// 10.000 de interés para el trabajador.
function prestamo(
  id: string,
  nombre: string,
  desembolso: "2026-11-01" | "2026-12-08",
  abonado = 0,
): PrestamoTrabajador {
  const vence =
    desembolso === "2026-11-01"
      ? ["2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29"]
      : ["2026-12-15", "2026-12-22", "2026-12-29", "2027-01-05"];
  return {
    id,
    clienteId: "c",
    cliente: { nombre, telefono: "3000000000", barrio: "Centro" },
    interesTrabajador: 10_000,
    cuotas: vence.map((v, i) => ({ numero: i + 1, vence: v, valor: 30_000 })),
    abonos: abonado > 0 ? [{ valor: abonado, fecha: "2026-12-01" }] : [],
  };
}

describe("R-16: carteraTrabajador", () => {
  it("R-16: sin préstamos todo queda en cero", () => {
    expect(carteraTrabajador([], HOY)).toEqual({
      filas: [],
      porCobrar: 0,
      vencido: 0,
      ganancia: 0,
      gananciaCobrada: 0,
    });
  });

  it("R-16: suma lo que le deben, lo vencido y su ganancia", () => {
    const c = carteraTrabajador(
      [prestamo("a", "Ana", "2026-11-01", 60_000), prestamo("b", "Beto", "2026-12-08")],
      HOY,
    );
    expect(c.porCobrar).toBe(60_000 + 120_000);
    expect(c.vencido).toBe(60_000);
    expect(c.ganancia).toBe(20_000);
    // De 60.000 abonados de 120.000, la mitad del interés del trabajador ya está cobrada.
    expect(c.gananciaCobrada).toBe(5_000);
  });

  it("R-05: los préstamos en mora van primero, con sus días de atraso", () => {
    const c = carteraTrabajador(
      [prestamo("b", "Beto", "2026-12-08"), prestamo("a", "Ana", "2026-11-01", 60_000)],
      HOY,
    );
    expect(c.filas.map((f) => f.prestamoId)).toEqual(["a", "b"]);
    expect(c.filas[0]).toMatchObject({ vencido: 60_000, diasAtraso: 18 });
    expect(c.filas[0].proximaCuota).toEqual({ numero: 3, vence: "2026-11-22", pendiente: 30_000 });
    expect(c.filas[1]).toMatchObject({ vencido: 0, diasAtraso: 0 });
    expect(c.filas[1].proximaCuota).toEqual({ numero: 1, vence: "2026-12-15", pendiente: 30_000 });
  });

  it("R-16: un préstamo pagado no tiene próxima cuota y toda su ganancia está cobrada", () => {
    const c = carteraTrabajador([prestamo("a", "Ana", "2026-11-01", 120_000)], HOY);
    expect(c.filas[0]).toMatchObject({ saldo: 0, proximaCuota: null });
    expect(c.gananciaCobrada).toBe(10_000);
  });

  it("R-16: con el mismo atraso, ordena por la próxima cuota y luego por nombre", () => {
    const c = carteraTrabajador(
      [prestamo("z", "Zoila", "2026-12-08"), prestamo("c", "Carlos", "2026-12-08")],
      HOY,
    );
    expect(c.filas.map((f) => f.cliente.nombre)).toEqual(["Carlos", "Zoila"]);
  });
});

// Probador T-24: un préstamo renovado con su interés sin pagar arrastrado.
describe("R-16 · T-24: cartera con un préstamo renovado con arrastre", () => {
  it("R-15: su ganancia es la del ciclo con el arrastre (45.000) y la cobrada su parte del abono", () => {
    // Ciclo 2 de 300.000 al 20 % (dueño 10 %): 360.000 en 4 cuotas; 30.000 + 15.000 arrastrados.
    const p: PrestamoTrabajador = {
      id: "r",
      clienteId: "c",
      cliente: { nombre: "Ana", telefono: "3000000000", barrio: "Centro" },
      interesTrabajador: 45_000,
      cuotas: ["2026-12-17", "2026-12-24", "2026-12-31", "2027-01-07"].map((vence, i) => ({
        numero: i + 1,
        vence,
        valor: 90_000,
      })),
      abonos: [{ valor: 180_000, fecha: "2026-12-10" }],
    };
    const c = carteraTrabajador([p], HOY);
    expect(c.ganancia).toBe(45_000);
    // Del dueño floor(180.000 × 315.000 / 360.000) = 157.500; del trabajador 22.500.
    expect(c.gananciaCobrada).toBe(22_500);
    expect(c.porCobrar).toBe(180_000);
  });
});
