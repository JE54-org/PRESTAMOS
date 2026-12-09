// R-15 (probador T-13): alta de cliente con préstamo de un trabajador en la capa de acceso, con
// Supabase y la sesión simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import type { DatosCliente } from "@/lib/cliente";
import { validarPrestamo, type PrestamoNuevo } from "@/lib/nuevo-prestamo";
import { crearClienteConPrestamo } from "./clientes";

type Respuesta = { data: unknown; error: unknown };

/** Cliente de Supabase falso: `rpc` responde lo que se le diga y anota con qué se llamó. */
function clienteFalso(respuesta: Respuesta) {
  const llamadas: { funcion: string; args: Record<string, unknown> }[] = [];
  supabaseConSesion.mockResolvedValue({
    rpc(funcion: string, args: Record<string, unknown>) {
      llamadas.push({ funcion, args });
      return { single: () => Promise.resolve(respuesta) };
    },
  });
  return llamadas;
}

const CLIENTE: DatosCliente = {
  cedula: "88887777",
  nombre: "Cliente de Pedro",
  telefono: "3008887777",
  direccion: "Calle 8",
  barrio: "Centro",
};
const TRABAJADOR = "00000000-0000-4000-b000-000000000001";

function prestamo(trabajador: string, tasaDueno: string): PrestamoNuevo {
  const r = validarPrestamo(
    {
      monto: "100.000",
      meses: "1",
      frecuencia: "mensual",
      tasa: "20",
      desembolso: "2026-12-01",
      trabajador,
      tasaDueno,
    },
    "2026-12-07",
  );
  if (!r.ok) throw new Error("préstamo de prueba inválido");
  return r.valor;
}

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("R-15: crearClienteConPrestamo con trabajador (probador T-13)", () => {
  it("R-15: manda el trabajador y la tasa del dueño a la base con las cuotas al 20 %", async () => {
    const llamadas = clienteFalso({ data: { cliente_id: "c1", prestamo_id: "p1" }, error: null });
    expect(await crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).toEqual({
      ok: true,
      id: "c1",
    });
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].funcion).toBe("crear_cliente_con_prestamo");
    expect(llamadas[0].args).toMatchObject({
      p_capital: 100_000,
      p_tasa: 2000,
      p_total: 120_000,
      p_trabajador_id: TRABAJADOR,
      p_tasa_dueno: 1000,
    });
  });

  it("R-15: un préstamo del dueño manda trabajador y tasa del dueño vacíos", async () => {
    const llamadas = clienteFalso({ data: { cliente_id: "c2", prestamo_id: "p2" }, error: null });
    await crearClienteConPrestamo(CLIENTE, prestamo("", ""));
    expect(llamadas[0].args).toMatchObject({ p_trabajador_id: null, p_tasa_dueno: null });
  });

  it("R-15: 23503 (trabajador inexistente o inactivo) → trabajador no disponible", async () => {
    clienteFalso({ data: null, error: { code: "23503" } });
    expect(await crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).toEqual({
      ok: false,
      motivo: "trabajador-no-disponible",
    });
  });

  it("R-15: otra falla de la base no se confunde con el trabajador", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({ data: null, error: { code: "23514" } });
    expect(await crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).toEqual({
      ok: false,
      motivo: "falla",
    });
  });

  it("R-15: sin administrador no llama a la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("NEXT_REDIRECT"));
    const llamadas = clienteFalso({ data: null, error: null });
    await expect(crearClienteConPrestamo(CLIENTE, prestamo(TRABAJADOR, "10"))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(llamadas).toHaveLength(0);
  });
});
