// T-32 · R-16: la lista de solicitudes del trabajador, con la capa de acceso simulada.
import { createElement } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  listarMisClientes: vi.fn(),
  listarMisSolicitudes: vi.fn(),
  listarMisCambios: vi.fn(),
}));
vi.mock("@/lib/servidor/area-trabajador", () => m);
vi.mock("@/lib/servidor/solicitudes-cambio", () => m);
vi.mock("./formulario-solicitud", () => ({ FormularioSolicitud: () => null }));
vi.mock("../boton-cancelar", () => ({
  BotonCancelar: (p: { origen: string; id: string }) => `[cancelar ${p.origen} ${p.id}]`,
}));

import { MOTIVO_CANCELADA } from "@/lib/cambio-trabajador";
import PaginaSolicitudes from "./page";

async function render(onError?: (e: unknown) => void): Promise<string> {
  const { prelude } = await prerenderToNodeStream(createElement(PaginaSolicitudes), { onError });
  let html = "";
  for await (const trozo of prelude) html += String(trozo);
  return html.replaceAll("<!-- -->", "");
}

const cambio = (campos: object) => ({
  id: "k-1",
  tipo: "datos_cliente",
  estado: "pendiente",
  cliente: "Ana Prueba",
  renovacion: null,
  cambios: [{ campo: "barrio", antes: "Centro", despues: "Chipre" }],
  pago: null,
  motivoRechazo: null,
  creadoEn: "2026-12-20T15:00:00Z",
  resueltoEn: null,
  ...campos,
});
const CREDITO = {
  id: "s-1",
  cliente: "Beto Prueba",
  clienteNuevo: true,
  capital: 300_000,
  meses: 1,
  frecuencia: "semanal",
  tasa: 2000,
  estado: "aprobada",
  motivoRechazo: null,
  creadoEn: "2026-12-23T15:00:00Z",
  resueltoEn: "2026-12-23T16:00:00Z",
};

beforeEach(() => {
  m.listarMisClientes.mockResolvedValue([]);
  m.listarMisSolicitudes.mockResolvedValue([CREDITO]);
  m.listarMisCambios.mockResolvedValue([]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("T-32 · R-16: solicitudes del trabajador", () => {
  it("las pendientes van primero y solo ellas se pueden cancelar", async () => {
    m.listarMisCambios.mockResolvedValue([cambio({})]);
    const html = await render();
    expect(html).toContain("[cancelar cambio k-1]");
    expect(html).not.toContain("[cancelar credito s-1]");
    expect(html.indexOf("Ana Prueba")).toBeLessThan(html.indexOf("Beto Prueba"));
    expect(html).toContain("Barrio: Chipre");
  });

  it("muestra el motivo del rechazo, y una cancelada dice Cancelada", async () => {
    m.listarMisCambios.mockResolvedValue([
      cambio({ estado: "rechazada", motivoRechazo: "No es así", resueltoEn: CREDITO.resueltoEn }),
      cambio({
        id: "k-2",
        estado: "rechazada",
        motivoRechazo: MOTIVO_CANCELADA,
        resueltoEn: CREDITO.resueltoEn,
      }),
    ]);
    const html = await render();
    expect(html).toContain("Motivo: No es así");
    expect(html).toContain("Cancelada");
    expect(html).not.toContain(MOTIVO_CANCELADA);
  });

  it("si una lectura falla, lo avisa y lo demás sale", async () => {
    m.listarMisCambios.mockRejectedValue(new Error("sin base"));
    const html = await render();
    expect(html).toContain("No se pudieron leer todas tus solicitudes.");
    expect(html).toContain("Beto Prueba");
    m.listarMisSolicitudes.mockResolvedValue([]);
    expect(await render()).not.toContain("Todavía no has pedido nada.");
  });

  it("R-12: el redirect de la sesión (sin trabajador) no se traga", async () => {
    const redireccion = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/;307;",
    });
    m.listarMisCambios.mockRejectedValue(redireccion);
    const onError = vi.fn();
    const html = await render(onError);
    expect(onError.mock.calls[0]?.[0]).toBe(redireccion);
    expect(html).not.toContain("Beto Prueba");
  });
});
