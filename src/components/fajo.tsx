import { girosRoseta, trazoRoseta } from "@/lib/guilloche";

/**
 * Ilustración de la marca: un fajo de billetes en abanico con su fajilla de papel y dos monedas.
 * Billetes genéricos de Préstamos JE (signo $ y monograma), sin imitar ninguna moneda real.
 * Decorativa: se oculta a los lectores de pantalla.
 */

const GUILLOCHE = [
  { radio: 30, amplitud: 4, ondas: 12, capas: 3 },
  { radio: 19, amplitud: 3, ondas: 8, capas: 2 },
].flatMap((a) => girosRoseta(a.ondas, a.capas).map((g) => ({ d: trazoRoseta(a), g })));

const LETRA = { fontFamily: "var(--letra-titulo)", fontWeight: 800 } as const;

/** Un billete de 260 × 130 con el origen en su centro. */
function BilleteDibujo({ fondo, tinta, linea }: { fondo: string; tinta: string; linea: string }) {
  return (
    <g>
      <rect x="-130" y="-65" width="260" height="130" rx="10" fill={fondo} />
      <rect
        x="-121"
        y="-56"
        width="242"
        height="112"
        rx="6"
        fill="none"
        stroke={linea}
        strokeWidth="1.2"
      />
      {/* Ondas de seguridad a lo largo del billete */}
      {[38, 46].map((y) => (
        <path
          key={y}
          d={`M-112 ${y} q14 -10 28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0`}
          fill="none"
          stroke={linea}
          strokeWidth="1"
        />
      ))}
      {/* Medallón con guilloché y el signo de pesos */}
      <g transform="translate(52 -6)" fill="none" stroke={linea} strokeWidth="0.8">
        {GUILLOCHE.map(({ d, g }, i) => (
          <path key={i} d={d} transform={`rotate(${g})`} />
        ))}
      </g>
      <text x="52" y="5" textAnchor="middle" fontSize="34" fill={tinta} style={LETRA}>
        $
      </text>
      {/* Esquinas */}
      <text x="-108" y="-30" fontSize="20" fill={tinta} style={LETRA}>
        $
      </text>
      <text x="-108" y="16" fontSize="13" fill={tinta} style={LETRA} letterSpacing="1">
        JE
      </text>
    </g>
  );
}

function Moneda({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} fill="#8fc45a" />
      <circle r={r - 3} fill="#b9e27a" />
      <circle r={r - 7} fill="none" stroke="#5f9a3a" strokeWidth="1.2" strokeDasharray="2 2.2" />
      <text y={r * 0.36} textAnchor="middle" fontSize={r * 1.05} fill="#2c5a1f" style={LETRA}>
        $
      </text>
    </g>
  );
}

export function Fajo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 360 260" aria-hidden="true">
      <g transform="translate(170 120)">
        <g transform="rotate(-16)">
          <BilleteDibujo fondo="#0f6a59" tinta="#b9e27a" linea="rgb(230 245 200 / 0.28)" />
        </g>
        <g transform="rotate(-6) translate(6 4)">
          <BilleteDibujo fondo="#3fa57f" tinta="#e6f5c8" linea="rgb(230 245 200 / 0.4)" />
        </g>
        <g transform="rotate(5) translate(12 10)">
          <BilleteDibujo fondo="#e6f5c8" tinta="#00463c" linea="rgb(0 70 60 / 0.35)" />
          {/* Fajilla de papel que amarra el fajo */}
          <rect
            x="-58"
            y="-70"
            width="34"
            height="140"
            fill="#ffffff"
            fillOpacity="0.92"
            stroke="#b9e27a"
          />
          <text
            transform="translate(-36 0) rotate(-90)"
            textAnchor="middle"
            fontSize="11"
            fill="#00463c"
            letterSpacing="2"
            style={LETRA}
          >
            PRÉSTAMOS JE
          </text>
        </g>
      </g>
      <Moneda x={290} y={212} r={26} />
      <Moneda x={250} y={232} r={19} />
    </svg>
  );
}
