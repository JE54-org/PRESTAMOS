// T-32 · R-16: la tarjeta de un cambio, renderizada en el servidor con las acciones simuladas.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Con qué acción queda conectado cada formulario (lo demás de React es el de verdad).
const conectadas = vi.hoisted(() => [] as unknown[]);
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  const useActionState = (...a: Parameters<typeof react.useActionState>) => {
    conectadas.push(a[0]);
    return react.useActionState(...a);
  };
  return { ...react, useActionState };
});
vi.mock("./acciones-cambios", () => ({
  aprobarAnulacionAccion: vi.fn(),
  aprobarCorreccionAccion: vi.fn(),
  aprobarRenovacionAccion: vi.fn(),
  rechazarCambioAccion: vi.fn(),
}));

import type { CambioPendiente } from "@/lib/servidor/solicitudes-cambio";
import {
  aprobarAnulacionAccion,
  aprobarCorreccionAccion,
  rechazarCambioAccion,
} from "./acciones-cambios";
import { TarjetaCambio } from "./tarjeta-cambio";

const BASE = {
  id: "k-1",
  trabajador: "Pedro",
  cliente: { nombre: "Ana Prueba", cedula: "1053456789" },
  nota: null,
  pedido: "2026-12-23",
  aviso: null,
};
const ANULACION: CambioPendiente = {
  ...BASE,
  tipo: "anular_abono",
  valor: 90_000,
  fecha: "2026-12-08",
  motivo: "Era de otro cliente",
  saldo: 270_000,
};
const RENOVACION: CambioPendiente = {
  ...BASE,
  tipo: "renovacion",
  resumen: {
    entregado: 100_000,
    meses: 1,
    frecuencia: "semanal",
    tasa: 2000,
    fecha: "2026-12-20",
  },
  prestamo: {
    id: "p",
    ciclo: 1,
    cliente: { nombre: "Ana Prueba", cedula: "1053456789", barrio: "Centro" },
    trabajador: { id: "t", nombre: "Pedro", activo: true },
    saldo: 270_000,
    interesTrabajadorPendiente: 0,
    meses: 1,
    frecuencia: "semanal",
    tasa: 2000,
    tasaDueno: 1000,
    desembolso: "2026-12-01",
    limite: { desde: "2026-12-08", motivo: "abono" },
    deshacer: null,
  },
  valores: {
    prestamo: "p",
    entregado: "100.000",
    fecha: "2026-12-20",
    meses: "1",
    frecuencia: "semanal",
    tasa: "20",
    tasaDueno: "10",
  },
};

const ver = (cambio: CambioPendiente, disponible = 500_000, inicio = "2026-12-01") =>
  renderToStaticMarkup(
    createElement(TarjetaCambio, { cambio, hoy: "2026-12-24", caja: { disponible, inicio } }),
  ).replace(/\u00a0/g, " ");

describe("T-32 · R-16: tarjeta de un cambio", () => {
  it("anular: dice el pago, el motivo, cómo queda el saldo y deja aprobar", () => {
    const html = ver(ANULACION);
    expect(html).toContain("Era de otro cliente");
    expect(html).toContain("360.000");
    expect(html).toContain("Aprobar: anular el pago");
    expect(html).toContain("Ese dinero sale de la caja.");
  });

  it("anular un pago de antes de abrir la caja no dice que sale dinero", () => {
    const html = ver(ANULACION, 500_000, "2026-12-10");
    expect(html).not.toContain("sale de la caja");
    expect(html).toContain("La caja no cambia");
  });

  it("si ya no se puede aprobar, dice por qué y solo deja rechazar", () => {
    const html = ver({ ...ANULACION, aviso: { texto: "Ese pago ya se anuló.", rechazar: true } });
    expect(html).toContain("Ese pago ya se anuló.");
    expect(html).toContain("¿Por qué la rechazas?");
    expect(html).not.toContain("Aprobar");
    // No hay otra salida a la que volver.
    expect(html).not.toContain("Volver");
  });

  it("si hay que esperar, no deja aprobar pero tampoco obliga a rechazar", () => {
    const html = ver({ ...RENOVACION, aviso: { texto: "Tiene pagos.", rechazar: false } });
    expect(html).toContain("Tiene pagos.");
    expect(html).toContain("Rechazar");
    expect(html).not.toContain("¿Por qué la rechazas?");
    expect(html).not.toContain("Revisar y aprobar");
  });

  it("cada tipo queda conectado a su propia acción de aprobar", () => {
    conectadas.length = 0;
    ver(ANULACION);
    expect(conectadas).toEqual([aprobarAnulacionAccion, rechazarCambioAccion]);
    conectadas.length = 0;
    const html = ver({
      ...BASE,
      tipo: "datos_cliente",
      cambios: [{ campo: "cedula", antes: "1.053.456.789", despues: "1.053.456.780" }],
      pinNuevo: "6780",
    });
    expect(conectadas).toEqual([aprobarCorreccionAccion, rechazarCambioAccion]);
    // El PIN con el que entra el cliente cambia: el dueño lo ve antes de aprobar.
    expect(html).toMatch(/PIN[^<]*6780/);
  });

  it("datos: muestra antes y después", () => {
    const html = ver({
      ...BASE,
      tipo: "datos_cliente",
      cambios: [{ campo: "barrio", antes: "Centro", despues: "Chipre" }],
      pinNuevo: null,
    });
    expect(html).toMatch(/Antes: <\/span>Centro/);
    expect(html).toMatch(/Después: <\/span>Chipre/);
  });

  it("renovar: trae lo pedido para ajustar, la tasa del dueño y avisa si la caja no alcanza", () => {
    const html = ver(RENOVACION, 50_000);
    expect(html).toContain("Tu interés mensual");
    expect(html).toMatch(/name="saldo" value="270000"/);
    expect(html).toContain('name="solicitud" value="k-1"');
    expect(html).toContain("Revisar y aprobar");
    expect(html).toContain("En la caja hay");
    expect(ver(RENOVACION)).not.toContain("En la caja hay");
    // El aviso de la fecha es el de renovar (avisoFechaCaja), con la apertura real de la caja.
    const antesDeLaCaja = ver(RENOVACION, 50_000, "2026-12-24");
    expect(antesDeLaCaja).toContain("este dinero no sale de ella");
    // Si no sale de la caja, tampoco se avisa que no alcanza.
    expect(antesDeLaCaja).not.toContain("En la caja hay");
  });
});
