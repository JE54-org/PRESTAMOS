"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import estilos from "./trabajador.module.css";

/** El aviso de solicitud enviada, con el foco para que se note (R-16, T-32). */
export function Enviada({ children }: { children: React.ReactNode }) {
  const aviso = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    aviso.current?.focus();
  }, []);
  return (
    <section className={`panel ${estilos.formulario}`}>
      <p ref={aviso} tabIndex={-1} className={estilos.exito} role="status">
        Solicitud enviada. {children} Nada cambia hasta que el dueño la apruebe.
      </p>
      <p className={estilos.atajos}>
        <Link href="/trabajador/solicitudes" className="boton">
          Ver mis solicitudes
        </Link>
        <Link href="/trabajador" className="boton boton-secundario">
          Mis clientes
        </Link>
      </p>
    </section>
  );
}
