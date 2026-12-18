// T-26 (R-11), probador: metadatos del layout para instalar la app en iPhone y iPad (Safari no
// lee el manifiesto para el modo app: usa las etiquetas apple-mobile-web-app-*).
import { describe, expect, it } from "vitest";
import manifest from "./manifest";
import { metadata, viewport } from "./layout";

describe("T-26 (probador): metadatos de la app instalable en el layout", () => {
  it("R-11: appleWebApp abre sin barra de Safari con el nombre de la app", () => {
    const apple = metadata.appleWebApp;
    expect(apple).toBeTypeOf("object");
    if (typeof apple !== "object" || apple === null) return;
    expect(apple.capable).toBe(true);
    expect(apple.title).toBe(manifest().name);
    expect(["default", "black", "black-translucent"]).toContain(apple.statusBarStyle);
  });

  it("R-11: el nombre de la aplicación coincide con el del manifiesto", () => {
    expect(metadata.applicationName).toBe(manifest().name);
  });

  it("R-11: el color de tema del layout es el del manifiesto", () => {
    const tema = viewport.themeColor;
    const colores = Array.isArray(tema)
      ? tema.map((t) => (typeof t === "string" ? t : t.color))
      : [tema];
    expect(colores).toContain(manifest().theme_color);
  });
});
