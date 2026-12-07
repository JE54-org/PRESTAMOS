import { describe, expect, it } from "vitest";
import {
  cedulaAlEditar,
  formatearCedula,
  validarCedula,
  validarContrasena,
  validarCorreo,
  validarPin,
} from "./ingreso";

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

describe("R-07: formato de la cédula al escribirla", () => {
  it.each([
    ["", ""],
    ["1", "1"],
    ["123", "123"],
    ["1234", "1.234"],
    ["30123456", "30.123.456"],
    ["1053456789", "1.053.456.789"],
    ["1.053.456.789", "1.053.456.789"],
    ["10534567890", "10.534.567.890"],
  ])("%j → %j", (texto, esperado) => {
    expect(formatearCedula(texto)).toBe(esperado);
  });

  it("descarta letras, espacios, signos y dígitos que no son ASCII", () => {
    expect(formatearCedula(" 10a5-3,4 ")).toBe("10.534");
    expect(formatearCedula("１０５３")).toBe("");
  });

  it("conserva los ceros a la izquierda", () => {
    expect(formatearCedula("0012345")).toBe("0.012.345");
  });

  it("R-07: al borrar o agregar un dígito vuelve a agrupar desde la derecha", () => {
    expect(formatearCedula("1.053.456.78")).toBe("105.345.678");
    expect(formatearCedula("1.053.456.7890")).toBe("10.534.567.890");
    expect(formatearCedula("1.234.")).toBe("1.234");
    expect(formatearCedula(".")).toBe("");
  });

  it("R-07: aplicarla dos veces da lo mismo (pegar o reescribir no la daña)", () => {
    for (const texto of ["", "7", "1053456789", "\t30 123 456\n", "00.0"]) {
      const una = formatearCedula(texto);
      expect(formatearCedula(una)).toBe(una);
    }
  });

  it("lo que produce siempre lo acepta validarCedula con los mismos dígitos", () => {
    for (const texto of ["1", "1053456789", "0012345", "30 123 456"]) {
      const formateada = formatearCedula(texto);
      expect(validarCedula(formateada)).toEqual({ ok: true, valor: texto.replace(/\D/g, "") });
    }
  });
});

describe("R-07: borrar en la cédula formateada", () => {
  it("borrar el punto borra también el dígito anterior", () => {
    // "1.|234" + retroceso → el campo queda "1234" con el cursor en 1.
    expect(cedulaAlEditar("1.234", "1234", 1)).toBe("234");
    // "1.053.|456" + retroceso → "1.053456", cursor en 5.
    expect(cedulaAlEditar("1.053.456", "1.053456", 5)).toBe("105.456");
  });

  it("suprimir un punto (tecla Supr) borra el dígito de después", () => {
    // "1|.234" + Supr → "1234", cursor en 1.
    expect(cedulaAlEditar("1.234", "1234", 1, true)).toBe("134");
    expect(cedulaAlEditar("1.053|.456", "1.053456", 5, true)).toBe("105.356");
  });

  it("Supr con el cursor al final no inventa nada", () => {
    expect(cedulaAlEditar("1.", "1", 1, true)).toBe("1");
  });

  it("borrar un dígito vuelve a agrupar", () => {
    expect(cedulaAlEditar("1.234", "1.23", 4)).toBe("123");
    expect(cedulaAlEditar("1.053.456.789", "1.053.456.78", 12)).toBe("105.345.678");
  });

  it("escribir o pegar se formatea normal", () => {
    expect(cedulaAlEditar("123", "1234", 4)).toBe("1.234");
    expect(cedulaAlEditar("", "1053456789", 10)).toBe("1.053.456.789");
    expect(cedulaAlEditar("1.234", "1.2345", 6)).toBe("12.345");
  });

  it("con todo borrado queda vacío", () => {
    expect(cedulaAlEditar("1", "", 0)).toBe("");
  });

  it("borrar un punto con el cursor al inicio no inventa nada", () => {
    expect(cedulaAlEditar(".1", "1", 0)).toBe("1");
  });
});
