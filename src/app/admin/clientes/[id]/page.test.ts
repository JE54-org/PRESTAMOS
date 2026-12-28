// R-01, R-04, R-05, R-15 (T-07d, probador): la página de la ficha del cliente, renderizada en el
// servidor con `react-dom/static` (sin navegador ni base; la capa de acceso simulada). Comprueba lo
// que la lógica pura no ve: "no encontrado", los atajos Abonar y Renovar con su enlace, el botón de
// préstamo nuevo y el bloqueo del cliente de un trabajador inactivo.
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { leerFichaCliente, leerParaEliminar, opcionesTrabajadores } = vi.hoisted(() => ({
  leerFichaCliente: vi.fn(),
  leerParaEliminar: vi.fn(),
  opcionesTrabajadores: vi.fn(),
}));
vi.mock("@/lib/servidor/clientes", () => ({ leerFichaCliente }));
vi.mock("@/lib/servidor/eliminar-prestamo", () => ({
  leerParaEliminar,
  eliminarPrestamo: vi.fn(),
}));
vi.mock("@/lib/servidor/trabajadores", () => ({ opcionesTrabajadores }));
// La sección "Cambiar dueño" importa su acción, que importa la sesión.
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

import { prestamoDeFicha, type PrestamoDelCliente } from "@/lib/ficha-cliente";
import type { FichaCliente } from "@/lib/servidor/clientes";
import PaginaFicha from "./page";

const CLIENTE = "00000000-0000-4000-8000-000000000e01";
const HOY = "2026-12-11";

function prestamo(extra: Partial<PrestamoDelCliente> = {}): PrestamoDelCliente {
  return {
    id: "p-activo",
    ciclo: 1,
    estado: "activo",
    capital: 300_000,
    total: 330_000,
    meses: 1,
    frecuencia: "semanal",
    tasa: 1000,
    desembolso: "2026-12-01",
    trabajador: null,
    cuotas: [1, 2, 3, 4].map((n) => ({
      numero: n,
      vence: `2026-12-${String(1 + 7 * n).padStart(2, "0")}`,
      valor: 82_500,
    })),
    abonos: [],
    ...extra,
  };
}

function ficha(extra: Partial<FichaCliente> = {}): FichaCliente {
  return {
    id: CLIENTE,
    cedula: "1053456789",
    nombre: "Ana Prueba",
    telefono: "3001234567",
    direccion: "Calle 10 # 4-20",
    barrio: "Centro",
    trabajador: null,
    prestamos: [],
    ...extra,
  };
}

async function render(id: string): Promise<string> {
  const { prelude } = await prerenderToNodeStream(
    createElement(PaginaFicha, { params: Promise.resolve({ id }) } as never),
  );
  let html = "";
  for await (const trozo of prelude) html += String(trozo);
  // Sin los separadores de texto de React (<!-- -->), para buscar frases enteras.
  return html.replaceAll("<!-- -->", "");
}

const enlace = (href: string) => `href="${href.replace(/&/g, "&amp;")}"`;

beforeEach(() => {
  leerFichaCliente.mockReset();
  leerParaEliminar.mockReset();
  leerParaEliminar.mockResolvedValue({});
  opcionesTrabajadores.mockReset();
  opcionesTrabajadores.mockResolvedValue([
    { id: "t-1", nombre: "Beto" },
    { id: "t-2", nombre: "Caro" },
  ]);
});

