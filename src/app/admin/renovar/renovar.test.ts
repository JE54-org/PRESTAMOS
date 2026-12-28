// T-32 · R-16: el aviso de los pagos por aprobar al renovar directo (sin navegador).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { PrestamoParaRenovar } from "@/lib/renovacion";

vi.mock("./acciones", () => ({
  renovarAccion: vi.fn(),
  corregirRenovacionAccion: vi.fn(),
  deshacerRenovacionAccion: vi.fn(),
}));

import { Renovar } from "./renovar";

const PRESTAMO: PrestamoParaRenovar = {
  id: "00000000-0000-4000-9000-000000000801",
  ciclo: 1,
  cliente: { nombre: "Ana", cedula: "1", barrio: "Centro" },
  trabajador: { id: "00000000-0000-4000-b000-000000000081", nombre: "Pedro", activo: true },
  saldo: 330_000,
  interesTrabajadorPendiente: 0,
  meses: 1,
  frecuencia: "semanal",
  tasa: 2000,
  tasaDueno: 1000,
  desembolso: "2026-12-10",
  limite: { desde: "2026-12-10", motivo: "desembolso" },
  deshacer: null,
};
const caja = Object.assign(Promise.resolve(null), { status: "fulfilled", value: null });
const pintar = (pagosPorAprobar: number) =>
  renderToStaticMarkup(
    createElement(Renovar, { prestamo: PRESTAMO, hoy: "2026-12-15", pagosPorAprobar, caja }),
  );

it("T-32 · R-16: con pagos por aprobar avisa, lleva a Solicitudes y deja renovar igual", () => {
  const html = pintar(2);
  expect(html).toContain("Hay 2 pagos de Pedro por aprobar");
  expect(html).toContain('href="/admin/solicitudes"');
  expect(html).toContain("Revisar renovación");
  expect(pintar(1)).toContain("Hay un pago de Pedro por aprobar");
});

it("T-32: sin pagos por aprobar no hay aviso", () => {
  expect(pintar(0)).not.toContain("por aprobar");
});
