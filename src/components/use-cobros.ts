"use client";

import { useMemo, useSyncExternalStore } from "react";
import { alertasDeCobro, type AlertasCobro } from "@/lib/cobros";
import { creditosDeEjemplo } from "@/lib/ejemplo-cobros";
import { fechaEnColombia } from "@/lib/prestamo";

/**
 * Mientras no hay base conectada (T-06, T-07), en desarrollo se muestran créditos de ejemplo;
 * en un build de producción la lista queda vacía.
 */
export const HAY_EJEMPLO = process.env.NODE_ENV !== "production";

const sinSuscripcion = () => () => {};

/** Fecha de hoy en Colombia; "" en el servidor (con cacheComponents la hora no se lee al prerenderizar). */
export function useHoy(): string {
  return useSyncExternalStore(
    sinSuscripcion,
    () => fechaEnColombia(new Date()),
    () => "",
  );
}

/** Alertas de cobro de hoy; null mientras no se conoce la fecha (en el servidor). */
export function useCobros(): { hoy: string; alertas: AlertasCobro } | null {
  const hoy = useHoy();
  return useMemo(() => {
    if (!hoy) return null;
    const creditos = HAY_EJEMPLO ? creditosDeEjemplo(hoy) : [];
    return { hoy, alertas: alertasDeCobro(creditos, hoy) };
  }, [hoy]);
}
