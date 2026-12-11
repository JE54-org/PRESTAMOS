// R-04 (T-07c): capa de acceso de los abonos, con Supabase y la sesión simulados (sin base).
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requerirAdministrador, supabaseConSesion } = vi.hoisted(() => ({
  requerirAdministrador: vi.fn(),
  supabaseConSesion: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("./sesion", () => ({ requerirAdministrador }));
vi.mock("./supabase", () => ({ supabaseConSesion }));

import { aPrestamoConCliente, anularAbono, registrarAbono } from "./abonos";

type Respuesta = { data: unknown; error: unknown };

/** Cliente de Supabase falso: `rpc` responde lo que se le diga y anota con qué se llamó. */
function clienteFalso(respuesta: Respuesta) {
  const llamadas: { funcion: string; args: Record<string, unknown> }[] = [];
  supabaseConSesion.mockResolvedValue({
    rpc(funcion: string, args: Record<string, unknown>) {
      llamadas.push({ funcion, args });
      return Promise.resolve(respuesta);
    },
  });
  return llamadas;
}

const PRESTAMO = "00000000-0000-4000-9000-000000000701";

beforeEach(() => {
  requerirAdministrador.mockReset();
  supabaseConSesion.mockReset();
  vi.restoreAllMocks();
});

describe("R-04: registrarAbono", () => {
  it("R-04: llama a registrar_abono con los datos y devuelve el saldo (bigint como texto)", async () => {
    const llamadas = clienteFalso({
      data: { abono_id: "x", saldo: "230000", pagado: false },
      error: null,
    });
    const r = await registrarAbono({ prestamoId: PRESTAMO, valor: 100_000, fecha: "2026-12-11" });
    expect(r).toEqual({ ok: true, saldo: 230_000 });
    expect(llamadas).toEqual([
      {
        funcion: "registrar_abono",
        args: { p_prestamo_id: PRESTAMO, p_valor: 100_000, p_fecha: "2026-12-11" },
      },
    ]);
  });

  it("R-04: un error PR001 de la base se muestra tal cual; otro se registra sin mostrarse", async () => {
    clienteFalso({
      data: null,
      error: { code: "PR001", message: "El abono pasa del saldo (5000)." },
    });
    expect(
      await registrarAbono({ prestamoId: PRESTAMO, valor: 9_000, fecha: "2026-12-11" }),
    ).toEqual({ ok: false, mensaje: "El abono pasa del saldo (5000)." });

    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    clienteFalso({ data: null, error: { code: "42501", message: "permission denied" } });
    expect(
      await registrarAbono({ prestamoId: PRESTAMO, valor: 9_000, fecha: "2026-12-11" }),
    ).toEqual({ ok: false });
    expect(registro).toHaveBeenCalledWith("Abonos: falla al guardar el abono", "42501");
  });

  it("R-12: sin administrador no llama a la base", async () => {
    requerirAdministrador.mockRejectedValue(new Error("redirect"));
    const llamadas = clienteFalso({ data: null, error: null });
    await expect(
      registrarAbono({ prestamoId: PRESTAMO, valor: 1, fecha: "2026-12-11" }),
    ).rejects.toThrow("redirect");
    expect(llamadas).toEqual([]);
  });
});

describe("R-04: anularAbono", () => {
  it("R-04: llama a anular_abono con el motivo y devuelve el saldo", async () => {
    const llamadas = clienteFalso({ data: { saldo: 330000 }, error: null });
    expect(await anularAbono("abono-1", "Repetido")).toEqual({ ok: true, saldo: 330_000 });
    expect(llamadas).toEqual([
      { funcion: "anular_abono", args: { p_abono_id: "abono-1", p_motivo: "Repetido" } },
    ]);
  });

  it("R-04: un error PR001 se muestra tal cual", async () => {
    clienteFalso({
      data: null,
      error: { code: "PR001", message: "Ese abono no existe o ya se anuló." },
    });
    expect(await anularAbono("abono-1", "Repetido")).toEqual({
      ok: false,
      mensaje: "Ese abono no existe o ya se anuló.",
    });
  });
});

describe("R-04: aPrestamoConCliente", () => {
  it("R-04: deja solo el ciclo vigente y pasa los montos a número", () => {
    const p = aPrestamoConCliente({
      id: PRESTAMO,
      ciclo: 2,
      desembolso: "2026-12-01",
      cliente: { nombre: "Ana", cedula: "1", telefono: "3", barrio: "Centro" },
      trabajador: { nombre: "Pedro" },
      cuotas: [
        { ciclo: 1, numero: 1, vence: "2026-11-08", valor: "82500" },
        { ciclo: 2, numero: 1, vence: "2026-12-08", valor: "82500" },
      ],
      abonos: [
        { id: "viejo", ciclo: 1, valor: "82500", fecha: "2026-11-08" },
        { id: "nuevo", ciclo: 2, valor: 1000, fecha: "2026-12-05" },
      ],
    });
    expect(p.trabajador).toBe("Pedro");
    expect(p.cuotas).toEqual([{ numero: 1, vence: "2026-12-08", valor: 82_500 }]);
    expect(p.abonos).toEqual([{ id: "nuevo", valor: 1_000, fecha: "2026-12-05" }]);
  });

  it("R-04: un préstamo sin cliente visible es un error claro", () => {
    expect(() =>
      aPrestamoConCliente({
        id: PRESTAMO,
        ciclo: 1,
        desembolso: "2026-12-01",
        cliente: null,
        trabajador: null,
        cuotas: [],
        abonos: [],
      }),
    ).toThrow(/no tiene cliente/);
  });
});
