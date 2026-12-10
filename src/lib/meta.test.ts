// R-17: metas de capital (meta vigente, avance, validación). Funciones puras.
import { describe, expect, it } from "vitest";
import { avanceMeta, leerFormularioMeta, metaVigente, validarMeta, type Meta } from "./meta";

const meta = (id: string, fechaLimite: string, monto = 10_000_000): Meta => ({
  id,
  nombre: `Meta ${id}`,
  monto,
  fechaLimite,
});

const HOY = "2026-12-10";

describe("R-17: metaVigente", () => {
  it("R-17: sin metas no hay meta vigente", () => {
    expect(metaVigente([], HOY)).toBeNull();
  });

  it("R-17: la de fecha límite más próxima que no ha pasado", () => {
    const metas = [meta("a", "2027-06-30"), meta("b", "2026-11-01"), meta("c", "2027-01-01")];
    expect(metaVigente(metas, HOY)?.id).toBe("c");
  });

  it("R-17: una meta que vence hoy todavía es vigente", () => {
    expect(metaVigente([meta("a", "2027-01-01"), meta("b", HOY)], HOY)?.id).toBe("b");
  });

  it("R-17: si todas pasaron, la última que venció", () => {
    const metas = [meta("a", "2026-01-01"), meta("b", "2026-12-09"), meta("c", "2026-06-01")];
    expect(metaVigente(metas, HOY)?.id).toBe("b");
  });

  it("R-17: si dos vencen el mismo día, la primera de la lista", () => {
    expect(metaVigente([meta("a", "2027-01-01"), meta("b", "2027-01-01")], HOY)?.id).toBe("a");
    expect(metaVigente([meta("a", "2026-01-01"), meta("b", "2026-01-01")], HOY)?.id).toBe("a");
  });
});

describe("R-17: avanceMeta", () => {
  // Primera meta del responsable: 10.000.000 al 1 de enero de 2027 (22 días desde el 10 de dic).
  const primera = meta("p", "2027-01-01");

  it("R-17: reunido = disponible + capital en la calle; colocado = capital en la calle", () => {
    const a = avanceMeta(primera, { disponible: 1_000_000, capitalEnCalle: 2_745_848 }, HOY);
    expect(a.reunido).toBe(3_745_848);
    expect(a.colocado).toBe(2_745_848);
    expect(a.porcentajeReunido).toBe(37);
    expect(a.porcentajeColocado).toBe(27);
    expect(a.faltaReunir).toBe(6_254_152);
    expect(a.faltaColocar).toBe(7_254_152);
    expect(a.diasQuedan).toBe(22);
    // 6.254.152 / 22 = 284.279,6… → hacia arriba.
    expect(a.porDia).toBe(284_280);
    expect(a.cumplida).toBe(false);
    expect(a.vencida).toBe(false);
  });

  it("R-17: los porcentajes van hacia abajo: 99,99 % no es 100 %", () => {
    const a = avanceMeta(primera, { disponible: 0, capitalEnCalle: 9_999_999 }, HOY);
    expect(a.porcentajeColocado).toBe(99);
    expect(a.faltaColocar).toBe(1);
  });

  it("R-17: las barras no pasan de 100 % ni bajan de 0 %", () => {
    const sobra = avanceMeta(primera, { disponible: 5_000_000, capitalEnCalle: 12_000_000 }, HOY);
    expect(sobra.porcentajeReunido).toBe(100);
    expect(sobra.porcentajeColocado).toBe(100);
    // Caja en negativo (faltan ingresos por registrar): la barra queda en 0.
    const negativa = avanceMeta(primera, { disponible: -3_000_000, capitalEnCalle: 0 }, HOY);
    expect(negativa.reunido).toBe(-3_000_000);
    expect(negativa.porcentajeReunido).toBe(0);
    expect(negativa.faltaReunir).toBe(13_000_000);
  });

  it("R-17: meta cumplida: reunida y colocada, sin nada por día", () => {
    const a = avanceMeta(primera, { disponible: 0, capitalEnCalle: 10_000_000 }, HOY);
    expect(a.cumplida).toBe(true);
    expect(a.faltaReunir).toBe(0);
    expect(a.faltaColocar).toBe(0);
    expect(a.porDia).toBeNull();
  });

  it("R-17: reunida pero no colocada no está cumplida", () => {
    const a = avanceMeta(primera, { disponible: 6_000_000, capitalEnCalle: 4_000_000 }, HOY);
    expect(a.faltaReunir).toBe(0);
    expect(a.faltaColocar).toBe(6_000_000);
    expect(a.porDia).toBeNull();
    expect(a.cumplida).toBe(false);
  });

  it("R-17: si vence hoy, quedan 0 días y por día es todo lo que falta", () => {
    const a = avanceMeta(meta("h", HOY), { disponible: 0, capitalEnCalle: 4_000_000 }, HOY);
    expect(a.diasQuedan).toBe(0);
    expect(a.porDia).toBe(6_000_000);
    expect(a.vencida).toBe(false);
  });

  it("R-17: meta vencida: sin días ni monto por día", () => {
    const a = avanceMeta(meta("v", "2026-12-09"), { disponible: 0, capitalEnCalle: 0 }, HOY);
    expect(a.vencida).toBe(true);
    expect(a.diasQuedan).toBeNull();
    expect(a.porDia).toBeNull();
    expect(a.faltaReunir).toBe(10_000_000);
  });

  it("R-17: cuenta los días entre años y meses sin depender de la zona horaria", () => {
    expect(
      avanceMeta(meta("x", "2027-03-01"), { disponible: 0, capitalEnCalle: 0 }, "2027-02-28")
        .diasQuedan,
    ).toBe(1);
    expect(
      avanceMeta(meta("x", "2027-01-01"), { disponible: 0, capitalEnCalle: 0 }, "2026-12-31")
        .diasQuedan,
    ).toBe(1);
  });
});

