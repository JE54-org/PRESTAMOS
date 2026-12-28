// T-30 (probador): el menú del administrador y la franja de solicitudes, renderizados en el servidor.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { contarSolicitudesPendientes } = vi.hoisted(() => ({
  contarSolicitudesPendientes: vi.fn(),
}));
vi.mock("@/lib/servidor/cobros-trabajador", () => ({ contarCobrosPendientes: async () => 0 }));
vi.mock("@/lib/servidor/solicitudes", () => ({ contarSolicitudesPendientes }));
vi.mock("@/lib/servidor/solicitudes-cambio", () => ({ contarCambiosPendientes: async () => 0 }));

import { SECCIONES } from "@/lib/secciones-admin";
import { AvisoSolicitudes } from "./aviso-solicitudes";
import { EnlacesNavegacion } from "./navegacion";

/** Los enlaces del menú, cada uno con sus atributos y su contenido. */
const enlaces = (ruta: string | null, contadores = {}) =>
  renderToStaticMarkup(createElement(EnlacesNavegacion, { ruta, contadores })).match(
    /<a .*?<\/a>/g,
  ) ?? [];

describe("T-30 · R-09, R-16: menú del administrador", () => {
  it("marca solo la sección de la pantalla actual", () => {
    const activos = enlaces("/admin/caja/cierres").filter((e) => e.includes('aria-current="page"'));
    expect(activos).toHaveLength(1);
    expect(activos[0]).toContain('href="/admin/caja"');
    expect(enlaces(null).join("")).not.toContain("aria-current");
  });

  it("marca como solo de PC las secciones que no van en la barra del celular", () => {
    const soloPc = enlaces("/admin").map((e) => e.includes("data-solo-pc"));
    expect(soloPc).toEqual(SECCIONES.map((s) => !s.enBarra));
  });

  it("cada contador sale en su sección", () => {
    const con = enlaces("/admin", { panel: "[cobros]", solicitudes: "[por aprobar]" });
    const donde = (texto: string) => con.filter((e) => e.includes(texto));
    expect(donde("[cobros]")).toEqual([expect.stringContaining('href="/admin"')]);
    expect(donde("[por aprobar]")).toEqual([expect.stringContaining('href="/admin/solicitudes"')]);
  });

  it("R-16: la franja de solicitudes lleva al módulo Solicitudes", async () => {
    contarSolicitudesPendientes.mockResolvedValue(2);
    const html = renderToStaticMarkup(await AvisoSolicitudes());
    expect(html).toContain('href="/admin/solicitudes"');
    expect(html).toContain("Tienes 2 solicitudes de crédito por aprobar");
  });
});
