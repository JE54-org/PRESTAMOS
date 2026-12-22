// R-02, R-03: datos del préstamo que se crea con el cliente (T-07b).
import { describe, expect, it } from "vitest";
import {
  desembolsoMasAntiguo,
  leerFormularioPrestamo,
  MENSAJE_DESEMBOLSO_VIEJO,
  resumenDelPrestamo,
  validarPrestamo,
  type FormularioPrestamo,
} from "./nuevo-prestamo";
import {
  calcularPrestamo,
  calendarioCuotas,
  formatearPesos,
  FRECUENCIAS,
  MONTO_MAXIMO,
  PLAZO_MAXIMO,
} from "./prestamo";

const HOY = "2026-12-07";

const BUENO: FormularioPrestamo = {
  monto: "300.000",
  meses: "1",
  frecuencia: "semanal",
  tasa: "10",
  desembolso: "2026-12-01",
};

function errores(cambios: Partial<FormularioPrestamo>, hoy = HOY) {
  const r = validarPrestamo({ ...BUENO, ...cambios }, hoy);
  if (r.ok) throw new Error("se esperaba un error");
  return r.errores;
}

describe("R-02: validarPrestamo", () => {
  it("R-02 · E-01: 300.000 a 1 mes semanal al 10 % → 330.000 en 4 cuotas de 82.500", () => {
    const r = validarPrestamo(BUENO, HOY);
    expect(r).toEqual({
      ok: true,
      valor: {
        datos: { capital: 300_000, meses: 1, frecuencia: "semanal", tasa: 1000 },
        desembolso: "2026-12-01",
        calculo: {
          capital: 300_000,
          interes: 30_000,
          total: 330_000,
          numeroCuotas: 4,
          valorCuota: 82_500,
          ultimaCuota: 82_500,
        },
        cuotas: [
          { numero: 1, vence: "2026-12-08", valor: 82_500 },
          { numero: 2, vence: "2026-12-15", valor: 82_500 },
          { numero: 3, vence: "2026-12-22", valor: 82_500 },
          { numero: 4, vence: "2026-12-29", valor: 82_500 },
        ],
        // Sin trabajador el préstamo es del dueño: todo el interés es suyo (R-15).
        trabajadorId: null,
        tasaDueno: null,
        interesDueno: 30_000,
      },
    });
  });

  it("R-02 · E-01: 1.000.000 a 3 meses semanal → 12 cuotas de 108.400, la última de 107.600", () => {
    const r = validarPrestamo({ ...BUENO, monto: "$ 1.000.000", meses: "3" }, HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.calculo).toMatchObject({
      total: 1_300_000,
      numeroCuotas: 12,
      valorCuota: 108_400,
    });
    expect(r.valor.cuotas.at(-1)).toEqual({ numero: 12, vence: "2027-02-23", valor: 107_600 });
  });

  it("R-02: la tasa se puede cambiar (7,5 %) y con espacios alrededor", () => {
    const r = validarPrestamo({ ...BUENO, tasa: " 7,5 ", meses: " 2 " }, HOY);
    expect(r.ok && r.valor.datos).toEqual({
      capital: 300_000,
      meses: 2,
      frecuencia: "semanal",
      tasa: 750,
    });
  });

  it("R-02: el desembolso puede ser hoy", () => {
    expect(validarPrestamo({ ...BUENO, desembolso: HOY }, HOY).ok).toBe(true);
  });

  it("R-02: monto vacío, en cero, con centavos o sobre el máximo", () => {
    expect(errores({ monto: "  " })).toEqual({ monto: "Escribe el monto a prestar." });
    expect(errores({ monto: "0" })).toEqual({ monto: "El monto debe ser mayor que cero." });
    expect(errores({ monto: "1000.50" })).toEqual({
      monto: "El monto debe ser un número entero de pesos, sin centavos.",
    });
    expect(errores({ monto: "10.000.001" })).toEqual({
      monto: `El monto máximo es ${formatearPesos(MONTO_MAXIMO)}.`,
    });
  });

  it("R-02: un monto muy pequeño para tantas cuotas es error del monto", () => {
    const e = errores({ monto: "100", meses: "12" });
    expect(Object.keys(e)).toEqual(["monto"]);
    expect(e.monto).toMatch(/demasiado pequeño/);
  });

  it("R-02: plazo fuera de 1 a 12 meses o que no es de meses enteros o medios meses", () => {
    for (const meses of ["0", "13", "", "2.25", "0.5", "12.5", "abc", "-1", "100"]) {
      expect(errores({ meses })).toEqual({
        meses: "El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).",
      });
    }
    expect(validarPrestamo({ ...BUENO, meses: "12" }, HOY).ok).toBe(true);
  });

  it("R-02 (T-29): acepta medios meses ('1.5' o '1,5') con pago semanal o quincenal", () => {
    for (const meses of ["1.5", "1,5"]) {
      const r = validarPrestamo(
        { ...BUENO, monto: "1.000.000", meses, frecuencia: "semanal", tasa: "10" },
        HOY,
      );
      expect(r.ok && r.valor.datos.meses).toBe(1.5);
      expect(r.ok && r.valor.calculo.total).toBe(1_150_000);
      expect(r.ok && r.valor.cuotas).toHaveLength(6);
    }
    const q = validarPrestamo(
      { ...BUENO, monto: "1.000.000", meses: "1.5", frecuencia: "quincenal", tasa: "10" },
      HOY,
    );
    expect(q.ok && q.valor.calculo.numeroCuotas).toBe(3);
  });

  it("R-02 (T-29): con cuota mensual, medio mes es error del plazo con su mensaje", () => {
    expect(errores({ meses: "1.5", frecuencia: "mensual" })).toEqual({
      meses:
        "Con cuota mensual el plazo va en meses enteros: elige otro plazo o pago semanal o quincenal.",
    });
  });

  it("R-15 (T-29): el interés del dueño de 1,5 meses es proporcional", () => {
    const r = validarPrestamo(
      {
        ...BUENO,
        monto: "300.000",
        meses: "1.5",
        frecuencia: "quincenal",
        tasa: "20",
        trabajador: "00000000-0000-4000-b000-000000000291",
        tasaDueno: "10",
      },
      HOY,
    );
    expect(r.ok && r.valor.interesDueno).toBe(45_000);
    expect(r.ok && r.valor.calculo.interes).toBe(90_000);
  });

  it("R-02: frecuencia que no existe", () => {
    expect(errores({ frecuencia: "diaria" })).toEqual({
      frecuencia: "Elige la frecuencia de pago.",
    });
    expect(errores({ frecuencia: "" })).toEqual({ frecuencia: "Elige la frecuencia de pago." });
  });

  it("R-02: tasa vacía, con letras o tan alta que el cálculo pierde exactitud", () => {
    expect(errores({ tasa: "" })).toEqual({ tasa: "Escribe el interés mensual." });
    expect(errores({ tasa: "diez" }).tasa).toMatch(/porcentaje/);
    expect(errores({ tasa: "1000000000" })).toEqual({
      tasa: "La tasa es demasiado alta para calcular el préstamo.",
    });
  });

  it("R-03: desembolso vacío, que no existe o después de hoy", () => {
    expect(errores({ desembolso: "" })).toEqual({ desembolso: "Elige la fecha de desembolso." });
    expect(errores({ desembolso: "2026-02-30" })).toEqual({
      desembolso: "Elige la fecha de desembolso.",
    });
    expect(errores({ desembolso: "2026-12-08" })).toEqual({
      desembolso: "El desembolso no puede ser después de hoy.",
    });
  });

  it("R-02: devuelve todos los errores a la vez", () => {
    const e = errores({ monto: "", meses: "0", frecuencia: "x", tasa: "", desembolso: "" });
    expect(Object.keys(e).sort()).toEqual(["desembolso", "frecuencia", "meses", "monto", "tasa"]);
  });
});

