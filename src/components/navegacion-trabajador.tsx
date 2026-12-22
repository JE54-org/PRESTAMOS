"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import estilos from "./navegacion.module.css";

// Área del trabajador (R-16): mismo estilo de la navegación del administrador, con sus secciones.
const SECCIONES = [
  {
    ruta: "/trabajador",
    nombre: "Mis clientes",
    icono: (
      <>
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.2a3.2 3.2 0 0 1 0 5.6M17.5 14.8c1.6.6 2.6 2.2 3 4.7" />
      </>
    ),
  },
  {
    ruta: "/trabajador/pagos",
    nombre: "Pagos",
    icono: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M14.8 9.2c-.5-.9-1.5-1.4-2.8-1.4-1.6 0-2.7.8-2.7 2s1 1.7 2.7 2.1c1.8.4 2.9 1 2.9 2.2s-1.2 2.1-2.9 2.1c-1.4 0-2.5-.6-3-1.6M12 6.2v1.6M12 16.2v1.6" />
      </>
    ),
  },
  {
    ruta: "/trabajador/solicitudes",
    nombre: "Solicitudes",
    icono: (
      <>
        <rect x="5" y="3" width="14" height="18" rx="2.5" />
        <path d="M8.5 8h7M8.5 12h7M8.5 16h4" />
      </>
    ),
  },
  {
    ruta: "/trabajador/ganancia",
    nombre: "Mi ganancia",
    icono: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2.5" />
        <circle cx="12" cy="12" r="2.6" />
        <path d="M6.5 9.5v5M17.5 9.5v5" />
      </>
    ),
  },
  {
    ruta: "/trabajador/simulador",
    nombre: "Simulador",
    icono: (
      <>
        <rect x="5" y="3" width="14" height="18" rx="2.5" />
        <path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" />
      </>
    ),
  },
];

export default function NavegacionTrabajador() {
  const ruta = usePathname();

  return (
    <nav className={estilos.nav} aria-label="Secciones">
      {SECCIONES.map((s) => {
        const activa = s.ruta === "/trabajador" ? ruta === "/trabajador" : ruta.startsWith(s.ruta);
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
          </Link>
        );
      })}
    </nav>
  );
}
