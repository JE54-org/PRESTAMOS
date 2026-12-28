import { unstable_rethrow } from "next/navigation";
import { cobrosPendientesHoy } from "@/lib/cobros";
import { leerResumenPanel } from "@/lib/servidor/panel";
import estilos from "./navegacion-admin.module.css";

/** Cuántos préstamos hay que cobrar hoy (atrasados + hoy), junto a "Panel" en el menú (T-11). */
export async function ContadorCobros() {
  let pendientes = 0;
  try {
    pendientes = cobrosPendientesHoy((await leerResumenPanel()).resumen.alertas);
  } catch (e) {
    unstable_rethrow(e);
    // El menú no debe romper la página: sin contador, y queda el registro del error.
    console.error("Menú: no se pudieron contar los cobros", e instanceof Error ? e.message : e);
  }
  if (pendientes === 0) return null;
  return (
    <span className={estilos.contador}>
      {pendientes}
      <span className="solo-lector"> por cobrar hoy</span>
    </span>
  );
}
