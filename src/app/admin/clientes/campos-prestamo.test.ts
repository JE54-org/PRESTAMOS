// R-02 (T-07b, T-07d): al salir del campo monto se ponen los puntos de miles sin que eso cuente como
// corrección; el error de un monto inválido (p. ej. sobre el máximo) sigue a la vista. Sin librería
// de componentes: se llama a `CamposPrestamo` como función y se usa el `onBlur` del input.
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { FormularioPrestamo } from "@/lib/nuevo-prestamo";
import { montoAlSalir } from "@/lib/nuevo-prestamo";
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
    disponible: Promise.resolve(null),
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
