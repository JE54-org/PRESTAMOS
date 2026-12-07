import { describe, expect, it } from "vitest";
import {
  coincideCliente,
  enlaceTelefono,
  formatearTelefono,
  leerFormularioCliente,
  limpiarCedula,
  limpiarTelefono,
  pinDeCedula,
  validarCliente,
} from "./cliente";

const BUENO = {
  cedula: "1.053.456.789",
  nombre: "  Rosa   Benítez ",
  telefono: "300 123 4567",
  direccion: "Calle 10 # 4-20",
  barrio: "La Esperanza",
};

describe("limpiarCedula", () => {
  it("quita puntos y espacios y deja solo los dígitos", () => {
    expect(limpiarCedula("1.053 456.789")).toEqual({ ok: true, valor: "1053456789" });
  });
  it("conserva los ceros a la izquierda", () => {
    expect(limpiarCedula("0012")).toEqual({ ok: true, valor: "0012" });
  });
  it("rechaza vacía, con letras, muy corta o muy larga", () => {
    expect(limpiarCedula(" ").ok).toBe(false);
    expect(limpiarCedula("12a4").ok).toBe(false);
    expect(limpiarCedula("123").ok).toBe(false);
    expect(limpiarCedula("1234567890123").ok).toBe(false);
  });
  it("acepta los límites de 4 y 12 dígitos", () => {
    expect(limpiarCedula("1234").ok).toBe(true);
    expect(limpiarCedula("123456789012").ok).toBe(true);
  });
  it("rechaza dígitos que no son ASCII", () => {
    expect(limpiarCedula("١٢٣٤").ok).toBe(false);
  });
});

describe("limpiarTelefono", () => {
  it("deja 10 dígitos desde varias formas de escribirlo", () => {
    for (const t of [
      "3001234567",
      "300 123 4567",
      "300-123-4567",
      "(300) 1234567",
      "+57 300 123 4567",
      "573001234567",
    ]) {
      expect(limpiarTelefono(t)).toEqual({ ok: true, valor: "3001234567" });
    }
  });
  it("acepta un fijo con indicativo 60X", () => {
    expect(limpiarTelefono("601 234 5678")).toEqual({ ok: true, valor: "6012345678" });
  });
  it("rechaza vacío, corto, largo o con letras", () => {
    expect(limpiarTelefono("").ok).toBe(false);
    expect(limpiarTelefono("300123456").ok).toBe(false);
    expect(limpiarTelefono("30012345678").ok).toBe(false);
    expect(limpiarTelefono("300abc4567").ok).toBe(false);
  });
  it("no quita un 57 que es parte de un número de 10 dígitos", () => {
    expect(limpiarTelefono("5712345678")).toEqual({ ok: true, valor: "5712345678" });
  });
});

describe("validarCliente", () => {
  it("devuelve los datos limpios cuando todo está bien", () => {
    expect(validarCliente(BUENO)).toEqual({
      ok: true,
      valor: {
        cedula: "1053456789",
        nombre: "Rosa Benítez",
        telefono: "3001234567",
        direccion: "Calle 10 # 4-20",
        barrio: "La Esperanza",
      },
    });
  });

  it("devuelve un error por cada campo malo, todos a la vez", () => {
    const r = validarCliente({ cedula: "", nombre: " ", telefono: "1", direccion: "", barrio: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errores).sort()).toEqual([
        "barrio",
        "cedula",
        "direccion",
        "nombre",
        "telefono",
      ]);
    }
  });

  it("solo marca el campo malo", () => {
    const r = validarCliente({ ...BUENO, barrio: "   " });
    expect(r).toEqual({ ok: false, errores: { barrio: "Escribe el barrio." } });
  });

  it("limita el largo de los textos libres", () => {
    expect(validarCliente({ ...BUENO, nombre: "a".repeat(80) }).ok).toBe(true);
    expect(validarCliente({ ...BUENO, nombre: "a".repeat(81) }).ok).toBe(false);
    expect(validarCliente({ ...BUENO, direccion: "a".repeat(121) }).ok).toBe(false);
    expect(validarCliente({ ...BUENO, barrio: "a".repeat(61) }).ok).toBe(false);
  });
});

describe("leerFormularioCliente", () => {
  it("lee los cinco campos y cuenta como vacío lo que falta o no es texto", () => {
    const f = new FormData();
    f.set("cedula", "1234");
    f.set("nombre", new Blob(["x"]));
    f.set("$ACTION_ID_x", "algo");
    expect(leerFormularioCliente(f)).toEqual({
      cedula: "1234",
      nombre: "",
      telefono: "",
      direccion: "",
      barrio: "",
    });
  });
});

