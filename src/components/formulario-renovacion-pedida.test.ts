// T-32 · R-06, R-16: lo primero que muestra el formulario de una renovación con solicitud (sin navegador).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Para mirar la confirmación sin navegador: `revisado` es el único estado que empieza en null, y se siembra;
// `enviando` dice si el formulario ya se está mandando. Lo demás de React es el de verdad.
const simulado = vi.hoisted(() => ({ revisado: null as unknown, enviando: false }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState: (inicial: unknown) => react.useState(inicial === null ? simulado.revisado : inicial),
    useActionState: (...a: Parameters<typeof react.useActionState>) => {
      const [estado, enviar] = react.useActionState(...a);
      return [estado, enviar, simulado.enviando];
    },
  };
});

import {
  AVISO_REVISAR_OTRA_VEZ,
  formularioInicial,
  validarRenovacion,
  type PrestamoParaRenovar,
} from "@/lib/renovacion";
import { FormularioRenovacionPedida } from "./formulario-renovacion-pedida";

const HOY = "2026-12-24";
const PRESTAMO: PrestamoParaRenovar = {
  id: "00000000-0000-4000-d000-0000000e0001",
  ciclo: 1,
  cliente: { nombre: "Ana Prueba", cedula: "1053456789", barrio: "Centro" },
  trabajador: { id: "00000000-0000-4000-b000-0000000e0001", nombre: "Pedro", activo: true },
  saldo: 270_000,
  interesTrabajadorPendiente: 15_000,
  meses: 1,
  frecuencia: "semanal",
  tasa: 2000,
  tasaDueno: 1000,
  desembolso: "2026-12-01",
  limite: { desde: "2026-12-08", motivo: "abono" },
  deshacer: null,
};
/** Como lo entrega `leerMiPrestamoParaRenovar`. */
const PARA_EL_TRABAJADOR = {
  ...PRESTAMO,
  trabajador: null,
  tasaDueno: null,
  interesTrabajadorPendiente: 0,
};

function ver(modo: "pedir" | "aprobar", prestamo: PrestamoParaRenovar): string {
  return renderToStaticMarkup(
    createElement(FormularioRenovacionPedida, {
      modo,
      prefijo: "f",
      prestamo,
      hoy: HOY,
      valoresIniciales: { ...formularioInicial(prestamo, HOY), entregado: "100.000" },
      accion: vi.fn(),
    }),
  );
}

describe("T-32 · R-16: formulario de la renovación pedida", () => {
  it("el trabajador la pide con nota y sin nada de la tasa del dueño", () => {
    const html = ver("pedir", PARA_EL_TRABAJADOR);
    expect(html).toContain('name="nota"');
    expect(html).toContain("Revisar solicitud");
    expect(html).not.toContain("tasaDueno");
    expect(html).not.toContain("Tu interés mensual");
    expect(html).not.toContain("Tu ganancia");
  });

  it("el dueño la aprueba con su tasa y ve lo que pasa al trabajador, sin nota", () => {
    const html = ver("aprobar", PRESTAMO);
    expect(html).toContain('name="tasaDueno" value="10"');
    expect(html).toContain("Tu interés mensual");
    expect(html).toMatch(/Incluye[^<]*15\.000 del interés de Pedro/);
    expect(html).not.toContain('name="nota"');
  });

  it("R-06: la fecha va desde el último pago hasta hoy", () => {
    const fecha = /<input[^>]*type="date"[^>]*>/.exec(ver("pedir", PARA_EL_TRABAJADOR))?.[0];
    expect(fecha).toContain('min="2026-12-08"');
    expect(fecha).toContain(`max="${HOY}"`);
  });
});

describe("T-32 · R-06: el préstamo cambia con la confirmación abierta", () => {
  beforeEach(() => {
    // Lo que se revisó: 270.000 + 100.000 = 370.000 al 20 % → 444.000.
    const { saldo, ciclo, limite, trabajador } = PRESTAMO;
    const r = validarRenovacion(
      { ...formularioInicial(PRESTAMO, HOY), entregado: "100.000" },
      { saldo, hoy: HOY, limite, trabajadorId: trabajador?.id ?? null },
    );
    if (!r.ok) throw new Error("la renovación de prueba no es válida");
    simulado.revisado = { prestamo: r.valor.prestamo, base: { saldo, ciclo, limite } };
    return () => Object.assign(simulado, { revisado: null, enviando: false });
  });
  const CON_UN_PAGO = { ...PRESTAMO, saldo: 180_000 };

  it("sin cambios, confirma las cifras revisadas", () => {
    const html = ver("aprobar", PRESTAMO);
    expect(html).toContain("Aprobar la renovación");
    expect(html).toContain("444.000");
  });

  it("si cambió el saldo, vuelve a los campos y lo avisa: no deja aprobar cifras viejas", () => {
    const html = ver("aprobar", CON_UN_PAGO);
    expect(html).toContain(AVISO_REVISAR_OTRA_VEZ);
    expect(html).toContain("Revisar y aprobar");
    expect(html).not.toContain("Aprobar la renovación");
  });

  it("si cambia cuando ya se está mandando, va el saldo que se revisó (la base lo compara)", () => {
    simulado.enviando = true;
    const html = ver("aprobar", CON_UN_PAGO);
    expect(html).toContain('name="saldo" value="270000"');
    expect(html).toContain("Enviando…");
  });
});
