// R-16 (T-25): aprobar una solicitud traduce los errores de la base al motivo de la pantalla, incluido
// el cliente que ya no es del trabajador. Supabase y la sesión simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import { validarPrestamo } from "@/lib/nuevo-prestamo";
import { aprobarSolicitud } from "./solicitudes";

const SOLICITUD = "00000000-0000-4000-e000-000000000e25";

function prestamo() {
  const r = validarPrestamo(
    {
      monto: "100.000",
      meses: "1",
      frecuencia: "mensual",
      tasa: "20",
      desembolso: "2026-12-15",
      trabajador: "00000000-0000-4000-b000-000000000e25",
      tasaDueno: "10",
    },
    "2026-12-15",
  );
  if (!r.ok) throw new Error("préstamo de prueba inválido");
  return r.valor;
}

function rpcFalso(error: { code: string; message: string } | null) {
  supabaseConSesion.mockResolvedValue({ rpc: () => Promise.resolve({ data: null, error }) });
}

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("T-25: aprobarSolicitud", () => {
  it("R-16: PR001 (el cliente ya no es de ese trabajador) es 'cliente-de-otro'", async () => {
    rpcFalso({ code: "PR001", message: "Este cliente ya no es de ese trabajador" });
    expect(await aprobarSolicitud(SOLICITUD, prestamo())).toEqual({
      ok: false,
      motivo: "cliente-de-otro",
    });
  });

  it("R-16: los demás códigos siguen como antes", async () => {
    const casos: [string, string][] = [
      ["55000", "ya-resuelta"],
      ["P0002", "ya-resuelta"],
      ["23505", "cedula-repetida"],
      ["23503", "trabajador-no-disponible"],
      ["23514", "fecha-invalida"],
    ];
    for (const [code, motivo] of casos) {
      rpcFalso({ code, message: "x" });
      expect(await aprobarSolicitud(SOLICITUD, prestamo())).toEqual({ ok: false, motivo });
    }
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpcFalso({ code: "XX000", message: "x" });
    expect(await aprobarSolicitud(SOLICITUD, prestamo())).toEqual({ ok: false, motivo: "falla" });
  });

  it("R-16: sin error, aprobada", async () => {
    rpcFalso(null);
    expect(await aprobarSolicitud(SOLICITUD, prestamo())).toEqual({ ok: true });
  });
});
