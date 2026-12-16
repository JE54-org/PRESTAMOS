// R-16 (T-25): aprobar una solicitud cuyo cliente ya no es del trabajador (le cambiaron el dueño) da
// su mensaje en la pantalla de Trabajadores. Capa de acceso simulada (sin base) y reloj fijo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  aprobarSolicitud,
  fechaDeSolicitudPendiente,
  rechazarSolicitud,
  requerirAdministrador,
  refresh,
} = vi.hoisted(() => ({
  aprobarSolicitud: vi.fn(),
  fechaDeSolicitudPendiente: vi.fn(),
  rechazarSolicitud: vi.fn(),
  requerirAdministrador: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/servidor/solicitudes", () => ({
  aprobarSolicitud,
  fechaDeSolicitudPendiente,
  rechazarSolicitud,
}));
vi.mock("@/lib/servidor/sesion", () => ({ requerirAdministrador }));
vi.mock("next/cache", () => ({ refresh }));

import { aprobarSolicitudAccion } from "./acciones-solicitudes";

const SOLICITUD = "00000000-0000-4000-e000-000000000e25";
const INICIAL = { estado: "inicial" } as const;

function formulario(): FormData {
  const f = new FormData();
  const datos: Record<string, string> = {
    solicitud: SOLICITUD,
    monto: "100.000",
    meses: "1",
    frecuencia: "mensual",
    tasa: "20",
    desembolso: "2026-12-15",
    trabajador: "00000000-0000-4000-b000-000000000e25",
    tasaDueno: "10",
  };
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  // Mediodía del 15 de diciembre de 2026 en Colombia (UTC-5): "hoy" es la fecha del desembolso.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T17:00:00Z"));
  aprobarSolicitud.mockReset();
  fechaDeSolicitudPendiente.mockReset();
  requerirAdministrador.mockReset();
  refresh.mockReset();
  fechaDeSolicitudPendiente.mockResolvedValue("2026-12-14");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("T-25: aprobarSolicitudAccion", () => {
  it("R-16: si el cliente ya no es de ese trabajador, lo dice y no refresca", async () => {
    aprobarSolicitud.mockResolvedValue({ ok: false, motivo: "cliente-de-otro" });
    expect(await aprobarSolicitudAccion(INICIAL, formulario())).toEqual({
      estado: "error",
      errores: {},
      mensaje:
        "Este cliente ya no es de ese trabajador (le cambiaron el dueño): rechaza la solicitud.",
    });
    expect(aprobarSolicitud).toHaveBeenCalledWith(SOLICITUD, expect.anything());
    expect(refresh).not.toHaveBeenCalled();
  });

  it("R-16: sin falla, queda aprobada y refresca", async () => {
    aprobarSolicitud.mockResolvedValue({ ok: true });
    expect(await aprobarSolicitudAccion(INICIAL, formulario())).toEqual({
      estado: "resuelta",
      aprobada: true,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });
});
