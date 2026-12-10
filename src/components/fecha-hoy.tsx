"use client";

import { useSyncExternalStore } from "react";
import { fechaEnColombia } from "@/lib/prestamo";
import { formatearFecha } from "@/lib/resumen";

const sinSuscripcion = () => () => {};

/** Fecha de hoy en Colombia; "" en el servidor (con cacheComponents la hora no se lee al prerenderizar). */
function useHoy(): string {
  return useSyncExternalStore(
    sinSuscripcion,
    () => fechaEnColombia(new Date()),
    () => "",
  );
}

const FECHA_HOY = new Intl.DateTimeFormat("es-CO", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Fecha de hoy en Colombia, escrita completa ("domingo, 6 de diciembre de 2026"). Se calcula en
 * el navegador: con cacheComponents no se puede leer la hora durante el prerender
 * (node_modules/next/dist/docs/messages/next-prerender-current-time-client.md).
 */
export function FechaHoy() {
  const hoy = useHoy();
  if (!hoy) return null;
  const texto = formatearFecha(hoy, FECHA_HOY);
  return <time dateTime={hoy}>{texto.charAt(0).toUpperCase() + texto.slice(1)}</time>;
}
