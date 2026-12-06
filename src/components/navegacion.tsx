"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import estilos from "./navegacion.module.css";

const ICONOS = {
  inicio: <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" />,
  simulador: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2.5" />
      <path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" />
    </>
  ),
};

const SECCIONES = [
  { ruta: "/admin", nombre: "Panel", icono: ICONOS.inicio },
  { ruta: "/admin/simulador", nombre: "Simulador", icono: ICONOS.simulador },
];

export default function Navegacion() {
  const ruta = usePathname();

  return (
    <nav className={estilos.nav} aria-label="Secciones">
      {SECCIONES.map((s) => {
        const activa = s.ruta === "/admin" ? ruta === "/admin" : ruta.startsWith(s.ruta);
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
