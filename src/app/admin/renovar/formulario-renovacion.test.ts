// R-06 (T-31): lo primero que muestra el formulario de renovar y el de corregir (sin navegador).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { PrestamoParaRenovar, UltimaRenovacion } from "@/lib/renovacion";

vi.mock("./acciones", () => ({ renovarAccion: vi.fn(), corregirRenovacionAccion: vi.fn() }));

import { FormularioRenovar } from "./formulario-renovacion";

const HOY = "2026-12-15";

const ULTIMA: UltimaRenovacion = {
  eventoId: 9,
  fecha: "2026-12-10",
  entregado: 130_000,
  saldoAnterior: 170_000,
  limite: { desde: "2026-12-05", motivo: "abono" },
  interesTrabajadorArrastrado: 0,
};

const PRESTAMO: PrestamoParaRenovar = {
  id: "00000000-0000-4000-9000-000000000801",
  ciclo: 2,
  cliente: { nombre: "Ana", cedula: "1", barrio: "Centro" },
  trabajador: null,
  saldo: 330_000,
  interesTrabajadorPendiente: 0,
  meses: 1,
  frecuencia: "semanal",
  tasa: 1000,
  tasaDueno: null,
  desembolso: "2026-12-10",
  limite: { desde: "2026-12-10", motivo: "desembolso" },
  deshacer: ULTIMA,
};

type Caja = { inicio: string | null } | null;
/** Promesa ya resuelta, como la deja React: `use` la lee sin suspender. */
const leida = (value: Caja) =>
  Object.assign(Promise.resolve(value), { status: "fulfilled", value });

const pintar = (ultima?: UltimaRenovacion, caja: Caja = { inicio: "2026-12-01" }) =>
  renderToStaticMarkup(
    createElement(FormularioRenovar, {
      prestamo: PRESTAMO,
      hoy: HOY,
      caja: leida(caja),
      ultima,
      alGuardar: vi.fn(),
    }),
  );

/** El valor de un atributo del campo de fecha que se ve. */
function deLaFecha(html: string, atributo: string): string | undefined {
  const campo = /<input[^>]*type="date"[^>]*>/.exec(html)?.[0] ?? "";
  return new RegExp(`${atributo}="([^"]*)"`).exec(campo)?.[1];
}

describe("R-06 (T-31): formulario de la renovación", () => {
  it("renovar propone hoy, limita por el ciclo vigente y no avisa de la caja", () => {
    const html = pintar();
    expect(deLaFecha(html, "value")).toBe(HOY);
    expect(deLaFecha(html, "min")).toBe("2026-12-10");
    expect(deLaFecha(html, "max")).toBe(HOY);
    expect(html).toContain("le entregas?");
    expect(html).toContain('name="saldo" value="330000"');
    expect(html).not.toContain('name="evento"');
    expect(html).not.toContain("cierres de caja");
  });

  it("corregir parte de lo guardado, con el saldo y el límite del ciclo anterior, y avisa de la caja", () => {
    const html = pintar(ULTIMA);
    expect(deLaFecha(html, "value")).toBe("2026-12-10");
    expect(deLaFecha(html, "min")).toBe("2026-12-05");
    expect(html).toContain("Corregir la renovación del 10 de diciembre de 2026");
    expect(html).toContain('name="entregado" value="130.000"');
    expect(html).toContain('name="saldo" value="170000"');
    expect(html).toContain('name="evento" value="9"');
    expect(html).toContain("le entregaste?");
    expect(html).toMatch(
      />Pueden cambiar los cierres de caja que ya viste desde el 10 de diciembre de 2026/,
    );
    // 170.000 + 130.000 = 300.000 → 330.000.
    expect(html).toMatch(/330\.000/);
  });

  it("R-14: si la caja abrió después, dice que el dinero no sale de ella y no habla de cierres", () => {
    const html = pintar(ULTIMA, { inicio: "2026-12-12" });
    expect(html).toContain("La caja empezó el 12 de diciembre de 2026, después de esta fecha");
    expect(html).not.toContain("cierres de caja");
    expect(pintar(ULTIMA, { inicio: null })).toContain("La caja todavía no tiene ingresos");
  });

  it("R-14: si la caja no se pudo leer, el formulario sigue y no afirma que cambie", () => {
    const html = pintar(ULTIMA, null);
    expect(html).toContain("Si la caja ya estaba abierta, pueden cambiar los cierres");
    expect(html).toContain("Revisar corrección");
  });
});
