// T-26 (R-11), probador: los íconos de la app instalable salen como PNG del tamaño que promete
// el manifiesto (y el de iPhone de 180 px), sin levantar el servidor: se llama a cada route
// handler y se lee el ancho y el alto de la cabecera IHDR del PNG.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ICONOS_MANIFIESTO } from "@/lib/instalable";
import IconoApple, { contentType as tipoApple, size as tamanoApple } from "../apple-icon";
import { GET as get192 } from "./192.png/route";
import { GET as get512 } from "./512.png/route";
import { GET as getMaskable } from "./maskable-512.png/route";

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

type Png = { ancho: number; alto: number; tipoColor: number; bytes: Uint8Array };

async function leerPng(respuesta: Response): Promise<Png> {
  expect(respuesta.status).toBe(200);
  expect(respuesta.headers.get("content-type")).toBe("image/png");
  const bytes = new Uint8Array(await respuesta.arrayBuffer());
  expect([...bytes.slice(0, 8)]).toEqual(FIRMA_PNG);
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Primer bloque: largo (4) + "IHDR" (4) + ancho (4) + alto (4) + profundidad (1) + tipo de color (1).
  expect(String.fromCharCode(...bytes.slice(12, 16))).toBe("IHDR");
  return {
    ancho: vista.getUint32(16),
    alto: vista.getUint32(20),
    tipoColor: bytes[25],
    bytes,
  };
}

const HANDLERS: Record<string, () => Response> = {
  "/iconos/192.png": get192,
  "/iconos/512.png": get512,
  "/iconos/maskable-512.png": getMaskable,
};

describe("T-26 (probador): íconos de la app instalable", () => {
  it.each(ICONOS_MANIFIESTO.map((i) => [i.src, i.sizes] as const))(
    "R-11: %s es un PNG de %s",
    async (src, sizes) => {
      const get = HANDLERS[src];
      expect(get, `falta el handler de ${src} en la prueba`).toBeTypeOf("function");
      const png = await leerPng(get());
      expect(`${png.ancho}x${png.alto}`).toBe(sizes);
    },
    30_000,
  );

  it("R-11: la carpeta de íconos no tiene rutas que el manifiesto no nombre (ni al revés)", () => {
    const carpeta = fileURLToPath(new URL(".", import.meta.url));
    const rutas = readdirSync(carpeta, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => `/iconos/${d.name}`)
      .sort();
    expect(rutas).toEqual(ICONOS_MANIFIESTO.map((i) => i.src).sort());
    expect(Object.keys(HANDLERS).sort()).toEqual(rutas);
  });

  it("R-11: el ícono recortable (maskable) es distinto del de uso general del mismo tamaño", async () => {
    const general = await leerPng(get512());
    const recortable = await leerPng(getMaskable());
    expect(Buffer.from(recortable.bytes).equals(Buffer.from(general.bytes))).toBe(false);
  }, 30_000);

  it("R-11: ícono de iPhone (apple-icon) PNG de 180 × 180", async () => {
    expect(tamanoApple).toEqual({ width: 180, height: 180 });
    expect(tipoApple).toBe("image/png");
    const png = await leerPng(IconoApple());
    expect(png.ancho).toBe(180);
    expect(png.alto).toBe(180);
  }, 30_000);
});
