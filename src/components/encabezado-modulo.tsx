import Link from "next/link";
import type { ReactNode } from "react";
import estilos from "./encabezado-modulo.module.css";
import { IconoSeccion } from "./icono-seccion";

export interface Paso {
  href: string;
  nombre: string;
}

/** Botones para volver (T-30): siempre al panel y, en las pantallas internas, al módulo de antes. */
export function Volver({ pasos = [] }: { pasos?: readonly Paso[] }) {
  return (
    <nav className={estilos.volver} aria-label="Volver">
      <Link href="/admin" aria-label="Volver al panel">
        <span aria-hidden="true">←</span>
        <IconoSeccion nombre="panel" tamano={18} />
        Panel
      </Link>
      {pasos.map((p) => (
        <Link key={p.href} href={p.href} aria-label={`Volver a ${p.nombre}`}>
          <span aria-hidden="true">←</span>
          {p.nombre}
        </Link>
      ))}
    </nav>
  );
}

/** Encabezado de todos los módulos del administrador: volver, título, qué es y sus acciones. */
export function EncabezadoModulo({
  titulo,
  children,
  pasos,
  acciones,
}: {
  titulo: string;
  /** Una frase de para qué sirve la pantalla. */
  children?: ReactNode;
  pasos?: readonly Paso[];
  acciones?: ReactNode;
}) {
  return (
    <header className={estilos.encabezado}>
      <Volver pasos={pasos} />
      <div className={estilos.fila}>
        <div className={estilos.texto}>
          <h1>{titulo}</h1>
          {children && <p>{children}</p>}
        </div>
        {acciones && <div className={estilos.acciones}>{acciones}</div>}
      </div>
    </header>
  );
}
