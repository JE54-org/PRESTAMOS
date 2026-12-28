// T-30 · R-09, R-14, R-17 (probador): el panel del administrador, renderizado en el servidor con la
// capa de acceso simulada. Las cifras de la caja salen del motor real (`resumenCaja`).
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { leerResumenCaja, listarMetas, leerResumenPanel } = vi.hoisted(() => ({
  leerResumenCaja: vi.fn(),
  listarMetas: vi.fn(),
  leerResumenPanel: vi.fn(),
}));
vi.mock("@/lib/servidor/caja", () => ({ leerResumenCaja }));
vi.mock("@/lib/servidor/metas", () => ({ listarMetas }));
vi.mock("@/lib/servidor/panel", () => ({ leerResumenPanel }));
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));

import { resumenCaja, type CicloCaja } from "@/lib/caja";
import { resumenPanel } from "@/lib/panel";
import { MODULOS_PANEL } from "@/lib/secciones-admin";
import Panel from "./page";

const HOY = "2026-12-23";

/** Préstamo de un trabajador: 1.000.000 al 20 % (100.000 son de él), con 600.000 abonados. */
const CICLO: CicloCaja = {
  prestamoId: "p-1",
  estado: "activo",
  ciclo: 1,
  total: 1_200_000,
  abonado: 600_000,
  entregado: 1_000_000,
  enCaja: true,
  abonadoEnCaja: 600_000,
  trabajadorId: "t-1",
  interesTrabajador: 100_000,
};
const CON_DEUDA = resumenCaja([CICLO], [{ tipo: "ingreso", valor: 2_000_000 }]);
const SIN_DEUDA = resumenCaja([], [{ tipo: "ingreso", valor: 2_000_000 }]);
const SIN_ABRIR = resumenCaja([], []);

async function render(): Promise<string> {
  const { prelude } = await prerenderToNodeStream(createElement(Panel));
  let html = "";
  for await (const trozo of prelude) html += String(trozo);
  // Los espacios duros de los pesos ("$ 0") pasan a normales.
  return html.replaceAll("<!-- -->", "").replace(/\u00a0/g, " ");
}

/** El texto de una cifra de "Tu dinero": el valor y su ayuda, sin etiquetas. */
function cifra(html: string, nombre: string): string {
  const celda = html.split(`<dt>${nombre}</dt>`)[1]?.split("</div>")[0];
  if (celda === undefined) throw new Error(`No está la cifra ${nombre}`);
  return celda.replace(/<\/dd>/g, " | ").replace(/<[^>]*>/g, "");
}

beforeEach(() => {
  // Solo la fecha: los temporizadores reales los usa el render.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${HOY}T12:00:00-05:00`) });
  leerResumenCaja.mockReset().mockResolvedValue(CON_DEUDA);
  listarMetas.mockReset().mockResolvedValue([]);
  leerResumenPanel.mockReset().mockResolvedValue({ hoy: HOY, resumen: resumenPanel([], HOY) });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
});

describe("T-30 · R-09, R-14: el dinero en el panel", () => {
  it("con deuda a los trabajadores, separa el efectivo de lo que hay para prestar", async () => {
    // Efectivo: 2.000.000 − 1.000.000 + 600.000. Del trabajador: 50.000 de lo ya cobrado.
    const html = await render();
    expect(cifra(html, "Dinero en la caja")).toBe(
      "$ 1.600.000 | Para prestar: $ 1.550.000 (el resto es de tus trabajadores) | ",
    );
    expect(html).toContain('href="/admin/caja"');
    expect(html).not.toContain("Registrar efectivo");
  });

  it("el total es lo disponible para prestar más lo que te deben, no el efectivo", async () => {
    const html = await render();
    expect(cifra(html, "Prestado")).toContain("$ 500.000");
    expect(cifra(html, "Te deben")).toContain("$ 550.000");
    expect(cifra(html, "Total")).toBe("$ 2.100.000 | Para prestar + te deben | ");
  });

  it("sin deuda con los trabajadores, no los menciona", async () => {
    leerResumenCaja.mockResolvedValue(SIN_DEUDA);
    expect(cifra(await render(), "Dinero en la caja")).toBe(
      "$ 2.000.000 | Para prestar: $ 2.000.000 | ",
    );
  });

  it("con la caja sin abrir, invita a registrar el efectivo", async () => {
    leerResumenCaja.mockResolvedValue(SIN_ABRIR);
    const html = await render();
    expect(cifra(html, "Dinero en la caja")).toBe(
      "$ 0 | Registra el efectivo que tienes hoy para verlo aquí | ",
    );
    expect(html).toContain('href="/admin/caja#movimiento-monto"');
    expect(html).toContain("Registrar efectivo");
    expect(html).not.toContain("Ver caja");
  });

  it("si falla la caja, avisa y el resto del panel sigue", async () => {
    leerResumenCaja.mockRejectedValue(new Error("sin base"));
    const html = await render();
    expect(html).toContain("No se pudo leer la caja en este momento.");
    expect(html).toContain("Quién te debe");
  });
});

describe("T-30: módulos y meta en el panel", () => {
  it("abre los módulos que no caben en la barra del celular", async () => {
    const modulos = (await render())
      .split('aria-labelledby="titulo-modulos"')[1]
      .split("</nav>")[0];
    for (const m of MODULOS_PANEL) expect(modulos).toContain(`href="${m.ruta}"`);
  });

  it("R-17: sin metas no muestra el bloque de la meta", async () => {
    const html = await render();
    expect(html).not.toContain('id="titulo-meta"');
    expect(html).not.toContain("Ponte una meta");
    expect(html).not.toContain("Ver metas");
  });

  it("R-17: con una meta vigente muestra su avance", async () => {
    listarMetas.mockResolvedValue([
      { id: "m-1", nombre: "Meta de prueba", monto: 4_100_000, fechaLimite: "2027-01-31" },
    ]);
    const html = await render();
    expect(html).toContain('id="titulo-meta"');
    expect(html).toContain("Meta de prueba");
    // Reunido = 1.550.000 disponibles + 500.000 prestados = la mitad.
    expect(html).toContain('aria-valuenow="50"');
  });

  it("R-17: si fallan los préstamos, la meta se muestra igual", async () => {
    listarMetas.mockResolvedValue([
      { id: "m-1", nombre: "Meta de prueba", monto: 4_100_000, fechaLimite: "2027-01-31" },
    ]);
    leerResumenPanel.mockRejectedValue(new Error("sin base"));
    const html = await render();
    expect(html).toContain("No se pudo leer los préstamos en este momento.");
    expect(html).toContain("Meta de prueba");
  });
});