describe("leerFormularioPrestamo", () => {
  it("lee los cinco campos y deja vacío lo que falta o no es texto", () => {
    const f = new FormData();
    f.set("monto", "500.000");
    f.set("frecuencia", "mensual");
    f.set("tasa", new Blob(["x"]));
    expect(leerFormularioPrestamo(f)).toEqual({
      monto: "500.000",
      meses: "",
      frecuencia: "mensual",
      tasa: "",
      desembolso: "",
      trabajador: "",
      tasaDueno: "",
    });
  });
});

describe("R-02 · R-03: bordes del préstamo nuevo (probador T-07b)", () => {
  it("R-02: el monto máximo exacto se acepta y uno negativo se rechaza", () => {
    const r = validarPrestamo({ ...BUENO, monto: "10.000.000" }, HOY);
    expect(r.ok && r.valor.datos.capital).toBe(MONTO_MAXIMO);
    expect(errores({ monto: "-300000" })).toEqual({
      monto: "El monto debe ser un número entero de pesos, sin centavos.",
    });
  });

  it("R-02: la tasa puede ser 0 % (sin interés) pero no con tres decimales", () => {
    const r = validarPrestamo({ ...BUENO, tasa: "0" }, HOY);
    expect(r.ok && r.valor.calculo).toMatchObject({ interes: 0, total: 300_000 });
    expect(Object.keys(errores({ tasa: "10,555" }))).toEqual(["tasa"]);
  });

  it("R-02: un error del motor por la tasa no se marca en el monto (y al revés)", () => {
    expect(Object.keys(errores({ tasa: "1000000000" }))).toEqual(["tasa"]);
    expect(Object.keys(errores({ monto: "10.000.001" }))).toEqual(["monto"]);
  });

  it("R-02: el plazo con cero a la izquierda o espacios es un número de meses", () => {
    const r = validarPrestamo({ ...BUENO, meses: "01" }, HOY);
    expect(r.ok && r.valor.datos.meses).toBe(1);
    expect(errores({ meses: "1 2" })).toEqual({
      meses: "El plazo es de 1 a 12 meses, en meses enteros o medios meses (p. ej. 1,5).",
    });
  });

  it("R-02: la frecuencia se compara exacta (sin mayúsculas)", () => {
    expect(errores({ frecuencia: "Semanal" })).toEqual({
      frecuencia: "Elige la frecuencia de pago.",
    });
  });

  it("R-03: el desembolso se recorta, puede ser de hace un año y no acepta otro formato", () => {
    const r = validarPrestamo({ ...BUENO, desembolso: " 2026-12-01 " }, HOY);
    expect(r.ok && r.valor.desembolso).toBe("2026-12-01");
    expect(validarPrestamo({ ...BUENO, desembolso: "2025-12-07" }, HOY).ok).toBe(true);
    for (const desembolso of ["01/12/2026", "2026-12-1", "hoy"]) {
      expect(errores({ desembolso })).toEqual({ desembolso: "Elige la fecha de desembolso." });
    }
  });

  it("R-03: 'después de hoy' funciona al cambiar de año", () => {
    expect(validarPrestamo({ ...BUENO, desembolso: "2026-12-31" }, "2026-12-31").ok).toBe(true);
    expect(errores({ desembolso: "2027-01-01" }, "2026-12-31")).toEqual({
      desembolso: "El desembolso no puede ser después de hoy.",
    });
  });

  it("R-03 (T-27): el desembolso puede ser de hace 12 meses justos, no de un día antes", () => {
    expect(MENSAJE_DESEMBOLSO_VIEJO).toBe("Revisa la fecha: es de hace más de 12 meses.");
    expect(validarPrestamo({ ...BUENO, desembolso: "2025-12-07" }, HOY).ok).toBe(true);
    expect(errores({ desembolso: "2025-12-06" })).toEqual({ desembolso: MENSAJE_DESEMBOLSO_VIEJO });
    expect(errores({ desembolso: "2015-12-07" })).toEqual({ desembolso: MENSAJE_DESEMBOLSO_VIEJO });
  });

  it("R-03 (T-27): el límite en fin de mes y años bisiestos, como PostgreSQL", () => {
    // Hoy 29 de febrero: hace 12 meses no hay 29, cuenta el 28.
    expect(desembolsoMasAntiguo("2028-02-29")).toBe("2027-02-28");
    expect(validarPrestamo({ ...BUENO, desembolso: "2027-02-28" }, "2028-02-29").ok).toBe(true);
    expect(errores({ desembolso: "2027-02-27" }, "2028-02-29")).toEqual({
      desembolso: MENSAJE_DESEMBOLSO_VIEJO,
    });
    // Hoy 28 de febrero de un año después de un bisiesto: el límite es el 28, el 29 sí entra.
    expect(desembolsoMasAntiguo("2029-02-28")).toBe("2028-02-28");
    expect(validarPrestamo({ ...BUENO, desembolso: "2028-02-29" }, "2029-02-28").ok).toBe(true);
    // Días 31 y cambio de año.
    expect(desembolsoMasAntiguo("2027-03-31")).toBe("2026-03-31");
    expect(desembolsoMasAntiguo("2027-01-01")).toBe("2026-01-01");
    expect(errores({ desembolso: "2025-12-31" }, "2027-01-01")).toEqual({
      desembolso: MENSAJE_DESEMBOLSO_VIEJO,
    });
  });

  it("R-02 · R-03: en cada frecuencia y plazo las cuotas son las del motor y cuadran con el total", () => {
    for (const frecuencia of FRECUENCIAS) {
      for (let meses = 1; meses <= PLAZO_MAXIMO; meses++) {
        const entrada = { ...BUENO, monto: "1.000.000", meses: String(meses), frecuencia };
        const r = validarPrestamo({ ...entrada, desembolso: "2026-01-31" }, HOY);
        if (!r.ok) throw new Error(`${frecuencia} ${meses}: ${JSON.stringify(r.errores)}`);
        const datos = { capital: 1_000_000, meses, frecuencia, tasa: 1000 };
        expect(r.valor.calculo).toEqual(calcularPrestamo(datos));
        expect(r.valor.cuotas).toEqual(calendarioCuotas(datos, "2026-01-31"));
        expect(r.valor.cuotas).toHaveLength(r.valor.calculo.numeroCuotas);
        expect(r.valor.cuotas.reduce((s, c) => s + c.valor, 0)).toBe(r.valor.calculo.total);
        expect(r.valor.cuotas.at(-1)?.valor).toBe(r.valor.calculo.ultimaCuota);
      }
    }
  });

  it("R-03: mensual desde el 31 de enero vence a fin de mes", () => {
    const r = validarPrestamo(
      { ...BUENO, frecuencia: "mensual", meses: "2", desembolso: "2026-01-31" },
      HOY,
    );
    expect(r.ok && r.valor.cuotas.map((c) => c.vence)).toEqual(["2026-02-28", "2026-03-31"]);
  });

  it("R-02: con un error previo no se calcula ni se devuelven cuotas", () => {
    const r = validarPrestamo({ ...BUENO, desembolso: "2027-01-01" }, HOY);
    expect(r).toEqual({
      ok: false,
      errores: { desembolso: "El desembolso no puede ser después de hoy." },
    });
  });
});