describe("T-07d (probador): página de la ficha", () => {
  it("R-01: un id inválido o inexistente muestra 'Cliente no encontrado' con el enlace a la lista", async () => {
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: null });
    const html = await render("no-es-un-id");
    expect(leerFichaCliente).toHaveBeenCalledWith("no-es-un-id");
    expect(html).toContain("Cliente no encontrado");
    expect(html).toContain(enlace("/admin/clientes"));
    expect(html).not.toContain("Nuevo préstamo");
    expect(html).not.toContain("Editar datos");
  });

  it("R-01: muestra los datos del cliente del dueño, Llamar y Nuevo préstamo", async () => {
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha() });
    const html = await render(CLIENTE);
    expect(html).toContain("Ana Prueba");
    expect(html).toContain("Cliente tuyo");
    expect(html).toContain("Calle 10 # 4-20");
    expect(html).toContain(enlace("tel:+573001234567"));
    expect(html).toContain(enlace(`/admin/clientes/${CLIENTE}/nuevo-prestamo`));
    expect(html).toContain("Todavía no tiene préstamos.");
  });

  it("R-01 (T-27): botón de WhatsApp del cliente en pestaña nueva; sin él si no es celular", async () => {
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha() });
    const html = await render(CLIENTE);
    expect(html).toMatch(
      /<a href="https:\/\/wa\.me\/573001234567" target="_blank" rel="noopener noreferrer"[^>]*aria-label="WhatsApp de Ana Prueba"/,
    );
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ telefono: "6012345678" }) });
    const fijo = await render(CLIENTE);
    expect(fijo).not.toContain("wa.me");
    // Probador T-27: sin enlace no queda un botón vacío (sin href) en la ficha.
    expect(fijo).not.toContain("WhatsApp de Ana Prueba");
    expect(fijo).toContain(enlace("tel:+576012345678"));
  });

  it("R-01 (T-27): tiene 'Editar datos', también si el trabajador está inactivo", async () => {
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha() });
    expect(await render(CLIENTE)).toContain(enlace(`/admin/clientes/${CLIENTE}/editar`));
    leerFichaCliente.mockResolvedValue({
      hoy: HOY,
      ficha: ficha({ trabajador: { id: "t-1", nombre: "Beto", activo: false } }),
    });
    const html = await render(CLIENTE);
    expect(html).toContain(enlace(`/admin/clientes/${CLIENTE}/editar`));
    expect(html).toContain("Editar datos");
  });

  it("R-04: Abonar y Renovar enlazan a su pantalla con el id del préstamo", async () => {
    const p = prestamoDeFicha(prestamo({ id: "p-1" }), "2026-12-05");
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos: [p] }) });
    const html = await render(CLIENTE);
    expect(html).toContain(enlace("/admin/abonar?prestamo=p-1"));
    expect(html).toContain(enlace("/admin/renovar?prestamo=p-1"));
    expect(html).toContain("Al día");
    expect(html).toContain("Próxima cuota");
  });

  it("R-04: un préstamo pagado o anulado no tiene atajos; el anulado no muestra 'Debe'", async () => {
    const pagado = prestamoDeFicha(
      prestamo({
        id: "p-pagado",
        estado: "pagado",
        abonos: [{ valor: 330_000, fecha: "2026-12-10" }],
      }),
      HOY,
    );
    const anulado = prestamoDeFicha(prestamo({ id: "p-anulado", estado: "anulado" }), HOY);
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos: [pagado] }) });
    const htmlPagado = await render(CLIENTE);
    expect(htmlPagado).not.toContain("/admin/abonar?");
    expect(htmlPagado).not.toContain("/admin/renovar?");
    expect(htmlPagado).toContain("Pagado");
    expect(htmlPagado).toContain("Debe");

    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos: [anulado] }) });
    const htmlAnulado = await render(CLIENTE);
    expect(htmlAnulado).not.toContain("/admin/abonar?");
    expect(htmlAnulado).not.toContain("/admin/renovar?");
    expect(htmlAnulado).toContain("Anulado");
    expect(htmlAnulado).not.toContain("<dt>Debe</dt>");
  });

  it("R-05: un préstamo en mora muestra los días, la cuota vencida y lo vencido", async () => {
    const p = prestamoDeFicha(prestamo(), HOY);
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos: [p] }) });
    const html = await render(CLIENTE);
    expect(html).toContain("En mora · 3 días");
    expect(html).toContain("Cuota vencida");
    expect(html).toContain("Vencido");
  });

  it("R-15: el préstamo de un trabajador inactivo ofrece Abonar pero no Renovar", async () => {
    const p = prestamoDeFicha(
      prestamo({ id: "p-2", trabajador: { nombre: "Beto", activo: false } }),
      "2026-12-05",
    );
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos: [p] }) });
    const html = await render(CLIENTE);
    expect(html).toContain(enlace("/admin/abonar?prestamo=p-2"));
    expect(html).not.toContain("/admin/renovar?");
  });

  it("R-15: el cliente de un trabajador inactivo no tiene 'Nuevo préstamo' y dice por qué", async () => {
    leerFichaCliente.mockResolvedValue({
      hoy: HOY,
      ficha: ficha({ trabajador: { id: "t-1", nombre: "Beto", activo: false } }),
    });
    const html = await render(CLIENTE);
    expect(html).toContain("De Beto (inactivo)");
    expect(html).not.toContain("/nuevo-prestamo");
    expect(html).toContain(
      "Beto ya no está activo: para darle un préstamo nuevo, pasa el cliente a ti o a otro trabajador en «Cambiar dueño».",
    );
  });

  it("R-15: el cliente de un trabajador activo sí tiene 'Nuevo préstamo'", async () => {
    leerFichaCliente.mockResolvedValue({
      hoy: HOY,
      ficha: ficha({ trabajador: { id: "t-1", nombre: "Beto", activo: true } }),
    });
    const html = await render(CLIENTE);
    expect(html).toContain("De Beto");
    expect(html).not.toContain("(inactivo)");
    expect(html).toContain(enlace(`/admin/clientes/${CLIENTE}/nuevo-prestamo`));
  });

  it("R-04: 'Debe en total' suma solo los préstamos activos", async () => {
    const a = prestamoDeFicha(prestamo({ id: "a" }), "2026-12-05");
    const b = prestamoDeFicha(
      prestamo({ id: "b", abonos: [{ valor: 30_000, fecha: "2026-12-02" }] }),
      "2026-12-05",
    );
    const pagadoConFaltante = prestamoDeFicha(
      prestamo({ id: "c", estado: "pagado", abonos: [{ valor: 300_000, fecha: "2026-12-10" }] }),
      "2026-12-05",
    );
    leerFichaCliente.mockResolvedValue({
      hoy: HOY,
      ficha: ficha({ prestamos: [a, b, pagadoConFaltante] }),
    });
    const html = await render(CLIENTE);
    // 330.000 + 300.000 = 630.000; el pagado con 30.000 de faltante no cuenta.
    expect(html).toMatch(/Debe en total<\/dt><dd[^>]*>\$\s?630\.000</);
    expect(html).toContain("2 activos de 3");
  });
});

