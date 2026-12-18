// Ícono de la marca para la app instalable (R-11, T-26), dibujado con next/og (ImageResponse)
// a partir del mismo diseño de src/app/icon.svg: fondo verde billete y monograma "JE".
import { ImageResponse } from "next/og";

/** - "redondeado": como el favicon, esquinas redondeadas y transparentes (purpose "any").
 *  - "lleno": cuadrado completo sin transparencia; iPhone le pone sus propias esquinas.
 *  - "seguro": cuadrado completo con el monograma al 80 % (purpose "maskable"): Android recorta
 *    el ícono con su forma (círculo, gota...) y solo garantiza el círculo central del 80 %. */
export type FormaIcono = "redondeado" | "lleno" | "seguro";

export function imagenIcono(tamano: number, forma: FormaIcono): ImageResponse {
  // El diseño vive en una cuadrícula de 32. Para "seguro" se aleja la cámara (viewBox de 40
  // centrado), así el monograma ocupa el 80 % y el fondo sigue llenando todo el cuadro.
  const vista = forma === "seguro" ? "-4 -4 40 40" : "0 0 32 32";
  return new ImageResponse(
    <svg width={tamano} height={tamano} viewBox={vista} xmlns="http://www.w3.org/2000/svg">
      {forma === "redondeado" ? (
        <rect width={32} height={32} rx={8} fill="#00463c" />
      ) : (
        <rect x={-4} y={-4} width={40} height={40} fill="#00463c" />
      )}
      <path fill="#e6f5c8" d="M9 9h6v9.5a4.5 4.5 0 0 1-9 0V17h3v1.5a1.5 1.5 0 0 0 3 0V12H9z" />
      <path fill="#b9e27a" d="M17 9h8v3h-5v2.5h4.5v3H20V20h5v3h-8z" />
    </svg>,
    { width: tamano, height: tamano },
  );
}
