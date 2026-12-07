import { describe, expect, it } from "vitest";
import {
  MENSAJE_CLIENTE_INVALIDO,
  MENSAJE_FALLA,
  mensajeIngresoCliente,
} from "./respuesta-ingreso";

describe("R-08: mensajes del ingreso del cliente", () => {
  it("cédula inexistente y PIN errado dan el mismo mensaje", () => {
    expect(mensajeIngresoCliente("invalido", null)).toBe(MENSAJE_CLIENTE_INVALIDO);
  });

  it("el bloqueo dice la hora de Colombia en que se puede volver a intentar", () => {
    // 20:15 UTC = 3:15 p. m. en Bogotá (UTC−5).
    const m = mensajeIngresoCliente("bloqueado", "2026-12-06T20:15:00Z");
    expect(m).toMatch(/bloqueado/);
    expect(m).toMatch(/hasta las 3:15/);
    expect(m).not.toMatch(/\.\.$/);
  });

  it("si no sabe hasta cuándo, dice 15 minutos", () => {
    expect(mensajeIngresoCliente("bloqueado", null)).toMatch(/15 minutos/);
    expect(mensajeIngresoCliente("bloqueado", "no es fecha")).toMatch(/15 minutos/);
  });

  it("una respuesta desconocida no deja entrar y da un mensaje general", () => {
    expect(mensajeIngresoCliente("ok", null)).toBe(MENSAJE_FALLA);
    expect(mensajeIngresoCliente("raro", null)).toBe(MENSAJE_FALLA);
  });
});
