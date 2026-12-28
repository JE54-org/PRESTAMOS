// R-02, R-14 (T-33): lo que se muestra antes de eliminar un crédito y la validación del formulario.
import { describe, expect, it } from "vitest";
import { resumenCaja, type CicloCaja } from "./caja";
import {
  paraEliminar,
  textoCambiosPorResponder,
  textoEfectoCaja,
  textoPorAprobar,
  validarEliminar,
  validarMotivoEliminar,
} from "./eliminar-prestamo";

const PRESTAMO = "00000000-0000-4000-9000-000000003301";

function ciclo(extra: Partial<CicloCaja> = {}): CicloCaja {
  return {
    prestamoId: "p",
    estado: "activo",
    ciclo: 1,
    total: 120_000,
    abonado: 70_000,
    entregado: 100_000,
    enCaja: true,
    abonadoEnCaja: 70_000,
    trabajadorId: null,
    interesTrabajador: 0,
    ...extra,
  };
}

/** Los pesos se escriben con un espacio duro: para comparar se cambia por uno normal. */
const plano = (t: string | null) => t?.replace(/\u00a0/g, " ");

describe("T-33: paraEliminar", () => {
  it("R-02: suma lo entregado en el inicio y en las renovaciones, y lo abonado en total", () => {
    const r = paraEliminar(
      { estado: "activo", ciclo: 2, abonado: 80_000, evento: 41 },
      [ciclo(), ciclo({ ciclo: 2, entregado: 50_000, abonadoEnCaja: 10_000 })],
      [20_000, 5_000],
      ["renovacion", "anular_abono", "anular_abono"],
    );
    expect(r).toEqual({
      ciclo: 2,
      abonado: 80_000,
      evento: 41,
      entregado: 150_000,
      caja: { vuelve: 150_000, sale: 80_000 },
      porAprobar: { cantidad: 2, valor: 25_000 },
      cambios: { renovaciones: 1, anulaciones: 2 },
    });
  });

  it("R-14: lo de antes de abrir la caja no cuenta en ella, pero sí en lo entregado", () => {
    const r = paraEliminar(
      { estado: "activo", ciclo: 1, abonado: 70_000, evento: 41 },
      [ciclo({ enCaja: false, abonadoEnCaja: 30_000 })],
      [],
      [],
    );
    expect(r).toMatchObject({ entregado: 100_000, caja: { vuelve: 0, sale: 30_000 } });
  });

  it("R-14: un crédito anulado no cuenta en la caja", () => {
    const r = paraEliminar(
      { estado: "anulado", ciclo: 1, abonado: 70_000, evento: 41 },
      [ciclo()],
      [],
      [],
    );
    expect(r.caja).toEqual({ vuelve: 0, sale: 0 });
    expect(r.entregado).toBe(100_000);
  });

  it("R-14: sin el dinero entregado de un ciclo, o sin ciclos, no inventa cifras", () => {
    const p = { estado: "activo", ciclo: 2, abonado: 0, evento: 41 } as const;
    for (const ciclos of [[ciclo(), ciclo({ ciclo: 2, entregado: null })], []]) {
      expect(paraEliminar(p, ciclos, [], [])).toMatchObject({ entregado: null, caja: null });
    }
  });

  it("R-14: lo que dice es lo que cambia el efectivo de resumenCaja al quitar el crédito", () => {
    const otro = ciclo({ prestamoId: "otro", abonado: 12_345, abonadoEnCaja: 12_345 });
    const movimientos = [{ tipo: "ingreso" as const, valor: 1_000_000 }];
    const pagos = [{ trabajadorId: "t", valor: 5_000 }];
    const delTrabajador = { trabajadorId: "t", interesTrabajador: 10_000 };
    const casos: CicloCaja[][] = [
      [ciclo()],
      [ciclo({ enCaja: false, abonadoEnCaja: 30_000 })],
      [ciclo({ estado: "pagado", abonado: 120_000, abonadoEnCaja: 120_000 })],
      [ciclo({ estado: "anulado" })],
      [
        ciclo(delTrabajador),
        ciclo({
          ...delTrabajador,
          ciclo: 2,
          entregado: 50_000,
          abonado: 9_999,
          abonadoEnCaja: 9_999,
        }),
      ],
    ];
    for (const ciclos of casos) {
      const { caja } = paraEliminar(
        { estado: ciclos[0].estado, ciclo: ciclos.length, abonado: 0, evento: 41 },
        ciclos,
        [],
        [],
      );
      const con = resumenCaja([otro, ...ciclos], movimientos, pagos).efectivo;
      const sin = resumenCaja([otro], movimientos, pagos).efectivo;
      expect(caja).not.toBeNull();
      expect(caja!.vuelve - caja!.sale).toBe(sin - con);
    }
  });
});

