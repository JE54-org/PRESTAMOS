import { describe, expect, it } from "vitest";
import { girosRoseta, trazoRoseta } from "./guilloche";

/** Puntos [x, y] de un trazo "M.. L.. Z". */
function puntos(d: string): [number, number][] {
  return [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe("T-09: trazo de guilloché (firma visual)", () => {
  it("es un trazo cerrado con 8 puntos por onda por defecto", () => {
    const d = trazoRoseta({ radio: 50, amplitud: 5, ondas: 6 });
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(puntos(d)).toHaveLength(48);
    expect(d.match(/M/g)).toHaveLength(1);
  });

  it("respeta los pasos pedidos", () => {
    expect(puntos(trazoRoseta({ radio: 10, amplitud: 1, ondas: 2, pasos: 3 }))).toHaveLength(3);
  });

  it("el primer punto está sobre el eje x, en el radio medio", () => {
    const [[x, y]] = puntos(trazoRoseta({ radio: 80, amplitud: 12, ondas: 18 }));
    expect(x).toBe(80);
    expect(y).toBe(0);
  });

  it("todos los puntos quedan entre radio − amplitud y radio + amplitud", () => {
    const radio = 70;
    const amplitud = 9;
    for (const [x, y] of puntos(trazoRoseta({ radio, amplitud, ondas: 14 }))) {
      const r = Math.hypot(x, y);
      expect(r).toBeGreaterThanOrEqual(radio - amplitud - 0.1);
      expect(r).toBeLessThanOrEqual(radio + amplitud + 0.1);
    }
  });

  it("con amplitud 0 es un círculo", () => {
    for (const [x, y] of puntos(trazoRoseta({ radio: 30, amplitud: 0, ondas: 4 }))) {
      expect(Math.hypot(x, y)).toBeCloseTo(30, 0);
    }
  });

  it("la onda sube y baja: alcanza el máximo en un cuarto de onda", () => {
    // ondas = 1, pasos = 4 → t = 90°: ρ = radio + amplitud, en (0, ρ).
    const p = puntos(trazoRoseta({ radio: 10, amplitud: 2, ondas: 1, pasos: 4 }));
    expect(p[1]).toEqual([0, 12]);
    expect(p[3]).toEqual([0, -8]);
  });

  it("redondea a un decimal y no escribe -0", () => {
    const d = trazoRoseta({ radio: 33.333, amplitud: 1.111, ondas: 3 });
    expect(d).not.toMatch(/\d\.\d\d/);
    expect(d).not.toMatch(/-0[ LZ]/);
  });

  it("es determinista", () => {
    const o = { radio: 42, amplitud: 8, ondas: 12 };
    expect(trazoRoseta(o)).toBe(trazoRoseta(o));
  });

  it.each([
    [{ radio: 10, amplitud: 1, ondas: 0 }, /ondas/],
    [{ radio: 10, amplitud: 1, ondas: 2.5 }, /ondas/],
    [{ radio: 10, amplitud: 1, ondas: 2, pasos: 2 }, /pasos/],
    [{ radio: 10, amplitud: 1, ondas: 2, pasos: 7.5 }, /pasos/],
    [{ radio: 10, amplitud: 10, ondas: 2 }, /amplitud/],
    [{ radio: 10, amplitud: -1, ondas: 2 }, /amplitud/],
    [{ radio: Number.NaN, amplitud: 1, ondas: 2 }, /amplitud/],
    [{ radio: 10, amplitud: Number.POSITIVE_INFINITY, ondas: 2 }, /amplitud/],
    [{ radio: 10, amplitud: Number.NaN, ondas: 2 }, /amplitud/],
    [{ radio: Number.POSITIVE_INFINITY, amplitud: 1, ondas: 2 }, /amplitud/],
    [{ radio: 0, amplitud: 0, ondas: 2 }, /amplitud/],
    [{ radio: 10, amplitud: 1, ondas: Number.POSITIVE_INFINITY }, /ondas/],
    [{ radio: 10, amplitud: 1, ondas: 2, pasos: Number.NaN }, /pasos/],
  ])("rechaza parámetros inválidos %j", (opciones, mensaje) => {
    expect(() => trazoRoseta(opciones)).toThrow(mensaje);
  });

  it("borde: acepta una sola onda, 3 pasos y una amplitud apenas menor que el radio", () => {
    const d = trazoRoseta({ radio: 10, amplitud: 9.9, ondas: 1, pasos: 3 });
    expect(puntos(d)).toHaveLength(3);
    expect(d).toMatch(/^M[^ML]+L[^ML]+L[^ML]+Z$/);
  });

  it("escribe un solo M y una L por cada punto siguiente, sin -0 en ningún eje", () => {
    // ondas = 1, pasos = 4: los puntos en 90° y 270° tienen x ≈ ±1e-16, que redondea a 0.
    expect(trazoRoseta({ radio: 10, amplitud: 2, ondas: 1, pasos: 4 })).toBe(
      "M10 0L0 12L-10 0L0 -8Z",
    );
  });
});

describe("T-09: giros de la roseta", () => {
  it("reparte las capas dentro de una sola onda", () => {
    expect(girosRoseta(18, 4)).toEqual([0, 5, 10, 15]);
    expect(girosRoseta(12, 1)).toEqual([0]);
  });

  it("redondea a un decimal", () => {
    expect(girosRoseta(7, 3)).toEqual([0, 17.1, 34.3]);
  });

  it("borde: los giros no llegan a la siguiente onda y no hay -0", () => {
    const giros = girosRoseta(6, 5);
    expect(giros).toEqual([0, 12, 24, 36, 48]);
    expect(Math.max(...giros)).toBeLessThan(360 / 6);
    expect(Object.is(giros[0], 0)).toBe(true);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rechaza %j capas", (capas) => {
    expect(() => girosRoseta(12, capas)).toThrow(/capas/);
  });

  it.each([0, -3, 2.5, Number.NaN])("rechaza %j ondas", (ondas) => {
    expect(() => girosRoseta(ondas, 2)).toThrow(/ondas/);
  });
});
