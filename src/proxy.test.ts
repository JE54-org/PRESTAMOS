// T-26 (R-11): el control previo de las áreas privadas no tapa el manifiesto ni los íconos; si
// los tapara, el navegador recibiría la redirección al ingreso y no ofrecería instalar la app.
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { ICONOS_MANIFIESTO } from "@/lib/instalable";
import { config } from "./proxy";

const corre = (url: string) =>
  unstable_doesMiddlewareMatch({ config, url: `http://localhost${url}` });

describe("T-26: alcance del proxy", () => {
  it.each([
    "/manifest.webmanifest",
    "/apple-icon",
    "/icon.svg",
    ...ICONOS_MANIFIESTO.map((i) => i.src),
  ])("R-11: no corre en %s", (ruta) => {
    expect(corre(ruta)).toBe(false);
  });

  it.each(["/admin", "/admin/clientes", "/trabajador", "/mi-cuenta"])(
    "R-08: sigue corriendo en %s",
    (ruta) => {
      expect(corre(ruta)).toBe(true);
    },
  );
});
