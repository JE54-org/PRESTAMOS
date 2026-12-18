// T-26 (R-11): qué ofrece el botón "Instalar app" según el navegador.
import { describe, expect, it } from "vitest";
import { esIOS, ofertaInstalacion } from "./instalable";

describe("T-26: ofertaInstalacion", () => {
  it.each([
    // instalada, hayAvisoNativo, ios → oferta
    [true, true, false, "nada"],
    [true, false, true, "nada"],
    [true, true, true, "nada"],
    [false, true, false, "nativo"],
    [false, true, true, "nativo"],
    [false, false, true, "instrucciones-ios"],
    [false, false, false, "nada"],
  ] as const)(
    "R-11: instalada=%s, aviso del navegador=%s, iOS=%s → %s",
    (instalada, hayAvisoNativo, ios, esperada) => {
      expect(ofertaInstalacion({ instalada, hayAvisoNativo, ios })).toBe(esperada);
    },
  );
});

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  ipadViejo:
    "Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1",
  ipadOMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  android:
    "Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
};

describe("T-26: esIOS", () => {
  it.each([
    ["iPhone", UA.iphone, 5, true],
    ["iPad con iOS 12", UA.ipadViejo, 5, true],
    ["iPad con iPadOS (se presenta como Mac, con pantalla táctil)", UA.ipadOMac, 5, true],
    ["Mac de escritorio (sin pantalla táctil)", UA.ipadOMac, 0, false],
    ["Android", UA.android, 5, false],
    ["PC con Edge", UA.windows, 0, false],
  ])("R-11: %s → %s", (_nombre, userAgent, puntos, esperado) => {
    expect(esIOS(userAgent, puntos)).toBe(esperado);
  });
});