describe("leerFormularioPrestamo (probador T-07b)", () => {
  it("R-02: lee cada uno de los cinco campos con su valor tal cual", () => {
    const f = new FormData();
    f.set("monto", " 1.000.000 ");
    f.set("meses", "3");
    f.set("frecuencia", "quincenal");
    f.set("tasa", "7,5");
    f.set("desembolso", "2026-12-01");
    f.set("con_prestamo", "si");
    expect(leerFormularioPrestamo(f)).toEqual({
      monto: " 1.000.000 ",
      meses: "3",
      frecuencia: "quincenal",
      tasa: "7,5",
      desembolso: "2026-12-01",
      trabajador: "",
      tasaDueno: "",
    });
  });
});

// R-15 (T-13): préstamo de un trabajador. 100.000 a 1 mes mensual, el cliente al 20 % y el dueño al
// 10 %: total 120.000; 10.000 de interés del dueño y 10.000 del trabajador.
const TRABAJADOR = "00000000-0000-4000-b000-000000000001";
const DE_TRABAJADOR: FormularioPrestamo = {
  monto: "100.000",
  meses: "1",
  frecuencia: "mensual",
  tasa: "20",
  desembolso: "2026-12-01",
  trabajador: TRABAJADOR,
  tasaDueno: "10",
};

