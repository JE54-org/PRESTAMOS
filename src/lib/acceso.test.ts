// R-16, R-12: acceso del trabajador a su área (T-14a).
import { describe, expect, it } from "vitest";
import { errorContrasena, validarAcceso } from "./acceso";

describe("R-16: validarAcceso", () => {
  it("R-16: correo y contraseña válidos; el correo queda en minúsculas", () => {
    expect(validarAcceso({ correo: " Pedro@Ejemplo.COM ", contrasena: "clave-segura-1" })).toEqual({
      ok: true,
      valor: { correo: "pedro@ejemplo.com", contrasena: "clave-segura-1" },
    });
  });

  it("R-16: devuelve los dos errores a la vez", () => {
    const r = validarAcceso({ correo: "no-es-correo", contrasena: "corta" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errores).sort()).toEqual(["contrasena", "correo"]);
  });

  it("R-16: para cambiar la contraseña no pide correo", () => {
    expect(validarAcceso({ correo: "", contrasena: "clave-segura-1" }, true)).toEqual({
      ok: true,
      valor: { correo: "", contrasena: "clave-segura-1" },
    });
  });
});

describe("R-16: errorContrasena", () => {
  it("R-16: mínimo 10 y máximo 72", () => {
    expect(errorContrasena("a".repeat(9))).not.toBeNull();
    expect(errorContrasena("a".repeat(10))).toBeNull();
    expect(errorContrasena("a".repeat(72))).toBeNull();
    expect(errorContrasena("a".repeat(73))).not.toBeNull();
  });

  it("R-16: el máximo se mide en bytes, como bcrypt (la ñ y las tildes ocupan 2)", () => {
    expect(errorContrasena("ñ".repeat(36))).toBeNull();
    expect(errorContrasena("ñ".repeat(37))).not.toBeNull();
    expect(errorContrasena("a".repeat(71) + "á")).not.toBeNull();
  });

  it("R-16: no empieza ni termina con espacios", () => {
    expect(errorContrasena(" clave-segura")).not.toBeNull();
    expect(errorContrasena("clave-segura ")).not.toBeNull();
  });
});