describe("R-17: validarMeta", () => {
  const BUENA = { nombre: "  Arranque  2027 ", monto: "10.000.000", fechaLimite: "2027-01-01" };

  it("R-17: limpia el nombre y lee el monto en pesos enteros", () => {
    expect(validarMeta(BUENA, HOY)).toEqual({
      ok: true,
      valor: { nombre: "Arranque 2027", monto: 10_000_000, fechaLimite: "2027-01-01" },
    });
  });

  it("R-17: la fecha límite puede ser hoy", () => {
    expect(validarMeta({ ...BUENA, fechaLimite: HOY }, HOY).ok).toBe(true);
  });

  it("R-17: devuelve todos los errores a la vez", () => {
    const r = validarMeta({ nombre: " ", monto: "", fechaLimite: "" }, HOY);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errores).sort()).toEqual(["fechaLimite", "monto", "nombre"]);
  });

  it("R-17: el nombre tiene máximo 60 letras", () => {
    expect(validarMeta({ ...BUENA, nombre: "a".repeat(60) }, HOY).ok).toBe(true);
    expect(validarMeta({ ...BUENA, nombre: "a".repeat(61) }, HOY)).toMatchObject({
      ok: false,
      errores: { nombre: expect.stringContaining("60") },
    });
  });

  it.each([
    ["0", "mayor que cero"],
    ["1.000.000.001", "máximo"],
    ["1000,50", "sin centavos"],
    ["diez", "sin centavos"],
  ])("R-17: monto %s se rechaza", (monto, mensaje) => {
    expect(validarMeta({ ...BUENA, monto }, HOY)).toMatchObject({
      ok: false,
      errores: { monto: expect.stringContaining(mensaje) },
    });
  });

  it("R-17: el tope de mil millones se acepta", () => {
    expect(validarMeta({ ...BUENA, monto: "1.000.000.000" }, HOY).ok).toBe(true);
  });

  it("R-17: fecha inválida o antes de hoy se rechaza", () => {
    expect(validarMeta({ ...BUENA, fechaLimite: "2027-02-30" }, HOY)).toMatchObject({
      ok: false,
      errores: { fechaLimite: "Elige la fecha límite." },
    });
    expect(validarMeta({ ...BUENA, fechaLimite: "2026-12-09" }, HOY)).toMatchObject({
      ok: false,
      errores: { fechaLimite: expect.stringContaining("antes de hoy") },
    });
  });

  it("R-17: al editar una meta vencida se puede dejar su fecha, pero no moverla a otra pasada", () => {
    expect(validarMeta({ ...BUENA, fechaLimite: "2026-11-01" }, HOY, "2026-11-01").ok).toBe(true);
    expect(validarMeta({ ...BUENA, fechaLimite: "2026-11-02" }, HOY, "2026-11-01").ok).toBe(false);
  });
});

describe("R-17: leerFormularioMeta", () => {
  it("R-17: lo que falta o no es texto cuenta como vacío", () => {
    const f = new FormData();
    f.set("nombre", "Meta");
    f.set("monto", new Blob(["1"]));
    expect(leerFormularioMeta(f)).toEqual({ nombre: "Meta", monto: "", fechaLimite: "" });
  });
});

// Probador T-16 ---------------------------------------------------------------------------------

