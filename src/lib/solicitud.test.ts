// R-16: solicitudes de crédito del trabajador y su aprobación (T-14a).
import { describe, expect, it } from "vitest";
import {
  CLIENTE_NUEVO,
  leerFormularioSolicitud,
  validarAprobacion,
  validarMotivo,
  validarSolicitud,
  type FormularioSolicitud,
} from "./solicitud";
import { MENSAJE_DESEMBOLSO_VIEJO } from "./nuevo-prestamo";

const HOY = "2026-12-10";
const ID_CLIENTE = "00000000-0000-4000-8000-000000000001";
const ID_TRABAJADOR = "00000000-0000-4000-b000-000000000001";

function solicitud(cambios: Partial<FormularioSolicitud> = {}): FormularioSolicitud {
  return {
    cliente: ID_CLIENTE,
    cedula: "",
    nombre: "",
    telefono: "",
    direccion: "",
    barrio: "",
    monto: "100.000",
    meses: "1",
    frecuencia: "mensual",
    tasa: "20",
    nota: "",
    ...cambios,
  };
}

const NUEVO = {
  cliente: CLIENTE_NUEVO,
  cedula: "1.053.456.789",
  nombre: "  Ana   Pérez ",
  telefono: "300 123 4567",
  direccion: "Calle 10 # 4-20",
  barrio: "Centro",
};

describe("R-16: validarSolicitud", () => {
  it("R-16: para un cliente del trabajador calcula el préstamo pedido al 20 %", () => {
    const r = validarSolicitud(solicitud(), HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.clienteId).toBe(ID_CLIENTE);
    expect(r.valor.clienteNuevo).toBeNull();
    expect(r.valor.datos).toEqual({
      capital: 100_000,
      meses: 1,
      frecuencia: "mensual",
      tasa: 2000,
    });
    expect(r.valor.calculo.total).toBe(120_000);
    expect(r.valor.nota).toBeNull();
  });

  it("R-16: para un cliente nuevo valida y limpia sus datos", () => {
    const r = validarSolicitud(solicitud(NUEVO), HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.clienteId).toBeNull();
    expect(r.valor.clienteNuevo).toEqual({
      cedula: "1053456789",
      nombre: "Ana Pérez",
      telefono: "3001234567",
      direccion: "Calle 10 # 4-20",
      barrio: "Centro",
    });
  });

  it("R-16: un cliente nuevo sin datos devuelve el error de cada campo", () => {
    const r = validarSolicitud(solicitud({ cliente: CLIENTE_NUEVO }), HOY);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errores).sort()).toEqual(
      ["barrio", "cedula", "direccion", "nombre", "telefono"].sort(),
    );
  });

  it("R-16: sin elegir cliente pide elegirlo", () => {
    const r = validarSolicitud(solicitud({ cliente: "" }), HOY);
    expect(r).toEqual({
      ok: false,
      errores: { cliente: "Elige el cliente o marca que es nuevo." },
    });
  });

  it("R-16: un id de cliente mal formado no se acepta", () => {
    const r = validarSolicitud(solicitud({ cliente: "1; drop table clientes" }), HOY);
    expect(r.ok).toBe(false);
  });

  it("R-16: junta los errores del préstamo y del cliente a la vez", () => {
    const r = validarSolicitud(
      solicitud({ cliente: "", monto: "", meses: "13", frecuencia: "diaria", tasa: "" }),
      HOY,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errores).sort()).toEqual(
      ["cliente", "frecuencia", "meses", "monto", "tasa"].sort(),
    );
  });

  it("R-16: el monto respeta el máximo de un préstamo", () => {
    const r = validarSolicitud(solicitud({ monto: "20.000.000" }), HOY);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores.monto).toBeDefined();
  });

  it("R-16: guarda la nota limpia y rechaza una nota muy larga", () => {
    const con = validarSolicitud(solicitud({ nota: "  paga   los viernes " }), HOY);
    expect(con.ok && con.valor.nota).toBe("paga los viernes");
    const larga = validarSolicitud(solicitud({ nota: "a".repeat(301) }), HOY);
    expect(larga.ok).toBe(false);
    if (larga.ok) return;
    expect(larga.errores.nota).toBe("La nota tiene máximo 300 letras.");
  });
});

describe("R-16: leerFormularioSolicitud", () => {
  it("R-16: lee los campos y deja vacío lo que falta o no es texto", () => {
    const f = new FormData();
    f.set("cliente", CLIENTE_NUEVO);
    f.set("monto", "500.000");
    f.set("nota", new Blob(["x"]));
    const leido = leerFormularioSolicitud(f);
    expect(leido.cliente).toBe(CLIENTE_NUEVO);
    expect(leido.monto).toBe("500.000");
    expect(leido.nota).toBe("");
    expect(leido.cedula).toBe("");
  });
});

