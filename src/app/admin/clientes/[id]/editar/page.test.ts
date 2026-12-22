// R-01 (T-27, probador): la página para corregir los datos del cliente, renderizada en el servidor con
// `react-dom/static` (sin navegador ni base; la capa de acceso simulada). Comprueba lo que la lógica
// pura no ve: "no encontrado", los datos guardados en los campos, que no haya aviso de PIN mientras
// la cédula no cambia y que el dueño no viaje en el formulario.
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { leerDatosCliente } = vi.hoisted(() => ({ leerDatosCliente: vi.fn() }));
vi.mock("@/lib/servidor/clientes", () => ({ leerDatosCliente, editarCliente: vi.fn() }));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));

import PaginaEditarCliente from "./page";

const CLIENTE = "00000000-0000-4000-8000-000000000e27";
const DATOS = {
  id: CLIENTE,
  cedula: "1053456789",
  nombre: "Ana Prueba",
  telefono: "3001234567",
  direccion: "Calle 10 # 4-20",
  barrio: "Centro",
};

async function render(id: string): Promise<string> {
  const { prelude } = await prerenderToNodeStream(
    createElement(PaginaEditarCliente, { params: Promise.resolve({ id }) } as never),
  );
  let html = "";
  for await (const trozo of prelude) html += String(trozo);
  return html.replaceAll("<!-- -->", "");
}

/** El atributo `value` del input con ese `name`, o null si no está. */
function valor(html: string, name: string): string | null {
  const input = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`));
  if (!input) return null;
  return input[0].match(/value="([^"]*)"/)?.[1] ?? "";
}

beforeEach(() => {
  leerDatosCliente.mockReset();
});

describe("T-27 (probador): página para editar el cliente", () => {
  it("R-01: un cliente que no existe (o id inválido) dice que no se encontró, sin formulario", async () => {
    leerDatosCliente.mockResolvedValue(null);
    const html = await render("nada");
    expect(leerDatosCliente).toHaveBeenCalledWith("nada");
    expect(html).toContain("No se encontró ese cliente.");
    expect(html).toContain('href="/admin/clientes"');
    expect(html).not.toContain("<form");
  });

  it("R-01: el formulario trae los datos guardados (la cédula con puntos) y vuelve a la ficha", async () => {
    leerDatosCliente.mockResolvedValue(DATOS);
    const html = await render(CLIENTE);
    expect(html).toContain("<form");
    expect(valor(html, "cedula")).toBe("1.053.456.789");
    expect(valor(html, "nombre")).toBe("Ana Prueba");
    expect(valor(html, "telefono")).toBe("3001234567");
    expect(valor(html, "direccion")).toBe("Calle 10 # 4-20");
    expect(valor(html, "barrio")).toBe("Centro");
    expect(html).toContain(`href="/admin/clientes/${CLIENTE}"`);
    expect(html).toContain("Guardar cambios");
  });

  it("R-01: con la cédula sin cambiar no hay aviso de PIN nuevo", async () => {
    leerDatosCliente.mockResolvedValue(DATOS);
    const html = await render(CLIENTE);
    expect(html).not.toContain("El PIN del cliente pasará a ser");
    expect(html).toContain("Su PIN son los últimos 4 números de la cédula.");
  });

  it("R-01: el dueño ni el id del cliente viajan en un campo del formulario", async () => {
    leerDatosCliente.mockResolvedValue(DATOS);
    const html = await render(CLIENTE);
    expect(html).not.toMatch(/name="trabajador"/);
    expect(valor(html, "id")).toBeNull();
    expect(valor(html, "cliente")).toBeNull();
  });
});
