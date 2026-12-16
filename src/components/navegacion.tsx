"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import estilos from "./navegacion.module.css";

const ICONOS = {
  inicio: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  clientes: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.8c1.6.6 2.6 2.2 3 4.7" />
    </>
  ),
  caja: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2.5" />
      <path d="M3 10h18M7 15h3" />
    </>
  ),
  trabajadores: (
    <>
      <circle cx="12" cy="7.5" r="3.2" />
      <path d="M5.5 20c.7-3.6 3.3-5.6 6.5-5.6s5.8 2 6.5 5.6M9.5 14.8 12 17.5l2.5-2.7" />
    </>
  ),
  simulador: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2.5" />
      <path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" />
    </>
  ),
};

const SECCIONES = [
  { ruta: "/admin", nombre: "Panel", icono: ICONOS.inicio },
  { ruta: "/admin/clientes", nombre: "Clientes", icono: ICONOS.clientes },
  { ruta: "/admin/caja", nombre: "Caja", icono: ICONOS.caja },
  { ruta: "/admin/trabajadores", nombre: "Trabajadores", icono: ICONOS.trabajadores },
  { ruta: "/admin/simulador", nombre: "Simulador", icono: ICONOS.simulador },
];

/**
 * La barra con sus enlaces; `ruta` marca la sección activa (null: ninguna, mientras se conoce).
 * `contador`: el número de cobros de hoy junto a "Panel" (lo arma el servidor, ver ContadorCobros).
 */
export function EnlacesNavegacion({
  ruta,
  contador,
}: {
  ruta: string | null;
  contador?: ReactNode;
}) {
  return (
    <nav className={estilos.nav} aria-label="Secciones">
      {SECCIONES.map((s) => {
        const activa =
          ruta !== null && (s.ruta === "/admin" ? ruta === "/admin" : ruta.startsWith(s.ruta));
        return (
          <Link
            key={s.ruta}
            href={s.ruta}
            className={estilos.enlace}
            aria-current={activa ? "page" : undefined}
          >
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {s.icono}
            </svg>
            {s.nombre}
            {s.ruta === "/admin" && contador}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * La barra con la sección de la dirección actual. Con rutas dinámicas (la ficha del cliente,
 * T-07d) la dirección no se conoce al prerenderizar: va dentro de un `<Suspense>` cuyo respaldo es
 * `EnlacesNavegacion` sin sección activa (node_modules/next/dist/docs/app/api-reference/functions/use-pathname.md).
 */
export default function Navegacion({ contador }: { contador?: ReactNode }) {
  return <EnlacesNavegacion ruta={usePathname()} contador={contador} />;
}