describe("T-25: cambiar el dueño desde la ficha", () => {
  it("R-15: el cliente de un trabajador inactivo invita a cambiar el dueño: tú u otro activo", async () => {
    opcionesTrabajadores.mockResolvedValue([{ id: "t-2", nombre: "Caro" }]);
    leerFichaCliente.mockResolvedValue({
      hoy: HOY,
      ficha: ficha({ trabajador: { id: "t-1", nombre: "Beto", activo: false } }),
    });
    const html = await render(CLIENTE);
    expect(html).toContain('href="#cambiar-dueno"');
    expect(html).toContain('id="cambiar-dueno"');
    expect(html).toContain(">Tú (el dueño)</option>");
    expect(html).toContain(">Caro</option>");
    expect(html).not.toContain(">Beto</option>");
    expect(html).toContain("Revisar cambio");
  });

  it("R-15: un cliente tuyo se pasa solo a trabajadores (sin la opción 'Tú')", async () => {
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha() });
    const html = await render(CLIENTE);
    expect(html).not.toContain("Tú (el dueño)");
    expect(html).toContain(">Beto</option>");
    expect(html).toContain(">Caro</option>");
  });

  it("R-15: el cliente de un trabajador activo se pasa a ti o a otro, no a él mismo", async () => {
    leerFichaCliente.mockResolvedValue({
      hoy: HOY,
      ficha: ficha({ trabajador: { id: "t-1", nombre: "Beto", activo: true } }),
    });
    const html = await render(CLIENTE);
    expect(html).toContain(">Tú (el dueño)</option>");
    expect(html).not.toContain(">Beto</option>");
    expect(html).not.toContain('href="#cambiar-dueno"');
  });

  it("R-15: sin trabajadores activos, un cliente tuyo no tiene a quién pasarse", async () => {
    opcionesTrabajadores.mockResolvedValue([]);
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha() });
    const html = await render(CLIENTE);
    expect(html).toContain("No hay trabajadores activos a quien pasarlo.");
    expect(html).not.toContain("Revisar cambio");
  });

  it("R-15: si no se pudo leer la lista de trabajadores, lo dice", async () => {
    opcionesTrabajadores.mockResolvedValue(null);
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha() });
    expect(await render(CLIENTE)).toContain("No se pudo leer la lista de trabajadores.");
  });

  it("R-01: 'Cliente no encontrado' no ofrece cambiar el dueño", async () => {
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: null });
    expect(await render(CLIENTE)).not.toContain("Cambiar dueño");
  });
});

