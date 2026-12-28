// T-32 · R-16: reglas de los cambios que pide el trabajador (renovar, corregir datos, anular un pago).
import { describe, expect, it } from "vitest";
import {
  avisoAnulacion,
  avisoDatos,
  avisoRenovacion,
  cambiosDeDatos,
  esOrigen,
  fueCancelada,
  leerNota,
  MOTIVO_CANCELADA,
  textoAnularEnCaja,
  validarCorreccion,
  validarPedidoRenovacion,
} from "./cambio-trabajador";
import type { DatosCliente } from "./cliente";
import { TEXTO_MAXIMO } from "./solicitud";

const ANA: DatosCliente = {
  cedula: "1053456789",
  nombre: "Ana Prueba",
  telefono: "3001112233",
  direccion: "Calle 1 # 2-3",
  barrio: "Centro",
};

describe("T-32 · R-06, R-16: validarPedidoRenovacion", () => {
  const entrada = {
    prestamo: "00000000-0000-4000-d000-0000000e0001",
    entregado: "100.000",
    fecha: "2026-12-20",
    meses: "1",
    frecuencia: "semanal",
    tasa: "20",
    tasaDueno: "",
  };
  const prestamo = {
    saldo: 270_000,
    hoy: "2026-12-24",
    limite: { desde: "2026-12-10", motivo: "abono" as const },
  };

  it("acepta lo pedido, suma el saldo y nunca lleva una tasa del dueño", () => {
    const r = validarPedidoRenovacion(
      { ...entrada, tasaDueno: "5" },
      "  Lo pidió el sábado ",
      prestamo,
    );
    expect(r).toMatchObject({
      ok: true,
      valor: {
        nota: "Lo pidió el sábado",
        renovacion: {
          entregado: 100_000,
          prestamo: { desembolso: "2026-12-20", tasaDueno: null, calculo: { capital: 370_000 } },
        },
      },
    });
  });

  it("junta los errores de la renovación y de la nota", () => {
    const r = validarPedidoRenovacion(
      { ...entrada, fecha: "2026-12-09" },
      "x".repeat(TEXTO_MAXIMO + 1),
      prestamo,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.fecha).toContain("antes del último abono");
      expect(r.errores.nota).toContain("máximo");
    }
  });

  it("no acepta una fecha después de hoy", () => {
    const r = validarPedidoRenovacion({ ...entrada, fecha: "2026-12-25" }, "", prestamo);
    expect(r).toMatchObject({ ok: false, errores: { fecha: expect.any(String) } });
  });
});

describe("T-32 · R-01, R-16: validarCorreccion y cambiosDeDatos", () => {
  it("acepta un cambio y limpia lo escrito (cédula con puntos)", () => {
    const r = validarCorreccion({ ...ANA, cedula: "1.053.456.780" }, "", ANA);
    expect(r).toEqual({
      ok: true,
      valor: { datos: { ...ANA, cedula: "1053456780" }, nota: null },
    });
  });

  it("sin ningún cambio no se pide nada", () => {
    expect(validarCorreccion({ ...ANA, cedula: "1.053.456.789" }, "", ANA)).toEqual({
      ok: false,
      errores: {},
      mensaje: "No cambiaste ningún dato del cliente.",
    });
  });

  it("usa las reglas del alta y revisa la nota", () => {
    const r = validarCorreccion({ ...ANA, nombre: "" }, "x".repeat(TEXTO_MAXIMO + 1), ANA);
    expect(r).toMatchObject({
      ok: false,
      errores: { nombre: expect.any(String), nota: expect.any(String) },
    });
  });

  it("muestra solo lo que cambia, como se lee en pantalla", () => {
    const cambios = cambiosDeDatos(ANA, { ...ANA, cedula: "1053456780", barrio: "Chipre" });
    expect(cambios).toEqual([
      { campo: "cedula", antes: "1.053.456.789", despues: "1.053.456.780" },
      { campo: "barrio", antes: "Centro", despues: "Chipre" },
    ]);
  });
});

