// Ícono 192 × 192 del manifiesto (R-11, T-26). Sin datos de la petición: se genera en el build.
import { imagenIcono } from "../dibujo";

export function GET() {
  return imagenIcono(192, "redondeado");
}
