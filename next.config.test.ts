// T-08a (R-13): next.config.ts declara los encabezados de seguridad para todas las rutas y conserva
// la redirección del simulador. La prueba en el servidor compilado (`next start`) es manual.
import { describe, expect, it } from "vitest";
import nextConfig from "./next.config";

async function encabezados() {
  const reglas = (await nextConfig.headers?.()) ?? [];
  return reglas;
}

describe("T-08a: encabezados de seguridad en next.config.ts", () => {
  it("R-13: una sola regla que cubre todas las rutas (/:path*)", async () => {
    const reglas = await encabezados();
    expect(reglas.map((r) => r.source)).toEqual(["/:path*"]);
  });

  it("R-13: declara los cuatro encabezados con sus valores", async () => {
    const [regla] = await encabezados();
    const mapa = Object.fromEntries(regla.headers.map((h) => [h.key, h.value]));
    expect(mapa).toEqual({
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), browsing-topics=()",
    });
  });

  it("R-13: la regla no tiene condiciones que la apaguen en algunas peticiones", async () => {
    const [regla] = await encabezados();
    expect(regla).not.toHaveProperty("has");
    expect(regla).not.toHaveProperty("missing");
  });

  it("T-09: se conserva la redirección temporal de /simulador", async () => {
    expect(await nextConfig.redirects?.()).toEqual([
      { source: "/simulador", destination: "/admin/simulador", permanent: false },
    ]);
  });

  it("T-30 (R-13): Next no escribe los argumentos de las acciones (la contraseña del ingreso)", () => {
    expect(nextConfig.logging).toMatchObject({ serverFunctions: false });
  });
});
