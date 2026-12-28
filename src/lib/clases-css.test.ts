// T-30: toda clase `estilos.x` que usa una pantalla existe en su hoja *.module.css. Ni los tipos ni la
// compilación lo avisan: la pantalla sale sin formato (pasó con el resumen del trabajador).
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const IMPORTE = /import (\w+) from "([^"]+\.module\.css)"/g;

const pantallas = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
  (f) => f.endsWith(".tsx") && readFileSync(join(SRC, f), "utf8").includes('.module.css"'),
);

function clasesQueFaltan(archivo: string): string[] {
  const codigo = readFileSync(join(SRC, archivo), "utf8");
  const sinImportes = codigo.replace(IMPORTE, "");
  return [...codigo.matchAll(IMPORTE)].flatMap(([, nombre, ruta]) => {
    const hoja = ruta.startsWith("@/")
      ? join(SRC, ruta.slice(2))
      : resolve(SRC, dirname(archivo), ruta);
    const css = readFileSync(hoja, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const definidas = new Set([...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]));
    const usadas = [...sinImportes.matchAll(new RegExp(`\\b${nombre}\\.(\\w+)`, "g"))].map(
      (m) => m[1],
    );
    return usadas.filter((c) => !definidas.has(c)).map((c) => `${nombre}.${c}`);
  });
}

describe("T-30 · R-09, R-16: clases de las hojas de estilo", () => {
  it("encuentra pantallas que revisar", () => {
    expect(pantallas.length).toBeGreaterThan(20);
  });

  it.each(pantallas)("%s solo usa clases que existen", (archivo) => {
    expect(clasesQueFaltan(archivo)).toEqual([]);
  });
});
