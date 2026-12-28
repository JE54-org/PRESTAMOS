// R-16, R-04 (T-14b): pagos que registra el trabajador y que el dueño aprueba. Lógica pura: tope con
// pendientes, validación del formulario, aviso cuando el préstamo cambió, cuadre y texto de la franja.
import { describe, expect, it } from "vitest";
import {
  avisoDelCobro,
  cuadresPorTrabajador,
  leerFormularioCobro,
  opcionesDeCobro,
  textoPendientes,
  topeDelCobro,
  validarCobro,
  validarMotivoCobro,
  type FormularioCobro,
} from "./cobro-trabajador";
import { formatearPesos } from "./prestamo";

const PRESTAMO = "00000000-0000-4000-d000-0000000e0001";
const HOY = "2026-12-22";

function formulario(cambios: Partial<FormularioCobro> = {}): FormularioCobro {
  return { prestamo: PRESTAMO, monto: "50.000", fecha: HOY, nota: "", ...cambios };
}

describe("topeDelCobro", () => {
  it("R-16: es el saldo menos lo pendiente", () => {
    expect(topeDelCobro(120000, 50000)).toBe(70000);
    expect(topeDelCobro(120000, 0)).toBe(120000);
  });

  it("R-16: nunca es negativo (si el dueño abonó directo y lo pendiente ya pasa del saldo)", () => {
    expect(topeDelCobro(50000, 60000)).toBe(0);
  });
});

describe("opcionesDeCobro", () => {
  const base = { barrio: "Centro", desembolso: "2026-12-02", total: 120000 };

  it("R-16: da saldo, pendiente y tope de cada préstamo, por nombre del cliente", () => {
    const r = opcionesDeCobro([
      { ...base, id: "b", cliente: "Zoila", abonado: 20000, pendiente: 30000 },
      { ...base, id: "a", cliente: "Álvaro", abonado: 0, pendiente: 0 },
    ]);
    expect(r.map((o) => o.cliente)).toEqual(["Álvaro", "Zoila"]);
    expect(r[1]).toMatchObject({ saldo: 100000, pendiente: 30000, tope: 70000 });
    expect(r[0]).toMatchObject({ saldo: 120000, pendiente: 0, tope: 120000 });
  });

  it("R-16: los préstamos ya pagados no salen", () => {
    expect(
      opcionesDeCobro([{ ...base, id: "a", cliente: "Ana", abonado: 120000, pendiente: 0 }]),
    ).toEqual([]);
  });
});

describe("validarCobro", () => {
  const prestamo = { tope: 70000, desembolso: "2026-12-02", pendiente: 50000 };

  it("R-16: un pago válido da préstamo, valor entero, fecha y nota (vacía = null)", () => {
    expect(validarCobro(formulario({ monto: "$ 50.000", nota: "  " }), { hoy: HOY })).toEqual({
      ok: true,
      valor: { prestamoId: PRESTAMO, valor: 50000, fecha: HOY, nota: null },
    });
    const conNota = validarCobro(formulario({ nota: " Pagó en efectivo " }), { hoy: HOY });
    expect(conNota.ok && conNota.valor.nota).toBe("Pagó en efectivo");
  });

  it("R-16: exige el préstamo", () => {
    const r = validarCobro(formulario({ prestamo: "" }), { hoy: HOY });
    expect(r.ok ? null : r.errores.prestamo).toBe("Elige el cliente que pagó.");
  });

  it("R-04: el valor es en pesos enteros y mayor que cero", () => {
    const errorDe = (monto: string) => {
      const r = validarCobro(formulario({ monto }), { hoy: HOY });
      return r.ok ? null : r.errores.monto;
    };
    expect(errorDe("")).toBe("Escribe cuánto pagó.");
    expect(errorDe("0")).toBe("El pago debe ser mayor que cero.");
    expect(errorDe("50.000,50")).toMatch(/entero/);
  });

  it("R-16: no pasa del saldo menos lo pendiente (y el mensaje lo dice)", () => {
    const exacto = validarCobro(formulario({ monto: "70.000" }), { hoy: HOY, prestamo });
    expect(exacto.ok).toBe(true);
    const r = validarCobro(formulario({ monto: "70.001" }), { hoy: HOY, prestamo });
    expect(r.ok ? null : r.errores.monto).toBe(
      `Pasa de lo que falta por cobrar (${formatearPesos(70000)}, contando lo que está por aprobar).`,
    );
    const sinPendiente = validarCobro(formulario({ monto: "70.001" }), {
      hoy: HOY,
      prestamo: { ...prestamo, pendiente: 0 },
    });
    expect(sinPendiente.ok ? null : sinPendiente.errores.monto).toBe(
      `Pasa del saldo (${formatearPesos(70000)}).`,
    );
  });

  it("R-16: la fecha no es futura ni antes del desembolso", () => {
    const errorDe = (fecha: string) => {
      const r = validarCobro(formulario({ fecha }), { hoy: HOY, prestamo });
      return r.ok ? null : r.errores.fecha;
    };
    expect(errorDe("")).toBe("Escribe la fecha del pago.");
    expect(errorDe("2026-12-23")).toBe("La fecha del pago no puede ser después de hoy.");
    expect(errorDe("2026-12-01")).toBe("La fecha del pago no puede ser antes del desembolso.");
    expect(errorDe("2026-12-02")).toBeNull();
    expect(errorDe(HOY)).toBeNull();
  });

  it("R-16: la nota tiene máximo 300 letras", () => {
    const r = validarCobro(formulario({ nota: "a".repeat(301) }), { hoy: HOY });
    expect(r.ok ? null : r.errores.nota).toBe("La nota tiene máximo 300 letras.");
    expect(validarCobro(formulario({ nota: "a".repeat(300) }), { hoy: HOY }).ok).toBe(true);
  });
});

