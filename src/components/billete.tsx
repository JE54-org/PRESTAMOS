import type { ReactNode } from "react";
import { Roseta } from "./roseta";
import estilos from "./billete.module.css";

const MICROTEXTO = "PRÉSTAMOS JE ".repeat(60);

/** Banda de microtexto del borde de un billete. Quien la usa ajusta posición y opacidad. */
export function Microtexto({ className = "" }: { className?: string }) {
  return (
    <span className={`${estilos.microtexto} ${className}`} aria-hidden="true">
      {MICROTEXTO}
    </span>
  );
}

/**
 * Bloque verde con el lenguaje de un billete: marco interior fino, roseta de guilloché y banda
 * de microtexto. Es la firma visual de la marca: se usa solo para el resultado principal de
 * cada pantalla. El contenido hereda la paleta invertida de `.bloque-verde`.
 */
export function Billete({
  children,
  className = "",
  etiqueta,
  ...resto
}: {
  children: ReactNode;
  className?: string;
  etiqueta?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, "children" | "className">) {
  return (
    <section
      className={`bloque-verde ${estilos.billete} ${className}`}
      aria-label={etiqueta}
      {...resto}
    >
      <Roseta className={estilos.roseta} />
      <Microtexto />
      <div className={estilos.contenido}>{children}</div>
    </section>
  );
}