describe("R-17: avanceMeta, bordes (probador T-16)", () => {
  const primera = meta("p", "2027-01-01");
  const cero = { disponible: 0, capitalEnCalle: 0 };

  it("R-17: lo que hay que reunir por día se redondea hacia arriba, no al más cercano", () => {
    // 10.000.000 / 22 = 454.545,45… → 454.546 (redondear al más cercano daría 454.545).
    expect(avanceMeta(primera, cero, HOY).porDia).toBe(454_546);
    // División exacta: 10.000.000 / 20 días.
    expect(avanceMeta(primera, cero, "2026-12-12").porDia).toBe(500_000);
  });

  it("R-17: con un día por delante, por día es todo lo que falta", () => {
    const a = avanceMeta(primera, { disponible: 1, capitalEnCalle: 0 }, "2026-12-31");
    expect(a.diasQuedan).toBe(1);
    expect(a.porDia).toBe(9_999_999);
  });

  it("R-17: exactamente el monto: 100 %, nada por reunir y meta cumplida", () => {
    const a = avanceMeta(primera, { disponible: 0, capitalEnCalle: 10_000_000 }, HOY);
    expect(a.porcentajeReunido).toBe(100);
    expect(a.porcentajeColocado).toBe(100);
    expect(a.faltaReunir).toBe(0);
    expect(a.cumplida).toBe(true);
  });

  it("R-17: mitad exacta = 50 % y un peso menos = 49 %", () => {
    expect(
      avanceMeta(primera, { disponible: 0, capitalEnCalle: 5_000_000 }, HOY).porcentajeColocado,
    ).toBe(50);
    expect(
      avanceMeta(primera, { disponible: 0, capitalEnCalle: 4_999_999 }, HOY).porcentajeColocado,
    ).toBe(49);
  });

  it("R-17: todo colocado pero caja negativa: no está reunida, así que no está cumplida", () => {
    const a = avanceMeta(primera, { disponible: -1_000_000, capitalEnCalle: 10_000_000 }, HOY);
    expect(a.reunido).toBe(9_000_000);
    expect(a.faltaColocar).toBe(0);
    expect(a.faltaReunir).toBe(1_000_000);
    expect(a.cumplida).toBe(false);
    expect(a.porDia).toBe(45_455); // 1.000.000 / 22 hacia arriba.
  });

  it("R-17: una meta vencida y cumplida sigue cumplida", () => {
    const a = avanceMeta(
      meta("v", "2026-11-01"),
      { disponible: 0, capitalEnCalle: 10_000_000 },
      HOY,
    );
    expect(a.vencida).toBe(true);
    expect(a.cumplida).toBe(true);
  });

  it("R-17: devuelve la meta que se le pasó", () => {
    expect(avanceMeta(primera, cero, HOY).meta).toBe(primera);
  });

  it("R-17: una fecha límite inválida lanza un error en vez de inventar los días", () => {
    expect(() => avanceMeta(meta("x", "2027-02-30"), cero, HOY)).toThrow("Fecha inválida");
    expect(() => avanceMeta(primera, cero, "10/12/2026")).toThrow("Fecha inválida");
  });

  it("R-17: invariantes en 500 casos deterministas (pesos enteros, barras entre 0 y 100)", () => {
    let semilla = 17;
    const azar = (n: number) => {
      semilla = (semilla * 1_103_515_245 + 12_345) % 2_147_483_648;
      return semilla % n;
    };
    for (let i = 0; i < 500; i++) {
      const monto = 1 + azar(1_000_000_000);
      const capital = {
        disponible: azar(40_000_000) - 10_000_000,
        capitalEnCalle: azar(30_000_000),
      };
      const fecha = `2027-0${1 + azar(9)}-1${azar(10)}`;
      const a = avanceMeta(meta("r", fecha, monto), capital, HOY);
      expect(a.reunido).toBe(capital.disponible + capital.capitalEnCalle);
      expect(a.colocado).toBe(capital.capitalEnCalle);
      expect(a.faltaReunir).toBe(Math.max(0, monto - a.reunido));
      expect(a.faltaColocar).toBe(Math.max(0, monto - a.colocado));
      for (const p of [a.porcentajeReunido, a.porcentajeColocado]) {
        expect(Number.isInteger(p) && p >= 0 && p <= 100).toBe(true);
      }
      expect(a.porcentajeColocado === 100).toBe(a.faltaColocar === 0);
      if (a.porDia !== null) {
        expect(Number.isInteger(a.porDia)).toBe(true);
        // Reunir porDia cada día alcanza, y un peso menos por día no.
        expect(a.porDia * a.diasQuedan!).toBeGreaterThanOrEqual(a.faltaReunir);
        expect((a.porDia - 1) * a.diasQuedan!).toBeLessThan(a.faltaReunir);
      }
    }
  });
});