describe("R-16: validarAprobacion", () => {
  const aprobacion = {
    monto: "100.000",
    meses: "1",
    frecuencia: "mensual",
    tasa: "20",
    tasaDueno: "10",
    desembolso: HOY,
    trabajador: ID_TRABAJADOR,
  };

  it("R-16: el préstamo nace el día de la transferencia y de ahí salen las cuotas", () => {
    const r = validarAprobacion(aprobacion, HOY, "2026-12-08");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.desembolso).toBe(HOY);
    expect(r.valor.cuotas).toEqual([{ numero: 1, vence: "2027-01-10", valor: 120_000 }]);
    expect(r.valor.trabajadorId).toBe(ID_TRABAJADOR);
    expect(r.valor.tasaDueno).toBe(1000);
    expect(r.valor.interesDueno).toBe(10_000);
  });

  it("R-16 (T-29): aprobar 300.000 a 1,5 meses quincenal al 20 %: 3 cuotas, 45.000 del dueño", () => {
    const r = validarAprobacion(
      { ...aprobacion, monto: "300.000", meses: "1.5", frecuencia: "quincenal" },
      HOY,
      HOY,
    );
    expect(r.ok && r.valor.calculo.total).toBe(390_000);
    expect(r.ok && r.valor.cuotas.map((c) => c.vence)).toEqual([
      "2026-12-25",
      "2027-01-09",
      "2027-01-24",
    ]);
    expect(r.ok && r.valor.interesDueno).toBe(45_000);
  });

  it("R-03: una quincenal aprobada hoy vence cada 15 días desde hoy", () => {
    const r = validarAprobacion({ ...aprobacion, frecuencia: "quincenal" }, HOY, HOY);
    expect(r.ok && r.valor.cuotas.map((c) => c.vence)).toEqual(["2026-12-25", "2027-01-09"]);
  });

  it("R-16: la transferencia no puede ser antes del día de la solicitud", () => {
    const r = validarAprobacion({ ...aprobacion, desembolso: "2026-12-07" }, HOY, "2026-12-08");
    expect(r).toEqual({
      ok: false,
      errores: { desembolso: "La transferencia no puede ser antes del día de la solicitud." },
    });
  });

  it("R-16: la transferencia el mismo día de la solicitud sí se acepta", () => {
    expect(
      validarAprobacion({ ...aprobacion, desembolso: "2026-12-08" }, HOY, "2026-12-08").ok,
    ).toBe(true);
  });

  it("R-16: la transferencia no puede ser futura", () => {
    const r = validarAprobacion({ ...aprobacion, desembolso: "2026-12-11" }, HOY, HOY);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores.desembolso).toBe("El desembolso no puede ser después de hoy.");
  });

  it("R-15: la tasa del dueño no puede pasar la del cliente", () => {
    const r = validarAprobacion({ ...aprobacion, tasaDueno: "25" }, HOY, HOY);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errores.tasaDueno).toBeDefined();
  });

  it("R-16: sin trabajador no se aprueba (el préstamo quedaría como del dueño)", () => {
    const r = validarAprobacion({ ...aprobacion, trabajador: "" }, HOY, HOY);
    expect(r).toEqual({
      ok: false,
      errores: { trabajador: "Falta el trabajador de la solicitud." },
    });
  });
});

describe("R-16: validarMotivo", () => {
  it("R-16: el motivo es obligatorio", () => {
    expect(validarMotivo("   ")).toEqual({
      ok: false,
      error: "Escribe por qué rechazas la solicitud.",
    });
  });

  it("R-16: limpia los espacios del motivo", () => {
    expect(validarMotivo("  ya debe   mucho ")).toEqual({ ok: true, valor: "ya debe mucho" });
  });

  it("R-16: el motivo tiene máximo 300 letras", () => {
    expect(validarMotivo("a".repeat(300)).ok).toBe(true);
    expect(validarMotivo("a".repeat(301)).ok).toBe(false);
  });
});

describe("R-16 · R-03: límite de 12 meses al aprobar una solicitud vieja (probador T-27)", () => {
  const aprobacion = {
    monto: "100.000",
    meses: "1",
    frecuencia: "mensual",
    tasa: "20",
    tasaDueno: "10",
    trabajador: ID_TRABAJADOR,
  };

  it("R-03: una solicitud de hace 13 meses no se aprueba con la transferencia de ese día", () => {
    const r = validarAprobacion({ ...aprobacion, desembolso: "2025-11-10" }, HOY, "2025-11-10");
    expect(r).toEqual({ ok: false, errores: { desembolso: MENSAJE_DESEMBOLSO_VIEJO } });
  });

  it("R-03: sí se aprueba con la transferencia de hace 12 meses justos", () => {
    expect(
      validarAprobacion({ ...aprobacion, desembolso: "2025-12-10" }, HOY, "2025-11-10").ok,
    ).toBe(true);
  });
});

describe("R-16 (T-29): solicitudes en medios meses", () => {
  it("el trabajador pide 1,5 meses quincenal: 3 cuotas", () => {
    const r = validarSolicitud(
      solicitud({ monto: "300.000", meses: "1.5", frecuencia: "quincenal" }),
      HOY,
    );
    expect(r.ok && r.valor.datos.meses).toBe(1.5);
  });

  it("1,5 meses con cuota mensual no se puede pedir", () => {
    const r = validarSolicitud(solicitud({ meses: "1.5", frecuencia: "mensual" }), HOY);
    expect(!r.ok && r.errores.meses).toMatch(/Con cuota mensual el plazo va en meses enteros/);
  });
});

describe("R-16 (probador T-29): bordes del plazo de la solicitud", () => {
  it.each(["0.5", "12.5", "1.49", "1.25"])("no se puede pedir %s meses", (meses) => {
    const r = validarSolicitud(solicitud({ meses, frecuencia: "semanal" }), HOY);
    expect(!r.ok && r.errores.meses).toBe(
      "El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).",
    );
  });

  it("aprobar 1,5 meses con cuota mensual es error del plazo", () => {
    const aprobacion = {
      monto: "100.000",
      meses: "1.5",
      frecuencia: "mensual",
      tasa: "20",
      tasaDueno: "10",
      desembolso: HOY,
      trabajador: ID_TRABAJADOR,
    };
    const r = validarAprobacion(aprobacion, HOY, HOY);
    expect(validarAprobacion({ ...aprobacion, frecuencia: "quincenal" }, HOY, HOY).ok).toBe(true);
    expect(!r.ok && r.errores.meses).toMatch(/Con cuota mensual el plazo va en meses enteros/);
  });
});
