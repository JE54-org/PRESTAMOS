// Ícono "maskable" 512 × 512 del manifiesto (R-11, T-26): Android lo recorta con su forma.
// Sin datos de la petición: se genera en el build.
import { imagenIcono } from "../dibujo";

export function GET() {
  return imagenIcono(512, "seguro");
}
