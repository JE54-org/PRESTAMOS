// R-01, R-04, R-05 (T-07d): lógica pura de la ficha del cliente.
import { describe, expect, it } from "vitest";
import {
  esIdCliente,
  leerDueno,
  ordenarPrestamos,
  prestamoDeFicha,
  saldoDelCliente,
  textoEstado,
  textoConfirmarCambioDueno,
  textoTrabajadorInactivo,
  type PrestamoDelCliente,
} from "./ficha-cliente";

const ID = "00000000-0000-4000-9000-000000000d01";

// 300.000 al 10 % a 1 mes en 4 cuotas semanales de 82.500 (total 330.000), desembolso 1 de diciembre.
function prestamo(extra: Partial<PrestamoDelCliente> = {}): PrestamoDelCliente {
  return {
    id: ID,
    ciclo: 1,
    estado: "activo",
    capital: 300_000,
    total: 330_000,
    meses: 1,
    frecuencia: "semanal",
    tasa: 1000,
    desembolso: "2026-12-01",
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

describe("T-07d: esIdCliente", () => {
  it("R-01: acepta un uuid y rechaza lo demás sin preguntarle a la base", () => {
    expect(esIdCliente(ID)).toBe(true);
    expect(esIdCliente("")).toBe(false);
    expect(esIdCliente("123")).toBe(false);
    expect(esIdCliente(`${ID} `)).toBe(false);
    expect(esIdCliente(`${ID}x`)).toBe(false);
    expect(esIdCliente("nuevo")).toBe(false);
    expect(esIdCliente("' or 1=1 --")).toBe(false);
  });
});

describe("T-07d: prestamoDeFicha", () => {
  it("R-04: sin abonos debe todo, al día antes del primer vencimiento, con la próxima cuota", () => {
    const p = prestamoDeFicha(prestamo(), "2026-12-05");
    expect(p).toMatchObject({
      saldo: 330_000,
      total: 330_000,
      vencido: 0,
      diasAtraso: 0,
      proxima: { vence: "2026-12-08", falta: 82_500 },
      puedeAbonar: true,
      puedeRenovar: true,
      trabajador: null,
    });
    expect(textoEstado(p)).toBe("Al día");
  });

  it("R-05: con una cuota vencida sin pagar marca la mora con sus días", () => {
    const p = prestamoDeFicha(prestamo(), "2026-12-11");
    expect(p.vencido).toBe(82_500);
    expect(p.diasAtraso).toBe(3);
    expect(p.proxima).toEqual({ vence: "2026-12-08", falta: 82_500 });
    expect(textoEstado(p)).toBe("En mora · 3 días");
  });

  it("R-05: un día de mora se dice en singular", () => {
    expect(textoEstado(prestamoDeFicha(prestamo(), "2026-12-09"))).toBe("En mora · 1 día");
  });

  it("R-04: un abono parcial baja el saldo y la próxima cuota muestra lo que falta de ella", () => {
    const p = prestamoDeFicha(
      prestamo({ abonos: [{ valor: 100_000, fecha: "2026-12-08" }] }),
      "2026-12-10",
    );
    expect(p.saldo).toBe(230_000);
    expect(p.vencido).toBe(0);
    expect(p.proxima).toEqual({ vence: "2026-12-15", falta: 65_000 });
  });

  it("R-04: el saldo cuenta todos los abonos guardados, también uno de fecha posterior a hoy", () => {
    const p = prestamoDeFicha(
      prestamo({ abonos: [{ valor: 82_500, fecha: "2026-12-12" }] }),
      "2026-12-11",
    );
    expect(p.saldo).toBe(247_500);
    // La mora se mide a hoy: ese abono todavía no cubre la cuota vencida.
    expect(p.vencido).toBe(82_500);
  });

  it("R-04: un préstamo pagado no tiene saldo, próxima cuota ni atajos", () => {
    const p = prestamoDeFicha(
      prestamo({ estado: "pagado", abonos: [{ valor: 330_000, fecha: "2026-12-10" }] }),
      "2026-12-30",
    );
    expect(p).toMatchObject({
      saldo: 0,
      vencido: 0,
      proxima: null,
      puedeAbonar: false,
      puedeRenovar: false,
    });
    expect(textoEstado(p)).toBe("Pagado");
  });

  it("R-04: un préstamo anulado no cuenta saldo ni mora aunque tenga cuotas vencidas", () => {
    const p = prestamoDeFicha(prestamo({ estado: "anulado" }), "2027-02-01");
    expect(p).toMatchObject({
      saldo: 0,
      vencido: 0,
      diasAtraso: 0,
      proxima: null,
      puedeAbonar: false,
      puedeRenovar: false,
      total: 330_000,
    });
    expect(textoEstado(p)).toBe("Anulado");
  });

  it("R-04: un activo sin saldo (dato raro) no ofrece abonar ni renovar", () => {
    const p = prestamoDeFicha(
      prestamo({ abonos: [{ valor: 330_000, fecha: "2026-12-10" }] }),
      "2026-12-11",
    );
    expect(p.puedeAbonar).toBe(false);
    expect(p.puedeRenovar).toBe(false);
    expect(textoEstado(p)).toBe("Sin saldo");
  });

  it("R-06: el préstamo de un trabajador inactivo se abona pero no se renueva (T-04)", () => {
    const inactivo = prestamoDeFicha(
      prestamo({ trabajador: { nombre: "Beto", activo: false } }),
      "2026-12-05",
    );
    expect(inactivo).toMatchObject({ trabajador: "Beto", puedeAbonar: true, puedeRenovar: false });
    const activo = prestamoDeFicha(
      prestamo({ trabajador: { nombre: "Beto", activo: true } }),
      "2026-12-05",
    );
    expect(activo.puedeRenovar).toBe(true);
  });

  it("R-03: el total y el saldo salen de las cuotas del ciclo, no del total guardado", () => {
    const p = prestamoDeFicha(prestamo({ total: 1 }), "2026-12-05");
    expect(p.total).toBe(330_000);
  });
});

describe("T-07d: ordenarPrestamos y saldoDelCliente", () => {
  const hoy = "2026-12-11";
  const activoViejo = prestamoDeFicha(prestamo({ id: "a1", desembolso: "2026-11-01" }), hoy);
  const activoNuevo = prestamoDeFicha(prestamo({ id: "a2", desembolso: "2026-12-01" }), hoy);
  const pagado = prestamoDeFicha(
    prestamo({
      id: "p1",
      estado: "pagado",
      desembolso: "2026-12-05",
      abonos: [{ valor: 330_000, fecha: "2026-12-06" }],
    }),
    hoy,
  );
  const anulado = prestamoDeFicha(
    prestamo({ id: "n1", estado: "anulado", desembolso: "2026-12-10" }),
    hoy,
  );

  it("R-01: activos primero, luego pagados y anulados; el más reciente primero en cada grupo", () => {
    const orden = ordenarPrestamos([anulado, pagado, activoViejo, activoNuevo]).map((p) => p.id);
    expect(orden).toEqual(["a2", "a1", "p1", "n1"]);
  });

  it("R-01: no cambia la lista que recibe", () => {
    const lista = [anulado, activoViejo];
    ordenarPrestamos(lista);
    expect(lista.map((p) => p.id)).toEqual(["n1", "a1"]);
  });

  it("R-04: lo que debe el cliente suma solo los préstamos activos", () => {
    expect(saldoDelCliente([activoViejo, activoNuevo, pagado, anulado])).toBe(660_000);
    expect(saldoDelCliente([])).toBe(0);
  });
});

describe("T-07d: textoTrabajadorInactivo", () => {
  it("R-15: dice por qué no se le da un préstamo nuevo", () => {
    expect(textoTrabajadorInactivo("Beto")).toBe(
      "Beto ya no está activo: para darle un préstamo nuevo, pasa el cliente a ti o a otro trabajador en «Cambiar dueño».",
    );
  });
});

describe("T-07d (probador): bordes de la ficha", () => {
  it("R-05: la cuota que vence hoy todavía no es mora", () => {
    const p = prestamoDeFicha(prestamo(), "2026-12-08");
    expect(p.vencido).toBe(0);
    expect(p.diasAtraso).toBe(0);
    expect(p.proxima).toEqual({ vence: "2026-12-08", falta: 82_500 });
    expect(textoEstado(p)).toBe("Al día");
  });

  it("R-05: la próxima cuota es la vencida más antigua, con lo que falta de ella tras un abono parcial", () => {
    const p = prestamoDeFicha(
      prestamo({ abonos: [{ valor: 100_000, fecha: "2026-12-09" }] }),
      "2026-12-20",
    );
    // Vencidas la 1 (cubierta) y la 2 (17.500 abonados): falta 65.000 de la 2, vencida hace 5 días.
    expect(p.proxima).toEqual({ vence: "2026-12-15", falta: 65_000 });
    expect(p.vencido).toBe(65_000);
    expect(p.diasAtraso).toBe(5);
    expect(textoEstado(p)).toBe("En mora · 5 días");
  });

  it("R-04: solo falta la última cuota: es la próxima y el saldo es ella", () => {
    const p = prestamoDeFicha(
      prestamo({ abonos: [{ valor: 247_500, fecha: "2026-12-20" }] }),
      "2026-12-21",
    );
    expect(p.saldo).toBe(82_500);
    expect(p.proxima).toEqual({ vence: "2026-12-29", falta: 82_500 });
    expect(p.puedeAbonar).toBe(true);
  });

  it("R-04: un préstamo marcado pagado con faltante no ofrece Abonar ni Renovar", () => {
    const p = prestamoDeFicha(
      prestamo({ estado: "pagado", abonos: [{ valor: 300_000, fecha: "2026-12-10" }] }),
      "2026-12-30",
    );
    expect(p.saldo).toBe(30_000);
    expect(p.puedeAbonar).toBe(false);
    expect(p.puedeRenovar).toBe(false);
    expect(textoEstado(p)).toBe("Pagado");
  });

  it("R-04: lo que debe el cliente no cuenta el faltante de un préstamo pagado", () => {
    const activo = prestamoDeFicha(prestamo({ id: "a" }), "2026-12-05");
    const pagadoConFaltante = prestamoDeFicha(
      prestamo({ id: "p", estado: "pagado", abonos: [{ valor: 300_000, fecha: "2026-12-10" }] }),
      "2026-12-05",
    );
    expect(pagadoConFaltante.saldo).toBe(30_000);
    expect(saldoDelCliente([activo, pagadoConFaltante])).toBe(330_000);
  });

  it("R-06: un préstamo renovado muestra el ciclo y el desembolso de la renovación", () => {
    const p = prestamoDeFicha(prestamo({ ciclo: 3, desembolso: "2026-12-01" }), "2026-12-05");
    expect(p).toMatchObject({ ciclo: 3, desembolso: "2026-12-01", saldo: 330_000 });
  });

  it("R-01: con el mismo desembolso y estado conserva el orden de llegada", () => {
    const a = prestamoDeFicha(prestamo({ id: "a" }), "2026-12-05");
    const b = prestamoDeFicha(prestamo({ id: "b" }), "2026-12-05");
    expect(ordenarPrestamos([a, b]).map((p) => p.id)).toEqual(["a", "b"]);
    expect(ordenarPrestamos([b, a]).map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("R-01: dentro de los pagados también va primero el más reciente, y un activo viejo va antes", () => {
    const pagado = (id: string, desembolso: string) =>
      prestamoDeFicha(
        prestamo({
          id,
          estado: "pagado",
          desembolso,
          abonos: [{ valor: 330_000, fecha: "2026-12-30" }],
        }),
        "2027-01-05",
      );
    const activoViejo = prestamoDeFicha(
      prestamo({ id: "a", desembolso: "2025-01-01" }),
      "2027-01-05",
    );
    const orden = ordenarPrestamos([
      pagado("p-viejo", "2026-01-01"),
      pagado("p-nuevo", "2026-11-01"),
      activoViejo,
    ]).map((p) => p.id);
    expect(orden).toEqual(["a", "p-nuevo", "p-viejo"]);
  });

  it("R-01: un uuid sin guiones o con un bloque corto no es un id de cliente", () => {
    expect(esIdCliente("00000000000040009000000000000d01")).toBe(false);
    expect(esIdCliente("00000000-0000-4000-9000-00000000d01")).toBe(false);
    expect(esIdCliente("g0000000-0000-4000-9000-000000000d01")).toBe(false);
  });
});

describe("T-25: leerDueno", () => {
  it('R-15: "" o null es el dueño; un uuid es un trabajador', () => {
    expect(leerDueno("")).toEqual({ ok: true, trabajadorId: null });
    expect(leerDueno(null)).toEqual({ ok: true, trabajadorId: null });
    expect(leerDueno(ID)).toEqual({ ok: true, trabajadorId: ID });
  });

  it("R-01: cualquier otra cosa no sirve", () => {
    for (const malo of [
      undefined,
      42,
      "nada",
      ` ${ID}`,
      ID.toUpperCase(),
      { id: ID },
      [ID],
      "null",
    ]) {
      expect(leerDueno(malo)).toEqual({ ok: false });
    }
  });
});

describe("T-25: textoConfirmarCambioDueno", () => {
  it("R-15: dice de quién a quién y que los préstamos que ya tiene no cambian", () => {
    const { cambio, aviso } = textoConfirmarCambioDueno("Ana Prueba", "Beto", null);
    expect(cambio).toBe("Ana Prueba pasa de Beto a ti.");
    expect(aviso).toContain("Los préstamos que ya tiene no cambian");
    expect(aviso).toContain("lo que ya se le pagó a cada trabajador");
    expect(aviso).toMatch(/Solo los préstamos nuevos serán de ti\.$/);
  });

  it("R-15: de ti a un trabajador, y entre trabajadores", () => {
    expect(textoConfirmarCambioDueno("Ana", null, "Caro").cambio).toBe("Ana pasa de ti a Caro.");
    const entre = textoConfirmarCambioDueno("Ana", "Beto", "Caro");
    expect(entre.cambio).toBe("Ana pasa de Beto a Caro.");
    expect(entre.aviso).toMatch(/serán de Caro\.$/);
  });
});