describe("R-15: validarPrestamo con trabajador", () => {
  it("R-15: las cuotas salen al 20 % y el dueño gana su 10 %", () => {
    const r = validarPrestamo(DE_TRABAJADOR, HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.calculo).toMatchObject({ interes: 20_000, total: 120_000, numeroCuotas: 1 });
    expect(r.valor.cuotas).toEqual([{ numero: 1, vence: "2027-01-01", valor: 120_000 }]);
    expect(r.valor).toMatchObject({
      trabajadorId: TRABAJADOR,
      tasaDueno: 1000,
      interesDueno: 10_000,
    });
  });

  it("R-15: la tasa del dueño puede llevar decimales e igualar la del cliente", () => {
    const r = validarPrestamo({ ...DE_TRABAJADOR, tasa: "12,5", tasaDueno: "12,5" }, HOY);
    expect(r.ok && r.valor.interesDueno).toBe(12_500);
    expect(r.ok && r.valor.calculo.interes).toBe(12_500);
  });

  it("R-15: la tasa del dueño no puede pasar la del cliente", () => {
    expect(errores({ ...DE_TRABAJADOR, tasaDueno: "25" })).toEqual({
      tasaDueno: "Tu interés no puede ser mayor que el que paga el cliente.",
    });
  });

  it("R-15: con trabajador, la tasa del dueño es obligatoria y válida", () => {
    expect(errores({ ...DE_TRABAJADOR, tasaDueno: " " }).tasaDueno).toBe(
      "Escribe tu interés mensual.",
    );
    expect(errores({ ...DE_TRABAJADOR, tasaDueno: "diez" }).tasaDueno).toMatch(/porcentaje/);
  });

  it("R-15: si la tasa del cliente está mal, no se compara con la del dueño", () => {
    expect(errores({ ...DE_TRABAJADOR, tasa: "x" })).not.toHaveProperty("tasaDueno");
  });

  it("R-15: un trabajador que no es un id válido se rechaza", () => {
    expect(errores({ ...DE_TRABAJADOR, trabajador: "Pedro" })).toEqual({
      trabajador: "Elige de quién es el préstamo.",
    });
  });

  it("R-15: sin trabajador la tasa del dueño se ignora y todo el interés es del dueño", () => {
    const r = validarPrestamo({ ...DE_TRABAJADOR, trabajador: "", tasaDueno: "50" }, HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor).toMatchObject({ trabajadorId: null, tasaDueno: null, interesDueno: 20_000 });
  });

  it("R-15: leerFormularioPrestamo lee el trabajador y la tasa del dueño", () => {
    const f = new FormData();
    f.set("trabajador", TRABAJADOR);
    f.set("tasaDueno", "10");
    expect(leerFormularioPrestamo(f)).toMatchObject({ trabajador: TRABAJADOR, tasaDueno: "10" });
  });
});

