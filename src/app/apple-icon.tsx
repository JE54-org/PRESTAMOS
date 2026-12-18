// Ícono de inicio en iPhone y iPad (R-11, T-26): convención apple-icon de Next, que agrega
// <link rel="apple-touch-icon"> en todas las páginas. 180 × 180 es el tamaño de iPhone.
import { imagenIcono } from "./iconos/dibujo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function IconoApple() {
  return imagenIcono(size.width, "lleno");
}
