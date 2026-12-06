import { describe, expect, it } from "vitest";
import { validarCedula, validarContrasena, validarCorreo, validarPin } from "./ingreso";

describe("R-07: cédula del cliente", () => {
  it.each([
    ["1053456789", "1053456789"],
    ["1.053.456.789", "1053456789"],
    [" 30 123 456 ", "30123456"],
  ])("%j → %j", (texto, valor) => {
    expect(validarCedula(texto)).toEqual({ ok: true, valor });
  });

  it.each(["", "   ", "10-53", "abc123", "1053456789a"])("rechaza %j", (texto) => {
    expect(validarCedula(texto).ok).toBe(false);
  });

  it("R-07: sin nada escrito pide la cédula; con letras dice que solo lleva números", () => {
    expect(validarCedula(" . . ")).toEqual({ ok: false, error: "Escribe tu número de cédula." });
    expect(validarCedula("\t\n")).toEqual({ ok: false, error: "Escribe tu número de cédula." });
    expect(validarCedula("1,053,456")).toEqual({
      ok: false,
      error: "La cédula solo lleva números.",
    });
  });

  it.each(["-1053456789", "+1053456789", "1053456789\u00a0x", "１０５３"])(
    "R-07: rechaza signos y dígitos que no son ASCII %j",
    (texto) => {
      expect(validarCedula(texto)).toEqual({ ok: false, error: "La cédula solo lleva números." });
    },
  );

  it("R-07: conserva los ceros a la izquierda y acepta tabulaciones o saltos al pegarla", () => {
    expect(validarCedula("0012345")).toEqual({ ok: true, valor: "0012345" });
    expect(validarCedula("\t1053456789\n")).toEqual({ ok: true, valor: "1053456789" });
  });
});

describe("R-08: PIN de 4 dígitos", () => {
  it("acepta 4 dígitos, incluidos ceros a la izquierda", () => {
    expect(validarPin("0427")).toEqual({ ok: true, valor: "0427" });
  });

  it.each(["", "123", "12345", "12a4", " 1234", "1234 ", "1234\n", "12.4", "-123", "１２３４"])(
    "rechaza %j",
    (texto) => {
      expect(validarPin(texto)).toEqual({ ok: false, error: "El PIN tiene 4 números." });
    },
  );
});

describe("R-12: ingreso del administrador", () => {
  it("normaliza el correo", () => {
    expect(validarCorreo("  Dueno@Ejemplo.CO ")).toEqual({ ok: true, valor: "dueno@ejemplo.co" });
  });

  it.each(["", "dueno", "dueno@", "dueno@ejemplo", "a b@c.co"])("rechaza el correo %j", (t) => {
    expect(validarCorreo(t).ok).toBe(false);
  });

  it("R-12: acepta la forma mínima nombre@dominio.algo", () => {
    expect(validarCorreo("a@b.c")).toEqual({ ok: true, valor: "a@b.c" });
    expect(validarCorreo("\tDueno@Ejemplo.co\n")).toEqual({ ok: true, valor: "dueno@ejemplo.co" });
  });

  it.each(["@ejemplo.co", "dueno@@ejemplo.co", "dueno@.co", "dueno@ejemplo.", "dueno@ejemplo .co"])(
    "R-12: rechaza el correo %j con su mensaje",
    (t) => {
      expect(validarCorreo(t)).toEqual({ ok: false, error: "Escribe un correo válido." });
    },
  );

  it("R-12: la contraseña vacía da su mensaje; una de solo espacios no se toca", () => {
    expect(validarContrasena("")).toEqual({ ok: false, error: "Escribe tu contraseña." });
    expect(validarContrasena("   ")).toEqual({ ok: true, valor: "   " });
  });

  it("exige contraseña sin recortarla", () => {
    expect(validarContrasena("").ok).toBe(false);
    expect(validarContrasena(" clave ")).toEqual({ ok: true, valor: " clave " });
  });
});
