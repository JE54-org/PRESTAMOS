"use client";

import { useId } from "react";
import { girosRoseta, trazoRoseta } from "@/lib/guilloche";

/** Anillos de la roseta: cada uno es una curva que se gira `capas` veces. */
const ANILLOS = [
  { radio: 84, amplitud: 10, ondas: 18, capas: 6 },
  { radio: 60, amplitud: 9, ondas: 14, capas: 5 },
  { radio: 36, amplitud: 7, ondas: 10, capas: 4 },
].map((a) => ({ ...a, d: trazoRoseta(a), giros: girosRoseta(a.ondas, a.capas) }));

/**
 * Roseta de guilloché, como en el centro de un billete. Decorativa: se oculta a los lectores de
 * pantalla. Hereda el color del texto (`currentColor`); la opacidad la pone quien la usa.
 */
export function Roseta({ className, dibujar = false }: { className?: string; dibujar?: boolean }) {
  const id = useId();
  return (
    <svg
      className={className}
      viewBox="-100 -100 200 200"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.45"
      aria-hidden="true"
      data-dibujar={dibujar || undefined}
    >
      <defs>
        {ANILLOS.map((a, i) => (
          <path key={i} id={`${id}-${i}`} d={a.d} pathLength={1} />
        ))}
      </defs>
      {ANILLOS.map((a, i) =>
        a.giros.map((g) => (
          <use key={`${i}-${g}`} href={`#${id}-${i}`} transform={`rotate(${g})`} />
        )),
      )}
      <circle r="96" strokeWidth="0.6" />
      <circle r="22" strokeWidth="0.6" />
      {/* Signo de pesos en el medallón central, como en un billete. */}
      <text
        y="12"
        textAnchor="middle"
        fontSize="34"
        fill="currentColor"
        stroke="none"
        style={{ fontFamily: "var(--letra-titulo)", fontWeight: 800 }}
      >
        $
      </text>
    </svg>
  );
}