describe("T-33: eliminar un crédito desde la ficha", () => {
  const datos = {
    ciclo: 2,
    abonado: 80_000,
    evento: 41,
    entregado: 150_000,
    caja: { vuelve: 150_000, sale: 80_000 },
    porAprobar: { cantidad: 1, valor: 15_000 },
    cambios: { renovaciones: 1, anulaciones: 0 },
  };
  const plano = (html: string) => html.replace(/\u00a0|&nbsp;/g, " ");

  it("R-02: cada crédito, en cualquier estado, se puede eliminar", async () => {
    const estados = ["activo", "pagado", "anulado"] as const;
    const prestamos = estados.map((estado) =>
      prestamoDeFicha(prestamo({ id: `p-${estado}`, estado }), HOY),
    );
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos }) });
    leerParaEliminar.mockResolvedValue(Object.fromEntries(prestamos.map((p) => [p.id, datos])));
    const html = await render(CLIENTE);
    expect(leerParaEliminar).toHaveBeenCalledWith(["p-activo", "p-pagado", "p-anulado"]);
    expect(html.match(/<summary[^>]*>Eliminar crédito<\/summary>/g)).toHaveLength(3);
  });

  it("R-14: muestra lo entregado, lo abonado, la caja y los avisos, y manda lo visto", async () => {
    const p = prestamoDeFicha(
      prestamo({ id: "p-1", ciclo: 2, trabajador: { nombre: "Beto", activo: true } }),
      HOY,
    );
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos: [p] }) });
    leerParaEliminar.mockResolvedValue({ "p-1": datos });
    const html = plano(await render(CLIENTE));
    expect(html).toMatch(/Entregado en total<\/dt><dd[^>]*>\$ 150\.000</);
    expect(html).toMatch(/Abonado en total<\/dt><dd[^>]*>\$ 80\.000</);
    expect(html).toContain("el efectivo sube $ 70.000.");
    expect(html).toContain("Hay 1 pago del trabajador por aprobar ($ 15.000)");
    expect(html).toContain("El trabajador pidió renovarlo");
    expect(html).toContain("la caja mostraría dinero que no hay");
    expect(html).toContain("Los cierres de fechas pasadas pueden cambiar.");
    expect(html).toContain("Lo que ya le pagaste a Beto por este crédito queda como adelanto.");
    expect(html).toContain('name="ciclo" value="2"');
    expect(html).toContain('name="abonado" value="80000"');
    expect(html).toContain('name="pendiente" value="15000"');
    expect(html).toContain('name="evento" value="41"');
    // La confirmación es un segundo paso: de entrada no va en el formulario.
    expect(html).not.toContain('name="confirmar"');
    expect(html).not.toContain("Sí, eliminar");
  });

  it("R-02: un crédito del dueño no habla de adelantos; sin cifras no hay formulario", async () => {
    const p = prestamoDeFicha(prestamo({ id: "p-1" }), HOY);
    leerFichaCliente.mockResolvedValue({ hoy: HOY, ficha: ficha({ prestamos: [p] }) });
    leerParaEliminar.mockResolvedValue({ "p-1": datos });
    expect(await render(CLIENTE)).not.toContain("adelanto");
    leerParaEliminar.mockResolvedValue(null);
    const html = await render(CLIENTE);
    expect(html).toContain("No se pudieron leer las cifras de este crédito.");
    expect(html).not.toContain('name="abonado"');
    expect(html).toContain("Ana Prueba");
  });
});