describe("T-33: textos", () => {
  it("R-14: el efectivo sube, baja, queda igual o no cambia", () => {
    expect(plano(textoEfectoCaja({ vuelve: 150_000, sale: 80_000 }))).toBe(
      "En la caja vuelven $ 150.000 que se entregaron y salen $ 80.000 que se abonaron: el efectivo sube $ 70.000.",
    );
    expect(plano(textoEfectoCaja({ vuelve: 0, sale: 30_000 }))).toBe(
      "En la caja salen $ 30.000 que se abonaron: el efectivo baja $ 30.000.",
    );
    expect(textoEfectoCaja({ vuelve: 5_000, sale: 5_000 })).toMatch(/el efectivo queda igual\.$/);
    expect(textoEfectoCaja({ vuelve: 0, sale: 0 })).toContain("no cambia");
  });

  it("R-14: sin datos seguros lo dice en palabras, sin cifras", () => {
    expect(textoEfectoCaja(null)).toContain("como si este crédito no hubiera existido");
    expect(textoEfectoCaja(null)).not.toMatch(/\d/);
  });

  it("R-16: avisa de los pagos por aprobar solo si los hay", () => {
    expect(textoPorAprobar({ cantidad: 0, valor: 0 })).toBeNull();
    expect(plano(textoPorAprobar({ cantidad: 1, valor: 15_000 }))).toBe(
      "Hay 1 pago del trabajador por aprobar ($ 15.000): también se borra.",
    );
    expect(textoPorAprobar({ cantidad: 2, valor: 15_000 })).toContain("2 pagos");
  });

  it("T-32: avisa de las renovaciones y anulaciones sin responder que se borran", () => {
    expect(textoCambiosPorResponder({ renovaciones: 0, anulaciones: 0 })).toBeNull();
    expect(textoCambiosPorResponder({ renovaciones: 1, anulaciones: 0 })).toBe(
      "El trabajador pidió renovarlo y no lo has respondido: esa solicitud también se borra.",
    );
    expect(textoCambiosPorResponder({ renovaciones: 1, anulaciones: 2 })).toBe(
      "El trabajador pidió renovarlo y anular 2 pagos y no lo has respondido: esas solicitudes también se borran.",
    );
  });
});

describe("T-33: validarEliminar", () => {
  const BUENO = {
    prestamo: PRESTAMO,
    ciclo: "2",
    abonado: "80000",
    pendiente: "15000",
    evento: "41",
    motivo: "  Repetido ",
    confirmar: "si",
  };
  function formulario(datos: Record<string, string>): FormData {
    const f = new FormData();
    for (const [k, v] of Object.entries(datos)) f.set(k, v);
    return f;
  }

  it("R-02: devuelve lo visto y el motivo limpio", () => {
    expect(validarEliminar(formulario(BUENO))).toEqual({
      ok: true,
      valor: {
        prestamoId: PRESTAMO,
        cicloVisto: 2,
        abonadoVisto: 80_000,
        pendienteVisto: 15_000,
        eventoVisto: 41,
        motivo: "Repetido",
      },
    });
    expect(
      validarEliminar(formulario({ ...BUENO, abonado: "0", pendiente: "0", evento: "0" })),
    ).toMatchObject({ ok: true });
  });

  it("R-02: un id, ciclo o abonado que no sirve pide recargar", () => {
    const malos = [
      { prestamo: "nada" },
      { prestamo: `${PRESTAMO}' or 1=1` },
      { ciclo: "0" },
      { ciclo: "" },
      { ciclo: "1.5" },
      { abonado: "" },
      { abonado: "-1" },
      { abonado: "80.000" },
      { abonado: "1e5" },
      { abonado: "9".repeat(16) },
      { pendiente: "" },
      { pendiente: "-1" },
      { evento: "" },
      { evento: "x" },
    ];
    for (const malo of malos) {
      expect(validarEliminar(formulario({ ...BUENO, ...malo }))).toEqual({
        ok: false,
        error: "No se pudo leer el crédito. Recarga la ficha y vuelve a intentar.",
      });
    }
    expect(validarEliminar(new FormData())).toMatchObject({ ok: false });
  });

  it("R-02: el motivo va de 3 a 200 letras, sin contar espacios de los lados", () => {
    for (const motivo of ["", "  ab  ", "a".repeat(201)]) {
      expect(validarEliminar(formulario({ ...BUENO, motivo }))).toEqual({
        ok: false,
        error: "Escribe por qué lo eliminas (de 3 a 200 letras).",
      });
    }
    expect(validarMotivoEliminar("abc")).toEqual({ ok: true, motivo: "abc" });
    expect(validarMotivoEliminar("a".repeat(200))).toMatchObject({ ok: true });
  });

  it("R-02: sin la confirmación no sigue", () => {
    for (const confirmar of ["", "no"]) {
      expect(validarEliminar(formulario({ ...BUENO, confirmar }))).toEqual({
        ok: false,
        error: "Confirma que quieres eliminar el crédito.",
      });
    }
  });
});
