// T-30 · R-16 (probador): la pantalla de solicitudes, renderizada en el servidor con la capa de
// acceso simulada. La tarjeta se reemplaza por una que escribe lo que recibe: su aviso de caja se
// calcula en el navegador.
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  listarSolicitudesPendientes,
  listarCobrosPendientes,
  listarCambiosPendientes,
  cajaParaPrestar,
} = vi.hoisted(() => ({
  listarCambiosPendientes: vi.fn(),
  listarCobrosPendientes: vi.fn(),
  listarSolicitudesPendientes: vi.fn(),
  cajaParaPrestar: vi.fn(),
}));
vi.mock("@/lib/servidor/solicitudes", () => ({ listarSolicitudesPendientes }));
vi.mock("@/lib/servidor/cobros-trabajador", () => ({ listarCobrosPendientes }));
vi.mock("@/lib/servidor/solicitudes-cambio", () => ({ listarCambiosPendientes }));
vi.mock("./tarjeta-cambio", () => ({
  TarjetaCambio: (p: { cambio: { id: string }; hoy: string; caja: { inicio: string } | null }) =>
    `[cambio ${p.cambio.id} hoy=${p.hoy} caja=${p.caja?.inicio}]`,
}));
vi.mock("../trabajadores/tarjeta-cobro", () => ({
  TarjetaCobro: (p: { cobro: { id: string } }) => `[pago ${p.cobro.id}]`,
}));
vi.mock("@/lib/servidor/caja", () => ({ cajaParaPrestar }));
vi.mock("../trabajadores/tarjeta-solicitud", () => ({
  TarjetaSolicitud: (p: {
    solicitud: { id: string; clienteNuevo: boolean };
    disponible: number | null;
  }) => `[${p.solicitud.id} nuevo=${p.solicitud.clienteNuevo} disponible=${p.disponible}]`,
}));

import type { SolicitudPendiente } from "@/lib/servidor/solicitudes";
import PaginaSolicitudes from "./page";

function solicitud(id: string, clienteId: string | null): SolicitudPendiente {
  return {
    id,
    trabajadorId: "t-1",
    trabajador: "Beto",
    clienteId,
    cliente: { nombre: "Ana Prueba", cedula: "1053456789", telefono: null, barrio: null },
    capital: 300_000,
    meses: 1,
    frecuencia: "semanal",
    tasa: 2000,
    nota: null,
    fecha: "2026-12-20",
  };
}

async function render(onError?: (e: unknown) => void): Promise<string> {
  const { prelude } = await prerenderToNodeStream(createElement(PaginaSolicitudes), { onError });
  let html = "";
  for await (const trozo of prelude) html += String(trozo);
  return html.replaceAll("<!-- -->", "");
}