describe("coincideCliente", () => {
  const c = { cedula: "1053456789", nombre: "Rosa Benítez", barrio: "La Esperanza" };
  it("sin búsqueda muestra todos", () => {
    expect(coincideCliente(c, "  ")).toBe(true);
  });
  it("busca por nombre sin tildes ni mayúsculas", () => {
    expect(coincideCliente(c, "BENITEZ")).toBe(true);
    expect(coincideCliente(c, "marta")).toBe(false);
  });
  it("busca por barrio", () => {
    expect(coincideCliente(c, "esperanza")).toBe(true);
  });
  it("busca por parte de la cédula, con o sin puntos", () => {
    expect(coincideCliente(c, "456.789")).toBe(true);
    expect(coincideCliente(c, "999")).toBe(false);
  });
});

describe("pinDeCedula", () => {
  it("son los últimos 4 dígitos", () => {
    expect(pinDeCedula("1053456789")).toBe("6789");
  });
});

describe("R-01: bordes y mensajes de la cédula", () => {
  it("R-01: cada rechazo trae su mensaje", () => {
    expect(limpiarCedula("")).toEqual({ ok: false, error: "Escribe el número de cédula." });
    expect(limpiarCedula(". .")).toEqual({ ok: false, error: "Escribe el número de cédula." });
    expect(limpiarCedula("12a4")).toEqual({ ok: false, error: "La cédula solo lleva números." });
    expect(limpiarCedula("123")).toEqual({
      ok: false,
      error: "La cédula tiene entre 4 y 12 números.",
    });
    expect(limpiarCedula("1234567890123")).toEqual({
      ok: false,
      error: "La cédula tiene entre 4 y 12 números.",
    });
  });
  it("R-01: quita tabulaciones y saltos de línea pegados con la cédula", () => {
    expect(limpiarCedula("\t1053456789\n")).toEqual({ ok: true, valor: "1053456789" });
  });
  it("R-01: rechaza otros separadores (guion, coma) y el signo menos", () => {
    expect(limpiarCedula("1053-456").ok).toBe(false);
    expect(limpiarCedula("1,053,456").ok).toBe(false);
    expect(limpiarCedula("-12345").ok).toBe(false);
  });
  it("R-01: los puntos no cuentan para el largo", () => {
    expect(limpiarCedula("1.2.3").ok).toBe(false);
    expect(limpiarCedula("123.456.789.012")).toEqual({ ok: true, valor: "123456789012" });
  });
});

describe("R-01: bordes y mensajes del teléfono", () => {
  it("R-01: cada rechazo trae su mensaje", () => {
    expect(limpiarTelefono("  ")).toEqual({ ok: false, error: "Escribe el teléfono." });
    expect(limpiarTelefono("300")).toEqual({
      ok: false,
      error: "El teléfono tiene 10 números, como 300 123 4567.",
    });
  });
  it("R-01: +57 pegado al número y fijo con +57", () => {
    expect(limpiarTelefono("+573001234567")).toEqual({ ok: true, valor: "3001234567" });
    expect(limpiarTelefono("+57 (601) 234-5678")).toEqual({ ok: true, valor: "6012345678" });
  });
  it("R-01: rechaza +57 con un número de largo equivocado", () => {
    expect(limpiarTelefono("+57300123456").ok).toBe(false);
    expect(limpiarTelefono("+5730012345678").ok).toBe(false);
  });
  it("R-01: un 57 inicial solo se quita si quedan exactamente 10 dígitos", () => {
    expect(limpiarTelefono("57300123456").ok).toBe(false);
    expect(limpiarTelefono("5730012345678").ok).toBe(false);
  });
  it("R-01: rechaza otro indicativo de país y otros signos", () => {
    expect(limpiarTelefono("+1 300 123 4567").ok).toBe(false);
    expect(limpiarTelefono("300.123.4567").ok).toBe(false);
  });
  it("R-01: rechaza dígitos que no son ASCII", () => {
    expect(limpiarTelefono("３００１２３４５６７").ok).toBe(false);
  });
});