describe("T-07d: resumenDelPrestamo", () => {
  function valido(cambios: Partial<FormularioPrestamo> = {}) {
    const r = validarPrestamo(
      {
        monto: "1.000.000",
        meses: "3",
        frecuencia: "semanal",
        tasa: "10",
        desembolso: "2026-12-01",
        ...cambios,
      },
      "2026-12-15",
    );
    if (!r.ok) throw new Error("préstamo de prueba inválido");
    return r.valor;
  }

  it("R-02: resume el total, las cuotas (con la última) y la primera fecha, sin reparto si es del dueño", () => {
    expect(resumenDelPrestamo(valido())).toEqual({
      total: 1_300_000,
      numeroCuotas: 12,
      valorCuota: 108_400,
      ultimaCuota: 107_600,
      frecuencia: "semanal",
      primeraCuota: "2026-12-08",
    });
  });

  it("R-15: con trabajador agrega tu parte del interés y la de él", () => {
    const r = resumenDelPrestamo(
      valido({
        monto: "100.000",
        meses: "1",
        frecuencia: "mensual",
        tasa: "20",
        trabajador: "00000000-0000-4000-b000-000000000001",
        tasaDueno: "10",
      }),
    );
    expect(r.reparto).toEqual({ interesDueno: 10_000, interesTrabajador: 10_000 });
    expect(r.total).toBe(120_000);
  });
});