beforeEach(() => {
  listarSolicitudesPendientes.mockReset();
  listarCobrosPendientes.mockReset();
  listarCobrosPendientes.mockResolvedValue([]);
  listarCambiosPendientes.mockReset();
  listarCambiosPendientes.mockResolvedValue({ hoy: "2026-12-24", cambios: [] });
  cajaParaPrestar.mockReset();
  cajaParaPrestar.mockResolvedValue({ disponible: 500_000, inicio: "2026-12-01" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("T-30 · R-16: pantalla de solicitudes", () => {
  it("sin pendientes lo dice y lleva a Trabajadores", async () => {
    listarSolicitudesPendientes.mockResolvedValue([]);
    const html = await render();
    expect(html).toContain("No tienes solicitudes por aprobar.");
    expect(html).toContain('href="/admin/trabajadores"');
    expect(html).not.toContain('id="titulo-por-aprobar"');
  });

  it("con pendientes muestra cuántas son y una tarjeta por cada una, con lo disponible", async () => {
    listarSolicitudesPendientes.mockResolvedValue([solicitud("s-1", null), solicitud("s-2", "c")]);
    const html = await render();
    expect(html).toMatch(/Por aprobar <span[^>]*>2<\/span>/);
    // Lo disponible, no el efectivo: parte de la caja puede ser de los trabajadores.
    expect(html).toContain("[s-1 nuevo=true disponible=500000]");
    expect(html).toContain("[s-2 nuevo=false disponible=500000]");
    expect(html).not.toContain("No tienes solicitudes");
  });

  it("T-14b: los pagos salen antes que las solicitudes y cuentan en el total", async () => {
    listarSolicitudesPendientes.mockResolvedValue([solicitud("s-1", null)]);
    listarCobrosPendientes.mockResolvedValue([{ id: "p-1" }, { id: "p-2" }]);
    const html = await render();
    expect(html).toMatch(/Por aprobar <span[^>]*>3<\/span>/);
    expect(html.indexOf("[pago p-2]")).toBeGreaterThan(-1);
    expect(html.indexOf("[pago p-2]")).toBeLessThan(html.indexOf("[s-1"));
  });

  it("T-14b: solo con pagos pendientes no dice que no hay nada", async () => {
    listarSolicitudesPendientes.mockResolvedValue([]);
    listarCobrosPendientes.mockResolvedValue([{ id: "p-1" }]);
    const html = await render();
    expect(html).toContain("[pago p-1]");
    expect(html).not.toContain("No tienes solicitudes por aprobar.");
  });

  it("T-14b: si los pagos fallan, lo avisa y las solicitudes salen igual", async () => {
    listarSolicitudesPendientes.mockResolvedValue([solicitud("s-1", null)]);
    listarCobrosPendientes.mockRejectedValue(new Error("sin base"));
    const html = await render();
    expect(html).toContain("No se pudieron leer los pagos de los trabajadores.");
    expect(html).toContain("[s-1");
    listarSolicitudesPendientes.mockResolvedValue([]);
    expect(await render()).not.toContain("No tienes solicitudes por aprobar.");
  });

  it("si la caja falla, las solicitudes salen igual (sin aviso de caja)", async () => {
    listarSolicitudesPendientes.mockResolvedValue([solicitud("s-1", null)]);
    cajaParaPrestar.mockResolvedValue(null);
    expect(await render()).toContain("[s-1 nuevo=true disponible=null]");
  });

  it("T-32 · R-16: los cambios van entre los pagos y los créditos, y cuentan en el total", async () => {
    listarSolicitudesPendientes.mockResolvedValue([solicitud("s-1", null)]);
    listarCobrosPendientes.mockResolvedValue([{ id: "p-1" }]);
    listarCambiosPendientes.mockResolvedValue({ hoy: "2026-12-24", cambios: [{ id: "k-1" }] });
    const html = await render();
    expect(html).toMatch(/Por aprobar <span[^>]*>3<\/span>/);
    const cambio = html.indexOf("[cambio k-1 hoy=2026-12-24 caja=2026-12-01]");
    expect(cambio).toBeGreaterThan(html.indexOf("[pago p-1]"));
    expect(cambio).toBeLessThan(html.indexOf("[s-1"));
  });

  it("T-32: si los cambios fallan, lo avisa y el resto sale igual", async () => {
    listarSolicitudesPendientes.mockResolvedValue([solicitud("s-1", null)]);
    listarCambiosPendientes.mockRejectedValue(new Error("sin base"));
    const html = await render();
    expect(html).toContain("No se pudieron leer los cambios que pidieron");
    expect(html).toContain("[s-1");
  });

  it("T-32: si fallan las solicitudes de crédito, lo avisa, no dice que no hay y el resto sale", async () => {
    listarSolicitudesPendientes.mockRejectedValue(new Error("sin base"));
    listarCobrosPendientes.mockResolvedValue([{ id: "p-1" }]);
    const html = await render();
    expect(html).toContain("No se pudieron leer las solicitudes de crédito.");
    expect(html).toContain("[pago p-1]");
    listarCobrosPendientes.mockResolvedValue([]);
    expect(await render()).not.toContain("No tienes solicitudes por aprobar.");
  });

  it("R-12: el redirect de la caja (sin administrador) no se traga", async () => {
    const redireccion = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/;307;",
    });
    listarSolicitudesPendientes.mockResolvedValue([solicitud("s-1", null)]);
    cajaParaPrestar.mockRejectedValue(redireccion);
    const onError = vi.fn();
    const html = await render(onError);
    expect(onError.mock.calls[0]?.[0]).toBe(redireccion);
    expect(html).not.toContain("[s-1");
  });
});