describe("leerFormularioCobro", () => {
  it("lee los cuatro campos (lo que falta queda vacío)", () => {
    const f = new FormData();
    f.set("prestamo", PRESTAMO);
    f.set("monto", "1.000");
    expect(leerFormularioCobro(f)).toEqual({
      prestamo: PRESTAMO,
      monto: "1.000",
      fecha: "",
      nota: "",
    });
  });
});

describe("validarMotivoCobro", () => {
  it("R-16: el motivo es obligatorio y de máximo 300 letras", () => {
    expect(validarMotivoCobro("  ")).toEqual({
      ok: false,
      error: "Escribe por qué rechazas el pago.",
    });
    expect(validarMotivoCobro("a".repeat(301)).ok).toBe(false);
    expect(validarMotivoCobro("  Fueron 60.000 ")).toEqual({ ok: true, valor: "Fueron 60.000" });
  });
});

describe("avisoDelCobro", () => {
  const cobro = { valor: 60000, ciclo: 1 };

  it("R-16: sin cambios en el préstamo se puede aprobar", () => {
    expect(avisoDelCobro(cobro, { estado: "activo", ciclo: 1, saldo: 60000 })).toBeNull();
  });

  it("R-16: avisa si el préstamo ya no está activo, se renovó o su saldo es menor", () => {
    expect(avisoDelCobro(cobro, { estado: "pagado", ciclo: 1, saldo: 0 })).toMatch(
      /ya no está activo/,
    );
    expect(avisoDelCobro(cobro, { estado: "activo", ciclo: 2, saldo: 200000 })).toMatch(
      /se renovó/,
    );
    expect(avisoDelCobro(cobro, { estado: "activo", ciclo: 1, saldo: 50000 })).toBe(
      `El saldo del préstamo ahora es ${formatearPesos(50000)}, menos que este pago: no se puede aprobar.`,
    );
  });
});

describe("cuadresPorTrabajador", () => {
  it("R-16: cobrado = aprobado + pendiente; lo rechazado va aparte", () => {
    const cuadres = cuadresPorTrabajador([
      { trabajadorId: "pedro", estado: "aprobado", anulado: false, cantidad: 1, valor: 50000 },
      { trabajadorId: "pedro", estado: "pendiente", anulado: false, cantidad: 2, valor: 70000 },
      { trabajadorId: "pedro", estado: "rechazado", anulado: false, cantidad: 1, valor: 70000 },
      { trabajadorId: "luisa", estado: "pendiente", anulado: false, cantidad: 1, valor: 30000 },
    ]);
    expect(cuadres.get("pedro")).toEqual({
      cobrado: 120000,
      aprobado: 50000,
      pendiente: 70000,
      rechazado: 70000,
      anulado: 0,
      cantidad: { aprobado: 1, pendiente: 2, rechazado: 1, anulado: 0 },
    });
    expect(cuadres.get("luisa")).toMatchObject({ cobrado: 30000, aprobado: 0, pendiente: 30000 });
    expect(cuadres.has("nadie")).toBe(false);
  });

  it("T-32 · R-16: un pago aprobado y después anulado va aparte: ni aprobado ni cobrado", () => {
    const cuadre = cuadresPorTrabajador([
      { trabajadorId: "pedro", estado: "aprobado", anulado: false, cantidad: 1, valor: 50000 },
      { trabajadorId: "pedro", estado: "aprobado", anulado: true, cantidad: 2, valor: 30000 },
    ]).get("pedro");
    expect(cuadre).toMatchObject({ cobrado: 50000, aprobado: 50000, anulado: 30000 });
    expect(cuadre?.cantidad).toEqual({ aprobado: 1, pendiente: 0, rechazado: 0, anulado: 2 });
  });

  it("no comparte el objeto vacío entre trabajadores", () => {
    const cuadres = cuadresPorTrabajador([
      { trabajadorId: "a", estado: "aprobado", anulado: false, cantidad: 1, valor: 1 },
      { trabajadorId: "b", estado: "aprobado", anulado: false, cantidad: 1, valor: 2 },
    ]);
    expect(cuadres.get("a")?.cantidad.aprobado).toBe(1);
    expect(cuadres.get("b")?.aprobado).toBe(2);
  });
});

describe("textoPendientes", () => {
  it("R-16: sin pendientes no hay aviso", () => {
    expect(textoPendientes(0, 0, 0)).toBeNull();
  });

  it("R-16: cuenta las solicitudes (mismo texto de T-14a) y los pagos", () => {
    expect(textoPendientes(1, 0, 0)).toBe("Tienes 1 solicitud de crédito por aprobar");
    expect(textoPendientes(3, 0, 0)).toBe("Tienes 3 solicitudes de crédito por aprobar");
    expect(textoPendientes(0, 1, 0)).toBe("Tienes 1 pago de trabajadores por aprobar");
    expect(textoPendientes(0, 2, 0)).toBe("Tienes 2 pagos de trabajadores por aprobar");
    expect(textoPendientes(1, 2, 0)).toBe("Tienes 1 solicitud de crédito y 2 pagos por aprobar");
  });

  it("T-32 · R-16: suma los cambios que piden los trabajadores", () => {
    expect(textoPendientes(0, 0, 1)).toBe("Tienes 1 cambio de trabajadores por aprobar");
    expect(textoPendientes(1, 2, 1)).toBe(
      "Tienes 1 solicitud de crédito, 2 pagos y 1 cambio por aprobar",
    );
    expect(textoPendientes(0, 1, 2)).toBe("Tienes 1 pago de trabajadores y 2 cambios por aprobar");
  });
});
