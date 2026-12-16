// R-01, R-02, R-15 (T-07d, probador): la página "Nuevo préstamo" de un cliente que ya existe,
// renderizada en el servidor con `react-dom/static` (sin navegador ni base; la capa de acceso
// simulada). Comprueba el "no encontrado", el bloqueo del cliente de un trabajador inactivo, las
// tasas por defecto (del dueño 10 %; de un trabajador 20 % / 10 %) y que el formulario no tenga un
// campo para elegir el trabajador.
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { leerClienteParaPrestamo, crearPrestamoDeCliente, disponibleEnCaja } = vi.hoisted(() => ({
  leerClienteParaPrestamo: vi.fn(),
  crearPrestamoDeCliente: vi.fn(),
  disponibleEnCaja: vi.fn(),
}));
vi.mock("@/lib/servidor/clientes", () => ({ leerClienteParaPrestamo, crearPrestamoDeCliente }));
vi.mock("@/lib/servidor/caja", () => ({ disponibleEnCaja }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

import PaginaNuevoPrestamo from "./page";

const CLIENTE = "00000000-0000-4000-8000-000000000e02";
const TRABAJADOR = "00000000-0000-4000-b000-000000000e02";
const DEL_DUENO = { id: CLIENTE, nombre: "Ana", cedula: "1", barrio: "Centro", trabajador: null };

async function render(id: string): Promise<string> {
  const { prelude } = await prerenderToNodeStream(
    createElement(PaginaNuevoPrestamo, { params: Promise.resolve({ id }) } as never),
  );
  let html = "";
  for await (const trozo of prelude) html += String(trozo);
  // Sin los separadores de texto de React (<!-- -->), para buscar frases enteras.
  return html.replaceAll("<!-- -->", "");
}

/** El atributo `value` del input con ese `name`, o null si no está. */
function valor(html: string, name: string): string | null {
  const input = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`));
  if (!input) return null;
  return input[0].match(/value="([^"]*)"/)?.[1] ?? "";
}

beforeEach(() => {
  leerClienteParaPrestamo.mockReset();
  disponibleEnCaja.mockReset();
  disponibleEnCaja.mockResolvedValue(null);
});

describe("T-07d (probador): página del préstamo nuevo", () => {
  it("R-01: un cliente que no existe (o id inválido) dice que no se encontró, sin formulario", async () => {
    leerClienteParaPrestamo.mockResolvedValue(null);
    const html = await render("nada");
    expect(leerClienteParaPrestamo).toHaveBeenCalledWith("nada");
    expect(html).toContain("No se encontró ese cliente.");
    expect(html).not.toContain("<form");
  });

  it("R-02: a un cliente del dueño le ofrece el 10 % y no pide la tasa del dueño", async () => {
    leerClienteParaPrestamo.mockResolvedValue(DEL_DUENO);
    const html = await render(CLIENTE);
    expect(html).toContain("<form");
    expect(valor(html, "tasa")).toBe("10");
    expect(valor(html, "tasaDueno")).toBeNull();
    expect(html).toContain(`href="/admin/clientes/${CLIENTE}"`);
  });

  it("R-15: a un cliente de un trabajador le ofrece 20 % al cliente y 10 % para el dueño", async () => {
    leerClienteParaPrestamo.mockResolvedValue({
      ...DEL_DUENO,
      trabajador: { id: TRABAJADOR, nombre: "Beto", activo: true },
    });
    const html = await render(CLIENTE);
    expect(html).toContain("De Beto");
    expect(valor(html, "tasa")).toBe("20");
    expect(valor(html, "tasaDueno")).toBe("10");
  });

  it("R-15: el navegador no tiene un campo para elegir el trabajador", async () => {
    leerClienteParaPrestamo.mockResolvedValue({
      ...DEL_DUENO,
      trabajador: { id: TRABAJADOR, nombre: "Beto", activo: true },
    });
    const html = await render(CLIENTE);
    expect(html).not.toMatch(/name="trabajador"/);
    expect(html).not.toContain(TRABAJADOR);
  });

  it("R-01: el cliente no viaja en un campo del formulario (va atado a la acción)", async () => {
    leerClienteParaPrestamo.mockResolvedValue(DEL_DUENO);
    const html = await render(CLIENTE);
    expect(html).toContain("<form");
    expect(valor(html, "cliente")).toBeNull();
  });

  it("R-15: el cliente de un trabajador inactivo se bloquea con el aviso, sin formulario", async () => {
    leerClienteParaPrestamo.mockResolvedValue({
      ...DEL_DUENO,
      trabajador: { id: TRABAJADOR, nombre: "Beto", activo: false },
    });
    const html = await render(CLIENTE);
    expect(html).toContain(
      "Beto ya no está activo: para darle un préstamo nuevo, pasa el cliente a ti o a otro trabajador en «Cambiar dueño».",
    );
    expect(html).not.toContain("<form");
    expect(html).toContain("Volver a la ficha");
  });
});
