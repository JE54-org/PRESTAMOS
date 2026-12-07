import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DURACION_SESION_CLIENTE_MS,
  firmarSesionCliente,
  verificarSesionCliente,
} from "./sesion-cliente";

const SECRETO = "s".repeat(40);
const OTRO_SECRETO = "o".repeat(40);
const ANA = "00000000-0000-4000-8000-000000000001";
const BRUNO = "00000000-0000-4000-8000-000000000002";
const AHORA = Date.UTC(2026, 11, 6, 15, 0, 0);

describe("R-08: sesión firmada del cliente", () => {
  it("la cookie firmada devuelve el mismo cliente", () => {
    const valor = firmarSesionCliente(ANA, AHORA, SECRETO);
    expect(verificarSesionCliente(valor, AHORA + 1000, SECRETO)).toBe(ANA);
  });

  it("vale 8 horas y ni un milisegundo más", () => {
    const valor = firmarSesionCliente(ANA, AHORA, SECRETO);
    expect(DURACION_SESION_CLIENTE_MS).toBe(8 * 60 * 60 * 1000);
    expect(verificarSesionCliente(valor, AHORA + DURACION_SESION_CLIENTE_MS - 1, SECRETO)).toBe(
      ANA,
    );
    expect(verificarSesionCliente(valor, AHORA + DURACION_SESION_CLIENTE_MS, SECRETO)).toBeNull();
  });

  it("no sirve con otro secreto", () => {
    const valor = firmarSesionCliente(ANA, AHORA, SECRETO);
    expect(verificarSesionCliente(valor, AHORA, OTRO_SECRETO)).toBeNull();
  });

  it("cambiar el cliente dentro de la cookie la invalida (no se puede ver la cuenta de otro)", () => {
    const valor = firmarSesionCliente(ANA, AHORA, SECRETO);
    const [, firma] = valor.split(".");
    const otro = Buffer.from(JSON.stringify({ c: BRUNO, e: AHORA + 1e9 })).toString("base64url");
    expect(verificarSesionCliente(`${otro}.${firma}`, AHORA, SECRETO)).toBeNull();
  });

  it("alargar el vencimiento dentro de la cookie la invalida", () => {
    const valor = firmarSesionCliente(ANA, AHORA, SECRETO);
    const [, firma] = valor.split(".");
    const largo = Buffer.from(JSON.stringify({ c: ANA, e: AHORA + 1e12 })).toString("base64url");
    expect(verificarSesionCliente(`${largo}.${firma}`, AHORA, SECRETO)).toBeNull();
  });

  it.each([
    ["vacía", ""],
    ["sin cookie", undefined],
    ["sin punto", "abc"],
    ["tres partes", "a.b.c"],
    ["firma corta", "eyJjIjoiYSJ9.YQ"],
    ["basura", "%%%.%%%"],
  ])("rechaza una cookie %s", (_, valor) => {
    expect(verificarSesionCliente(valor, AHORA, SECRETO)).toBeNull();
  });

  it("rechaza contenido firmado que no es una sesión", () => {
    // Firmado con el secreto correcto, pero sin la forma { c: uuid, e: número }.
    const firmar = (obj: unknown) => {
      const datos = Buffer.from(JSON.stringify(obj)).toString("base64url");
      const f = createHmac("sha256", SECRETO).update(datos).digest("base64url");
      return `${datos}.${f}`;
    };
    expect(
      verificarSesionCliente(firmar({ c: "no-es-uuid", e: AHORA + 1000 }), AHORA, SECRETO),
    ).toBeNull();
    expect(verificarSesionCliente(firmar({ c: ANA, e: "mañana" }), AHORA, SECRETO)).toBeNull();
    expect(verificarSesionCliente(firmar({ c: ANA }), AHORA, SECRETO)).toBeNull();
    expect(verificarSesionCliente(firmar(null), AHORA, SECRETO)).toBeNull();
    expect(verificarSesionCliente(firmar([ANA, AHORA + 1000]), AHORA, SECRETO)).toBeNull();
  });

  it("exige un secreto de al menos 32 caracteres", () => {
    expect(() => firmarSesionCliente(ANA, AHORA, "corto")).toThrow(/SESION_SECRETO/);
    expect(() => verificarSesionCliente("x.y", AHORA, "corto")).toThrow(/SESION_SECRETO/);
  });

  it("no firma un id que no es de cliente", () => {
    expect(() => firmarSesionCliente("1000000001", AHORA, SECRETO)).toThrow();
  });
});
