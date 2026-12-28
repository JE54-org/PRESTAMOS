// T-30 (probador): todas las pantallas del administrador, salvo el panel, traen el botón de volver
// al panel. Se recorren las carpetas de /admin: una pantalla nueva sin el botón hace fallar la
// prueba. La sesión nunca responde, así que se ve lo que la pantalla muestra antes de los datos.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/servidor/sesion", () => ({
  requerirAdministrador: () => new Promise(() => {}),
}));

const ADMIN = fileURLToPath(new URL(".", import.meta.url));

/** Las pantallas ("caja/cierres/page.tsx") bajo /admin, sin el panel. */
const PANTALLAS = readdirSync(ADMIN, { recursive: true, encoding: "utf8" })
  .map((r) => r.replaceAll("\\", "/"))
  .filter((r) => r.endsWith("/page.tsx"))
  .sort();

/** Las pantallas internas vuelven además a su módulo. */
const MODULO_ANTERIOR: Record<string, { href: string; nombre: string }> = {
  "caja/cierres/page.tsx": { href: "/admin/caja", nombre: "Caja" },
  "clientes/[id]/page.tsx": { href: "/admin/clientes", nombre: "Clientes" },
  "clientes/[id]/editar/page.tsx": { href: "/admin/clientes", nombre: "Clientes" },
  "clientes/[id]/nuevo-prestamo/page.tsx": { href: "/admin/clientes", nombre: "Clientes" },
  "clientes/nuevo/page.tsx": { href: "/admin/clientes", nombre: "Clientes" },
};

async function render(pantalla: string): Promise<string> {
  const { default: Pagina } = (await import(/* @vite-ignore */ `${ADMIN}${pantalla}`)) as {
    default: ComponentType<Record<string, unknown>>;
  };
  return renderToStaticMarkup(
    createElement(Pagina, {
      params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000e01" }),
      searchParams: Promise.resolve({}),
    }),
  );
}

describe("T-30 · R-09, R-10: volver al panel desde cualquier módulo", () => {
  it("encuentra las pantallas, también las internas", () => {
    expect(PANTALLAS).toEqual(
      expect.arrayContaining(["solicitudes/page.tsx", ...Object.keys(MODULO_ANTERIOR)]),
    );
  });

  it.each(PANTALLAS)("%s tiene el botón Panel", async (pantalla) => {
    expect(await render(pantalla)).toMatch(/<a aria-label="Volver al panel"[^>]* href="\/admin">/);
  });

  it.each(Object.entries(MODULO_ANTERIOR))(
    "%s vuelve además a su módulo",
    async (pantalla, { href, nombre }) => {
      expect(await render(pantalla)).toMatch(
        new RegExp(`<a aria-label="Volver a ${nombre}"[^>]* href="${href}">`),
      );
    },
  );
});