describe("R-01: bordes y mensajes de validarCliente", () => {
  it("R-01: acepta el largo máximo exacto de dirección y barrio", () => {
    expect(validarCliente({ ...BUENO, direccion: "a".repeat(120) }).ok).toBe(true);
    expect(validarCliente({ ...BUENO, barrio: "a".repeat(60) }).ok).toBe(true);
  });
  it("R-01: el largo se mide después de recortar y juntar espacios", () => {
    const nombre = `  ${"a".repeat(40)}     ${"b".repeat(39)}  `;
    const r = validarCliente({ ...BUENO, nombre });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.valor.nombre).toBe(`${"a".repeat(40)} ${"b".repeat(39)}`);
  });
  it("R-01: limpia los espacios de dirección y barrio", () => {
    const r = validarCliente({
      ...BUENO,
      direccion: " Calle  10\t# 4-20 ",
      barrio: "\nLa  Esperanza ",
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.valor.direccion).toBe("Calle 10 # 4-20");
      expect(r.valor.barrio).toBe("La Esperanza");
    }
  });
  it("R-01: el mensaje de cada campo", () => {
    expect(
      validarCliente({ cedula: "", nombre: "", telefono: "", direccion: "", barrio: "" }),
    ).toEqual({
      ok: false,
      errores: {
        cedula: "Escribe el número de cédula.",
        nombre: "Escribe el nombre completo.",
        telefono: "Escribe el teléfono.",
        direccion: "Escribe la dirección.",
        barrio: "Escribe el barrio.",
      },
    });
  });
  it("R-01: el mensaje de largo de cada texto libre", () => {
    expect(
      validarCliente({
        ...BUENO,
        nombre: "a".repeat(81),
        direccion: "a".repeat(121),
        barrio: "a".repeat(61),
      }),
    ).toEqual({
      ok: false,
      errores: {
        nombre: "El nombre tiene máximo 80 letras.",
        direccion: "La dirección tiene máximo 120 letras.",
        barrio: "El barrio tiene máximo 60 letras.",
      },
    });
  });
  it("R-01: una cédula o un teléfono malos solo marcan su campo", () => {
    expect(validarCliente({ ...BUENO, cedula: "12" })).toEqual({
      ok: false,
      errores: { cedula: "La cédula tiene entre 4 y 12 números." },
    });
    expect(validarCliente({ ...BUENO, telefono: "abc" })).toEqual({
      ok: false,
      errores: { telefono: "El teléfono tiene 10 números, como 300 123 4567." },
    });
  });
});

describe("R-01: lectura del formulario completo", () => {
  it("R-01: lee los cinco campos tal cual, sin limpiarlos", () => {
    const f = new FormData();
    for (const [k, v] of Object.entries(BUENO)) f.set(k, v);
    expect(leerFormularioCliente(f)).toEqual(BUENO);
  });
});

describe("R-01: bordes del buscador", () => {
  const c = { cedula: "1053456789", nombre: "Rosa Benitez", barrio: "Santa Bárbara" };
  it("R-01: la búsqueda con tilde encuentra el nombre sin tilde y viceversa", () => {
    expect(coincideCliente(c, "Benítez")).toBe(true);
    expect(coincideCliente(c, "barbara")).toBe(true);
  });
  it("R-01: la cédula se busca también con espacios", () => {
    expect(coincideCliente(c, " 456 789 ")).toBe(true);
  });
  it("R-01: una búsqueda de números no busca en el nombre ni el barrio", () => {
    const conNumero = { cedula: "9999", nombre: "Ana 123", barrio: "Barrio 7" };
    expect(coincideCliente(conNumero, "123")).toBe(false);
    expect(coincideCliente(conNumero, "99")).toBe(true);
  });
  it("R-01: números con letras se buscan en el nombre o el barrio", () => {
    const conNumero = { cedula: "9999", nombre: "Ana", barrio: "Barrio 7 de agosto" };
    expect(coincideCliente(conNumero, "7 de")).toBe(true);
  });
});

describe("R-01: bordes del PIN", () => {
  it("R-01: conserva ceros y sirve con la cédula mínima", () => {
    expect(pinDeCedula("1234")).toBe("1234");
    expect(pinDeCedula("98760012")).toBe("0012");
  });
});

describe("formatearTelefono", () => {
  it("agrupa 10 dígitos como 300 123 4567", () => {
    expect(formatearTelefono("3001234567")).toBe("300 123 4567");
  });
  it("deja igual un teléfono que no tiene 10 dígitos", () => {
    expect(formatearTelefono("12345")).toBe("12345");
    expect(formatearTelefono("+1 555 0100")).toBe("+1 555 0100");
  });
});

describe("enlaceTelefono", () => {
  it("antepone +57 a un teléfono de 10 dígitos", () => {
    expect(enlaceTelefono("3001234567")).toBe("tel:+573001234567");
  });
  it("no duplica el indicativo de un teléfono guardado con otro formato", () => {
    expect(enlaceTelefono("+57 300 123 4567")).toBe("tel:+573001234567");
    expect(enlaceTelefono("+1 (555) 0100")).toBe("tel:+15550100");
  });
});
