// T-30: menú del administrador, módulos del panel y sección activa.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MODULOS_PANEL, SECCIONES, seccionActiva } from "./secciones-admin";

describe("T-30 · R-09, R-10: secciones del administrador", () => {
  it.each([
    ["/admin", "/admin"],
    ["/admin/clientes", "/admin/clientes"],
    ["/admin/clientes/abc/nuevo-prestamo", "/admin/clientes"],
    ["/admin/caja/cierres", "/admin/caja"],
    ["/admin/renovar", "/admin/abonar"],
    ["/admin/solicitudes", "/admin/solicitudes"],
    ["/admin/metas", "/admin/metas"],
    ["/admin/otra", null],
    ["/admin/cajas", null],
    [null, null],
  ])("la sección activa de %s es %s", (ruta, esperada) => {
    expect(seccionActiva(ruta)).toBe(esperada);
  });

  it("la barra del celular lleva cinco secciones, con Panel de primera y Abonar en el centro", () => {
    const barra = SECCIONES.filter((s) => s.enBarra).map((s) => s.nombre);
    expect(barra).toEqual(["Panel", "Clientes", "Abonar", "Caja", "Solicitudes"]);
  });

  it("lo que no cabe en la barra del celular está en los módulos del panel", () => {
    const modulos = MODULOS_PANEL.map((m) => m.ruta);
    for (const s of SECCIONES.filter((x) => !x.enBarra)) expect(modulos).toContain(s.ruta);
  });

  it("cada enlace lleva a una pantalla que existe", () => {
    for (const { ruta } of [...SECCIONES, ...MODULOS_PANEL]) {
      const pagina = fileURLToPath(new URL(`../app${ruta}/page.tsx`, import.meta.url));
      expect(existsSync(pagina), ruta).toBe(true);
    }
  });
});
