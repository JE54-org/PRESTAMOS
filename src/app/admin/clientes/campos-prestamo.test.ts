// R-02 (T-07b, T-07d): al salir del campo monto se ponen los puntos de miles sin que eso cuente como
// corrección; el error de un monto inválido (p. ej. sobre el máximo) sigue a la vista. Sin librería
// de componentes: se llama a `CamposPrestamo` como función y se usa el `onBlur` del input.
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import type { FormularioPrestamo } from "@/lib/nuevo-prestamo";
import { montoAlSalir, validarPrestamo } from "@/lib/nuevo-prestamo";
import { CamposPrestamo, idCampoPrestamo } from "./campos-prestamo";

type Props = { id?: string; children?: ReactNode; onBlur?: () => void };

/** El primer elemento del árbol con ese id (recorre los hijos ya creados, sin montar nada). */
function buscar(nodo: ReactNode, id: string): ReactElement<Props> | null {
  if (Array.isArray(nodo)) {
    for (const n of nodo) {
      const hallado = buscar(n, id);
      if (hallado) return hallado;
    }
    return null;
  }
  if (!isValidElement<Props>(nodo)) return null;
  if (nodo.props.id === id) return nodo;
  return buscar(nodo.props.children, id);
}

const VALORES: Required<FormularioPrestamo> = {
  monto: "",
  meses: "3",
  frecuencia: "semanal",
  tasa: "10",
  desembolso: "2026-12-16",
  trabajador: "",
  tasaDueno: "",
};

/** Sale del campo monto con ese texto; devuelve a quién se llamó. */
function salirDelMonto(monto: string) {
  const alCambiar = vi.fn();
  const alFormatear = vi.fn();
  const arbol = CamposPrestamo({
    valores: { ...VALORES, monto },
    errores: { monto: "El monto máximo es $ 10.000.000." },
    hoy: "2026-12-16",
    vista: null,
    caja: Promise.resolve(null),
    alCambiar,
    alFormatear,
  });
  const input = buscar(arbol, idCampoPrestamo("monto"));
  expect(input).not.toBeNull();
  input!.props.onBlur!();
  return { alCambiar, alFormatear };
}

describe("montoAlSalir", () => {
  it("pone los puntos de miles", () => {
    expect(montoAlSalir("1500000")).toBe("1.500.000");
    expect(montoAlSalir("$ 300000")).toBe("300.000");
    expect(montoAlSalir("100000000000")).toBe("100.000.000.000");
  });

  it("deja como está lo ya formateado, vacío, en cero o ilegible", () => {
    expect(montoAlSalir("1.500.000")).toBeNull();
    expect(montoAlSalir("")).toBeNull();
    expect(montoAlSalir("0")).toBeNull();
    expect(montoAlSalir("1000.50")).toBeNull();
    expect(montoAlSalir("abc")).toBeNull();
  });
});

describe("CamposPrestamo: salir del monto", () => {
  it("un monto sobre el máximo se formatea con alFormatear, no con alCambiar (el error queda)", () => {
    const { alCambiar, alFormatear } = salirDelMonto("100000000000");
    expect(alFormatear).toHaveBeenCalledExactlyOnceWith("100.000.000.000");
    expect(alCambiar).not.toHaveBeenCalled();
  });

  it("si no hay nada que formatear no llama a nadie", () => {
    for (const monto of ["1.000.000", "", "1000.50"]) {
      const { alCambiar, alFormatear } = salirDelMonto(monto);
      expect(alFormatear).not.toHaveBeenCalled();
      expect(alCambiar).not.toHaveBeenCalled();
    }
  });
});

describe("CamposPrestamo: aviso de caja (T-27)", () => {
  /** El primer elemento del árbol que recibe la caja (el aviso), con sus props. */
  function aviso(nodo: ReactNode): Record<string, unknown> | null {
    if (Array.isArray(nodo)) {
      for (const n of nodo) {
        const hallado = aviso(n);
        if (hallado) return hallado;
      }
      return null;
    }
    if (!isValidElement<Record<string, unknown>>(nodo)) return null;
    if ("caja" in nodo.props) return nodo.props;
    return aviso(nodo.props.children as ReactNode);
  }

  it("R-14: el aviso recibe la caja, el capital y la fecha de desembolso del préstamo", () => {
    const caja = Promise.resolve({ disponible: 0, inicio: "2026-12-01" });
    const valores = { ...VALORES, monto: "300.000", desembolso: "2026-11-20" };
    const arbol = CamposPrestamo({
      valores,
      errores: {},
      hoy: "2026-12-16",
      vista: validarPrestamo(valores, "2026-12-16"),
      caja,
      alCambiar: vi.fn(),
      alFormatear: vi.fn(),
    });
    const props = aviso(arbol);
    expect(props).toMatchObject({ caja, capital: 300_000, desembolso: "2026-11-20" });
  });
});

