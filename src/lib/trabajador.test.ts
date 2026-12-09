// R-15: datos de un trabajador (T-13).
import { describe, expect, it } from "vitest";
import {
  esIdTrabajador,
  leerFormularioTrabajador,
  NOMBRE_TRABAJADOR_MAXIMO,
  validarTrabajador,
} from "./trabajador";

describe("R-15: validarTrabajador", () => {
  it("R-15: limpia el nombre y deja el teléfono en 10 dígitos", () => {
    expect(validarTrabajador({ nombre: "  Pedro   Gómez ", telefono: "+57 300 123 4567" })).toEqual(
      { ok: true, valor: { nombre: "Pedro Gómez", telefono: "3001234567" } },
    );
  });

  it("R-15: vacío → los dos errores a la vez", () => {
    expect(validarTrabajador({ nombre: "  ", telefono: "" })).toEqual({
      ok: false,
      errores: { nombre: "Escribe el nombre del trabajador.", telefono: "Escribe el teléfono." },
    });
  });

  it("R-15: nombre demasiado largo y teléfono incompleto", () => {
    const r = validarTrabajador({
      nombre: "a".repeat(NOMBRE_TRABAJADOR_MAXIMO + 1),
      telefono: "300 123",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.nombre).toMatch(/máximo 80/);
      expect(r.errores.telefono).toMatch(/10 números/);
    }
  });

  it("R-15: el nombre de 80 letras sí pasa", () => {
    const r = validarTrabajador({ nombre: "a".repeat(80), telefono: "3001234567" });
    expect(r.ok).toBe(true);
  });
});

describe("R-15: leerFormularioTrabajador y esIdTrabajador", () => {
  it("R-15: lo que falta o no es texto cuenta como vacío", () => {
    const f = new FormData();
    f.set("nombre", "Ana");
    f.set("telefono", new Blob(["x"]));
    expect(leerFormularioTrabajador(f)).toEqual({ nombre: "Ana", telefono: "" });
  });

  it("R-15: reconoce un uuid y rechaza lo demás", () => {
    expect(esIdTrabajador("00000000-0000-4000-b000-000000000001")).toBe(true);
    expect(esIdTrabajador("mío")).toBe(false);
    expect(esIdTrabajador("")).toBe(false);
    expect(esIdTrabajador("00000000-0000-4000-b000-000000000001; drop")).toBe(false);
  });
});