describe("R-17: metaVigente, bordes (probador T-16)", () => {
  it("R-17: una meta futura gana aunque una vencida esté más cerca de hoy", () => {
    const metas = [meta("ayer", "2026-12-09"), meta("lejos", "2027-12-31")];
    expect(metaVigente(metas, HOY)?.id).toBe("lejos");
  });

  it("R-17: no depende del orden de la lista", () => {
    const metas = [meta("a", "2027-06-30"), meta("b", "2027-01-01"), meta("c", "2026-12-01")];
    expect(metaVigente(metas, HOY)?.id).toBe("b");
    expect(metaVigente([...metas].reverse(), HOY)?.id).toBe("b");
  });

  it("R-17: una sola meta vencida es la vigente", () => {
    expect(metaVigente([meta("v", "2025-01-01")], HOY)?.id).toBe("v");
  });
});

describe("R-17: validarMeta, bordes (probador T-16)", () => {
  const BUENA = { nombre: "Arranque 2027", monto: "10.000.000", fechaLimite: "2027-01-01" };

  it("R-17: junta tabulaciones y saltos del nombre y mide el largo después de limpiarlo", () => {
    expect(validarMeta({ ...BUENA, nombre: "\tMeta \n  uno\t" }, HOY)).toMatchObject({
      ok: true,
      valor: { nombre: "Meta uno" },
    });
    const sesenta = `${"a".repeat(30)}     ${"b".repeat(29)}`;
    expect(validarMeta({ ...BUENA, nombre: sesenta }, HOY)).toMatchObject({
      ok: true,
      valor: { nombre: `${"a".repeat(30)} ${"b".repeat(29)}` },
    });
  });

  it("R-17: mensajes exactos de los campos vacíos", () => {
    expect(validarMeta({ nombre: "", monto: "  ", fechaLimite: " " }, HOY)).toEqual({
      ok: false,
      errores: {
        nombre: "Escribe el nombre de la meta.",
        monto: "Escribe el monto de la meta.",
        fechaLimite: "Elige la fecha límite.",
      },
    });
  });

  it("R-17: el monto acepta $, espacios y sin puntos; rechaza negativos y puntos mal puestos", () => {
    expect(validarMeta({ ...BUENA, monto: " $ 10.000.000 " }, HOY)).toMatchObject({
      ok: true,
      valor: { monto: 10_000_000 },
    });
    expect(validarMeta({ ...BUENA, monto: "10000000" }, HOY)).toMatchObject({
      valor: { monto: 10_000_000 },
    });
    expect(validarMeta({ ...BUENA, monto: "1" }, HOY)).toMatchObject({ valor: { monto: 1 } });
    for (const monto of ["-5", "1.0000", "1e6", "000"]) {
      expect(validarMeta({ ...BUENA, monto }, HOY).ok, monto).toBe(false);
    }
  });

  it("R-17: un error solo marca su campo", () => {
    const r = validarMeta({ ...BUENA, monto: "0" }, HOY);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errores)).toEqual(["monto"]);
  });

  it("R-17: la fecha se recorta y solo vale AAAA-MM-DD", () => {
    expect(validarMeta({ ...BUENA, fechaLimite: " 2027-01-01 " }, HOY)).toMatchObject({
      ok: true,
      valor: { fechaLimite: "2027-01-01" },
    });
    for (const fechaLimite of ["2027-1-1", "01/01/2027", "2027-13-01"]) {
      expect(validarMeta({ ...BUENA, fechaLimite }, HOY).ok, fechaLimite).toBe(false);
    }
  });

  it("R-17: usa el hoy que recibe (cambio de año)", () => {
    expect(validarMeta({ ...BUENA, fechaLimite: "2026-12-31" }, "2027-01-01").ok).toBe(false);
    expect(validarMeta({ ...BUENA, fechaLimite: "2027-01-01" }, "2027-01-01").ok).toBe(true);
  });

  it("R-17: al editar una meta futura se puede mover a otra fecha futura pero no al pasado", () => {
    expect(validarMeta({ ...BUENA, fechaLimite: "2027-06-30" }, HOY, "2027-01-01").ok).toBe(true);
    expect(validarMeta({ ...BUENA, fechaLimite: "2026-12-09" }, HOY, "2027-01-01").ok).toBe(false);
  });
});

describe("R-17: leerFormularioMeta (probador T-16)", () => {
  it("R-17: lee cada campo en su lugar, sin limpiarlo", () => {
    const f = new FormData();
    f.set("nombre", " Meta ");
    f.set("monto", "10.000.000");
    f.set("fechaLimite", "2027-01-01");
    f.set("id", "no-se-lee-aqui");
    expect(leerFormularioMeta(f)).toEqual({
      nombre: " Meta ",
      monto: "10.000.000",
      fechaLimite: "2027-01-01",
    });
  });
});
