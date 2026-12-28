import { unstable_rethrow } from "next/navigation";
import { contarCobrosPendientes } from "@/lib/servidor/cobros-trabajador";
import { contarSolicitudesPendientes } from "@/lib/servidor/solicitudes";
import estilos from "./navegacion-admin.module.css";

/** Cuántas solicitudes y pagos hay por aprobar (T-14b), junto a "Solicitudes" en el menú (T-30, R-16). */
export async function ContadorSolicitudes() {
  let pendientes = 0;
  try {
    const [solicitudes, cobros] = await Promise.all([
      contarSolicitudesPendientes(),
      contarCobrosPendientes(),
    ]);
    pendientes = solicitudes + cobros;
  } catch (e) {
    unstable_rethrow(e);
    // El menú no debe romper la página: sin contador, y queda el registro del error.
    console.error("Menú: no se pudo contar las solicitudes", e instanceof Error ? e.message : e);
  }
  if (pendientes === 0) return null;
  return (
    <span className={estilos.contador}>
      {pendientes}
      <span className="solo-lector"> por aprobar</span>
    </span>
  );
}
