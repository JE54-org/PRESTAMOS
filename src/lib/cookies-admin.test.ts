import { describe, expect, it } from "vitest";
import {
  DURACION_COOKIE_ADMIN_S,
  duracionCookieAdmin,
  OPCIONES_COOKIE_ADMIN,
} from "./cookies-admin";

describe("R-12: cookies de la sesión del administrador", () => {
  it("no las puede leer JavaScript del navegador", () => {
    expect(OPCIONES_COOKIE_ADMIN.httpOnly).toBe(true);
    expect(OPCIONES_COOKIE_ADMIN.sameSite).toBe("lax");
  });

  it("duran 7 días y no los 400 que pone la librería", () => {
    expect(DURACION_COOKIE_ADMIN_S).toBe(604800);
    expect(duracionCookieAdmin({ path: "/", maxAge: 400 * 24 * 60 * 60 }).maxAge).toBe(604800);
    expect(duracionCookieAdmin({ path: "/" }).maxAge).toBe(604800);
  });

  it("borrar la cookie (maxAge 0) sigue borrándola", () => {
    expect(duracionCookieAdmin({ path: "/", maxAge: 0 }).maxAge).toBe(0);
  });

  it("no cambia las demás opciones", () => {
    expect(duracionCookieAdmin({ path: "/", httpOnly: true, secure: true })).toMatchObject({
      path: "/",
      httpOnly: true,
      secure: true,
    });
  });
});