describe("T-32 · R-16: por qué no se puede aprobar", () => {
  const bien = {
    estado: "activo",
    ciclo: 2,
    saldo: 270_000,
    trabajadorActivo: true,
    pagosPorAprobar: 0,
    anulacionesPorResponder: 0,
  };

  it("una renovación que se puede aprobar no tiene aviso", () => {
    expect(avisoRenovacion(2, bien)).toBeNull();
  });

  it.each([
    ["préstamo pagado", { estado: "pagado" }],
    ["sin saldo", { saldo: 0 }],
    ["ya renovado", { ciclo: 3 }],
    ["trabajador inactivo", { trabajadorActivo: false }],
  ])("renovación imposible (%s): solo se rechaza", (_caso, cambio) => {
    expect(avisoRenovacion(2, { ...bien, ...cambio })?.rechazar).toBe(true);
  });

  it.each([
    ["pagos por aprobar", { pagosPorAprobar: 1 }],
    ["una anulación por responder", { anulacionesPorResponder: 1 }],
  ])("con %s la renovación espera, pero no hay que rechazarla", (_caso, cambio) => {
    expect(avisoRenovacion(2, { ...bien, ...cambio })?.rechazar).toBe(false);
  });

  it("datos: cliente ajeno, datos que cambiaron o cédula repetida solo se rechazan", () => {
    const base = { esSuyo: true, antes: ANA, ahora: ANA, cedulaRepetida: false };
    expect(avisoDatos(base)).toBeNull();
    expect(avisoDatos({ ...base, esSuyo: false })?.texto).toContain("ya no es de ese trabajador");
    expect(avisoDatos({ ...base, ahora: { ...ANA, barrio: "Chipre" } })?.texto).toContain(
      "cambiaron después",
    );
    expect(avisoDatos({ ...base, cedulaRepetida: true })).toMatchObject({ rechazar: true });
  });

  it("anulación: pago ya anulado, préstamo anulado o renovado solo se rechazan", () => {
    const base = { existe: true, estadoPrestamo: "activo", ciclo: 1 };
    expect(avisoAnulacion(1, base)).toBeNull();
    expect(avisoAnulacion(1, { ...base, estadoPrestamo: "pagado" })).toBeNull();
    expect(avisoAnulacion(1, { ...base, existe: false })?.rechazar).toBe(true);
    expect(avisoAnulacion(1, { ...base, estadoPrestamo: "anulado" })?.rechazar).toBe(true);
    expect(avisoAnulacion(1, { ...base, ciclo: 2 })?.rechazar).toBe(true);
  });
});

describe("T-32 · R-14: anular un pago y la caja", () => {
  it("solo sale dinero si el pago contó en la caja, y sin leerla no afirma nada", () => {
    expect(textoAnularEnCaja({ inicio: "2026-12-01" }, "2026-12-01")).toContain("sale de la caja");
    expect(textoAnularEnCaja({ inicio: "2026-12-02" }, "2026-12-01")).toContain("no cambia");
    expect(textoAnularEnCaja({ inicio: null }, "2026-12-01")).toContain("no cambia");
    expect(textoAnularEnCaja(null, "2026-12-01")).toBeNull();
  });
});

describe("T-32 · R-16: notas, orígenes y canceladas", () => {
  it("la nota vacía es null", () => {
    expect(leerNota("  ")).toEqual({ ok: true, valor: null });
  });
  it("solo acepta los orígenes conocidos", () => {
    expect(["credito", "pago", "cambio"].every(esOrigen)).toBe(true);
    expect(esOrigen("prestamo")).toBe(false);
  });
  it("cancelada es la rechazada con el motivo que pone la base", () => {
    expect(fueCancelada(MOTIVO_CANCELADA)).toBe(true);
    expect(fueCancelada("No")).toBe(false);
    expect(fueCancelada(null)).toBe(false);
  });
});
