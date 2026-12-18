// T-26 (R-11): el manifiesto deja instalar la app con el nombre, los colores y los íconos de la
// marca, y cada ícono que nombra tiene su ruta.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

const m = manifest();
const carpetaApp = fileURLToPath(new URL(".", import.meta.url));

describe("T-26: manifiesto de la app instalable", () => {
  it("R-11: nombre, idioma y modo app (sin barra del navegador)", () => {
    expect(m.name).toBe("Préstamos JE");
    expect(m.short_name).toBeTruthy();
    expect(m.short_name!.length).toBeLessThanOrEqual(12);
    expect(m.description).toBeTruthy();
    expect(m.lang).toBe("es-CO");
    expect(m.display).toBe("standalone");
  });

  it("R-11: id, inicio y alcance en la raíz; el inicio cae dentro del alcance", () => {
    expect(m.id).toBe("/");
    expect(m.start_url).toBe("/");
    expect(m.scope).toBe("/");
    expect(m.start_url!.startsWith(m.scope!)).toBe(true);
  });

  it("R-11: colores de la marca (verde billete, el mismo themeColor del layout)", () => {
    expect(m.theme_color).toBe("#00463c");
    expect(m.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("R-11: íconos PNG de 192 y 512 para uso general y uno de 512 recortable (maskable)", () => {
    const iconos = m.icons ?? [];
    const de = (sizes: string, purpose: string) =>
      iconos.filter((i) => i.sizes === sizes && i.purpose === purpose && i.type === "image/png");
    expect(de("192x192", "any")).toHaveLength(1);
    expect(de("512x512", "any")).toHaveLength(1);
    expect(de("512x512", "maskable")).toHaveLength(1);
  });

  it.each((m.icons ?? []).map((i) => i.src))(
    "R-11: el ícono %s tiene su route handler en src/app",
    (src) => {
      expect(src.startsWith("/")).toBe(true);
      expect(existsSync(`${carpetaApp}${src.slice(1)}/route.ts`)).toBe(true);
    },
  );
});