describe("CamposPrestamo: fecha de desembolso y aviso de caja en pantalla (probador T-27)", () => {
  type PropsFecha = Props & { min?: string; max?: string };

  function campos(hoy: string, valores = VALORES) {
    return CamposPrestamo({
      valores,
      errores: {},
      hoy,
      vista: hoy ? validarPrestamo(valores, hoy) : null,
      caja: Promise.resolve(null),
      alCambiar: vi.fn(),
      alFormatear: vi.fn(),
    });
  }

  it("R-03: el calendario no deja elegir antes de hace 12 meses ni después de hoy", () => {
    const fecha = buscar(
      campos("2026-12-16"),
      idCampoPrestamo("desembolso"),
    ) as ReactElement<PropsFecha> | null;
    expect(fecha?.props.min).toBe("2025-12-16");
    expect(fecha?.props.max).toBe("2026-12-16");
  });

  it("R-03: el mínimo sigue la regla de PostgreSQL en un 29 de febrero", () => {
    const fecha = buscar(
      campos("2028-02-29", { ...VALORES, desembolso: "2028-02-29" }),
      idCampoPrestamo("desembolso"),
    ) as ReactElement<PropsFecha> | null;
    expect(fecha?.props.min).toBe("2027-02-28");
  });

  it("R-03: mientras no se conoce hoy no hay mínimo ni máximo", () => {
    const fecha = buscar(
      campos(""),
      idCampoPrestamo("desembolso"),
    ) as ReactElement<PropsFecha> | null;
    expect(fecha).not.toBeNull();
    expect(fecha?.props.min).toBeUndefined();
    expect(fecha?.props.max).toBeUndefined();
  });

  /** HTML de los campos con la caja dada, esperando el aviso (use + Suspense). */
  async function html(
    caja: { disponible: number; inicio: string | null } | null,
    desembolso: string,
  ) {
    const valores = { ...VALORES, monto: "300.000", desembolso };
    const { prelude } = await prerenderToNodeStream(
      createElement(CamposPrestamo, {
        valores,
        errores: {},
        hoy: "2026-12-16",
        vista: validarPrestamo(valores, "2026-12-16"),
        caja: Promise.resolve(caja),
        alCambiar: vi.fn(),
        alFormatear: vi.fn(),
      }),
    );
    let texto = "";
    for await (const trozo of prelude) texto += String(trozo);
    return texto.replaceAll("<!-- -->", "");
  }
  const AVISO = "Puedes guardarlo igual";

  it("R-14: con la caja abierta y un desembolso desde su inicio, avisa con lo disponible", async () => {
    const h = await html({ disponible: 100_000, inicio: "2026-12-01" }, "2026-12-01");
    expect(h).toContain(AVISO);
    expect(h).toContain("100.000");
  });

  it("R-14: un préstamo del cuaderno de antes de abrir la caja no avisa", async () => {
    expect(await html({ disponible: 100_000, inicio: "2026-12-01" }, "2026-11-30")).not.toContain(
      AVISO,
    );
  });

  it("R-14: sin ingresos en la caja, o si no se pudo leer, no avisa", async () => {
    expect(await html({ disponible: -50_000, inicio: null }, "2026-12-16")).not.toContain(AVISO);
    expect(await html(null, "2026-12-16")).not.toContain(AVISO);
  });

  it("R-14: si alcanza lo disponible no avisa", async () => {
    expect(await html({ disponible: 300_000, inicio: "2026-12-01" }, "2026-12-16")).not.toContain(
      AVISO,
    );
  });
});

describe("R-02 (T-29): selector de plazo en medios meses", () => {
  type PropsSelector = Props & {
    "aria-invalid"?: boolean;
    "aria-describedby"?: string;
    value?: string;
  };

  function selector(valores: Partial<Required<FormularioPrestamo>>) {
    const arbol = CamposPrestamo({
      valores: { ...VALORES, ...valores },
      errores: {},
      hoy: "2026-12-16",
      vista: null,
      caja: Promise.resolve(null),
      alCambiar: vi.fn(),
      alFormatear: vi.fn(),
    });
    return {
      arbol,
      select: buscar(arbol, idCampoPrestamo("meses")) as ReactElement<PropsSelector> | null,
    };
  }

  function opciones(select: ReactElement<PropsSelector> | null): string[] {
    const hijos = [select?.props.children].flat(2) as ReactElement<{ value: string }>[];
    return hijos.map((o) => o.props.value);
  }

  it("semanal y quincenal ofrecen 1, 1,5 … 12 meses", () => {
    for (const frecuencia of ["semanal", "quincenal"]) {
      const valores = opciones(selector({ frecuencia }).select);
      expect(valores).toHaveLength(23);
      expect(valores.slice(0, 3)).toEqual(["1", "1.5", "2"]);
    }
  });

  it("mensual ofrece solo meses enteros", () => {
    expect(opciones(selector({ frecuencia: "mensual" }).select)).toEqual(
      Array.from({ length: 12 }, (_, i) => String(i + 1)),
    );
  });

  it("si tenía 1,5 y pasan a mensual, lo deja a la vista y avisa sin esperar a guardar", () => {
    const { arbol, select } = selector({ frecuencia: "mensual", meses: "1.5" });
    expect(select?.props.value).toBe("1.5");
    expect(opciones(select)).toContain("1.5");
    expect(select?.props["aria-invalid"]).toBe(true);
    expect(select?.props["aria-describedby"]).toBe(`${idCampoPrestamo("meses")}-error`);
    // <Mensajes id=… error=…> no se expande (no se monta nada): se busca su error en el árbol.
    const errores: string[] = [];
    (function recorrer(nodo: ReactNode) {
      if (Array.isArray(nodo)) return nodo.forEach(recorrer);
      if (!isValidElement<Props & { error?: string }>(nodo)) return;
      if (nodo.props.id === idCampoPrestamo("meses") && nodo.props.error) {
        errores.push(nodo.props.error);
      }
      recorrer(nodo.props.children);
    })(arbol);
    expect(errores).toEqual([
      "Con cuota mensual el plazo va en meses enteros: elige otro plazo o pago semanal o quincenal.",
    ]);
  });
});
