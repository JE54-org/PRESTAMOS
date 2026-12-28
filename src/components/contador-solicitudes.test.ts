// T-30 · R-16: contador de solicitudes por aprobar en el menú, con la capa de acceso simulada.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { contarSolicitudesPendientes, contarCobrosPendientes, contarCambiosPendientes } = vi.hoisted(
  () => ({
    contarCambiosPendientes: vi.fn(),
    contarSolicitudesPendientes: vi.fn(),
    contarCobrosPendientes: vi.fn(),
  }),
);
vi.mock("@/lib/servidor/cobros-trabajador", () => ({ contarCobrosPendientes }));
vi.mock("@/lib/servidor/solicitudes-cambio", () => ({ contarCambiosPendientes }));
vi.mock("@/lib/servidor/solicitudes", () => ({ contarSolicitudesPendientes }));
vi.mock("./navegacion-admin.module.css", () => ({ default: { contador: "contador" } }));

import { ContadorSolicitudes } from "./contador-solicitudes";

beforeEach(() => {
  contarSolicitudesPendientes.mockReset();
  contarCobrosPendientes.mockReset();
  contarCobrosPendientes.mockResolvedValue(0);
  contarCambiosPendientes.mockReset();
  contarCambiosPendientes.mockResolvedValue(0);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("T-30 · R-16: contador de solicitudes del menú", () => {
  it("dice cuántas hay por aprobar", async () => {
    contarSolicitudesPendientes.mockResolvedValue(2);
    const html = renderToStaticMarkup(await ContadorSolicitudes());
    expect(html).toContain("2<span");
    expect(html).toContain("por aprobar");
  });

  it("T-14b: suma los pagos de los trabajadores, también cuando no hay solicitudes", async () => {
    contarSolicitudesPendientes.mockResolvedValue(2);
    contarCobrosPendientes.mockResolvedValue(3);
    expect(renderToStaticMarkup(await ContadorSolicitudes())).toContain("5<span");
    contarSolicitudesPendientes.mockResolvedValue(0);
    expect(renderToStaticMarkup(await ContadorSolicitudes())).toContain("3<span");
  });

  it("T-32 · R-16: suma los cambios, también cuando son lo único pendiente", async () => {
    contarSolicitudesPendientes.mockResolvedValue(2);
    contarCobrosPendientes.mockResolvedValue(3);
    contarCambiosPendientes.mockResolvedValue(4);
    expect(renderToStaticMarkup(await ContadorSolicitudes())).toContain("9<span");
    contarSolicitudesPendientes.mockResolvedValue(0);
    contarCobrosPendientes.mockResolvedValue(0);
    expect(renderToStaticMarkup(await ContadorSolicitudes())).toContain("4<span");
  });

  it("sin pendientes no muestra nada", async () => {
    contarSolicitudesPendientes.mockResolvedValue(0);
    expect(await ContadorSolicitudes()).toBeNull();
  });

  it("si la base falla, el menú sigue sin contador y queda el registro", async () => {
    contarSolicitudesPendientes.mockRejectedValue(new Error("sin base"));
    expect(await ContadorSolicitudes()).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it("R-12: el redirect de Next (sin administrador) no se traga", async () => {
    const redireccion = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/;307;",
    });
    contarSolicitudesPendientes.mockRejectedValue(redireccion);
    await expect(ContadorSolicitudes()).rejects.toBe(redireccion);
  });
});
