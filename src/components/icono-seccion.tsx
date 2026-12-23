import type { ReactNode } from "react";
import type { IconoSeccion as Nombre } from "@/lib/secciones-admin";

const TRAZOS: Record<Nombre, ReactNode> = {
  panel: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  clientes: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.8c1.6.6 2.6 2.2 3 4.7" />
    </>
  ),
  abonar: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <path d="M12 9v6M9 12h6M5.8 12h.01M18.2 12h.01" />
    </>
  ),
  caja: (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2.5" />
      <path d="M3 10h18M7 15h3" />
    </>
  ),
  cierres: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="2.5" />
      <path d="M4 10h16M8.5 3v4M15.5 3v4M9 15.5l2.2 2.2 4-4.2" />
    </>
  ),
  solicitudes: (
    <>
      <path d="M4 13.5 6.2 5.6A1.5 1.5 0 0 1 7.7 4.5h8.6a1.5 1.5 0 0 1 1.5 1.1L20 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z" />
      <path d="M4 13.5h4.5l1.2 2.3h4.6l1.2-2.3H20" />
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
  metas: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12h.01" />
    </>
  ),
};

/** Ícono de línea de un módulo del administrador. */
export function IconoSeccion({ nombre, tamano = 22 }: { nombre: Nombre; tamano?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={tamano}
      height={tamano}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {TRAZOS[nombre]}
    </svg>
  );
}
