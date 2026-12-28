// R-09 · R-05 (T-15, cierra T-11): contador de cobros del menú con datos reales. Se llama el
// componente de servidor como función, con la capa de acceso simulada (sin base ni navegador).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertaCobro, AlertasCobro } from "@/lib/cobros";

const { leerResumenPanel } = vi.hoisted(() => ({ leerResumenPanel: vi.fn() }));
vi.mock("@/lib/servidor/panel", () => ({ leerResumenPanel }));
vi.mock("./navegacion-admin.module.css", () => ({ default: { contador: "contador" } }));

import { ContadorCobros } from "./contador-cobros";

const alerta = (creditoId: string): AlertaCobro => ({
  creditoId,
  cliente: { nombre: "Ana", telefono: "3000000001", barrio: "Centro" },
  grupo: "hoy",
  valor: 1,
  vence: "2026-12-16",
  diasAtraso: 0,
  cuota: 1,
  totalCuotas: 4,
});

function conAlertas(alertas: Partial<AlertasCobro>) {
  leerResumenPanel.mockResolvedValue({
    hoy: "2026-12-16",
    resumen: { alertas: { atrasados: [], hoy: [], proximos: [], ...alertas } },
  });
}

/** Texto visible de lo que devuelve el componente (null si no muestra nada). */
function texto(nodo: unknown): string | null {
  if (nodo === null || nodo === undefined || nodo === false) return null;
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map((n) => texto(n) ?? "").join("");
  const props = (nodo as { props?: { children?: unknown } }).props;
  return texto(props?.children) ?? "";
}

beforeEach(() => {
  leerResumenPanel.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("T-15 · R-09: contador de cobros del menú", () => {
  it("R-09: cuenta atrasados más los de hoy; los próximos no entran", async () => {
    conAlertas({
      atrasados: [alerta("p1"), alerta("p2")],
      hoy: [alerta("p3")],
      proximos: [alerta("p4")],
    });
    expect(texto(await ContadorCobros())).toBe("3 por cobrar hoy");
  });

  it("R-09: sin cobros de hoy no muestra nada", async () => {
    conAlertas({ proximos: [alerta("p4")] });
    expect(await ContadorCobros()).toBeNull();
  });

  it("R-09: si la base falla, el menú no se rompe: sin contador y queda el registro", async () => {
    leerResumenPanel.mockRejectedValue(new Error("No se pudieron leer los préstamos activos"));
    expect(await ContadorCobros()).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it("R-12: el redirect de Next (sin administrador) no se traga", async () => {
    const redireccion = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/;307;",
    });
    leerResumenPanel.mockRejectedValue(redireccion);
    await expect(ContadorCobros()).rejects.toBe(redireccion);
  });
});
