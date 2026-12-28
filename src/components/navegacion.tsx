"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { SECCIONES, seccionActiva, type IconoSeccion as Icono } from "@/lib/secciones-admin";
import { IconoSeccion } from "./icono-seccion";
import estilos from "./navegacion-admin.module.css";

type Contadores = Partial<Record<Icono, ReactNode>>;

/**
 * El menú con sus enlaces; `ruta` marca la sección activa (null: ninguna, mientras se conoce).
 * `contadores`: el número junto a una sección, por su ícono (los arma el servidor: cobros de hoy en
 * "Panel", ver ContadorCobros; por aprobar en "Solicitudes", ver ContadorSolicitudes).
 */
export function EnlacesNavegacion({
  ruta,
  contadores,
}: {
  ruta: string | null;
  contadores?: Contadores;
}) {
  const activa = seccionActiva(ruta);
  return (
    <nav className={estilos.nav} aria-label="Secciones">
      {SECCIONES.map((s) => (
        <Link
          key={s.ruta}
          href={s.ruta}
          className={estilos.enlace}
          data-seccion={s.icono}
          data-solo-pc={s.enBarra ? undefined : ""}
          aria-current={activa === s.ruta ? "page" : undefined}
        >
          <span className={estilos.icono}>
            <IconoSeccion nombre={s.icono} />
          </span>
          {s.nombre}
          {contadores?.[s.icono]}
        </Link>
      ))}
    </nav>
  );
}

/**
 * El menú con la sección de la dirección actual. Con rutas dinámicas (la ficha del cliente,
 * T-07d) la dirección no se conoce al prerenderizar: va dentro de un `<Suspense>` cuyo respaldo es
 * `EnlacesNavegacion` sin sección activa (node_modules/next/dist/docs/app/api-reference/functions/use-pathname.md).
 */
export default function Navegacion({ contadores }: { contadores?: Contadores }) {
  return <EnlacesNavegacion ruta={usePathname()} contadores={contadores} />;
}
