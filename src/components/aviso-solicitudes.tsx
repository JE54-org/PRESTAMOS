import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { contarSolicitudesPendientes } from "@/lib/servidor/solicitudes";
import estilos from "./aviso-solicitudes.module.css";

/**
 * Barra que recuerda, en todas las pantallas del administrador, que hay solicitudes de crédito de
 * los trabajadores por responder (R-16). Lleva a Trabajadores, donde se aprueban. Sin pendientes (o
 * si no se pudo contar) no se muestra: el aviso no debe tumbar la pantalla.
 */
export async function AvisoSolicitudes() {
  let pendientes = 0;
  try {
    pendientes = await contarSolicitudesPendientes();
  } catch (e) {
    unstable_rethrow(e);
    console.error("Aviso de solicitudes: no se pudo contar", e instanceof Error ? e.message : e);
    return null;
  }
  if (pendientes === 0) return null;
  return (
    <div className={estilos.barra} role="status">
      <Link href="/admin/trabajadores#por-aprobar" className={estilos.enlace}>
        <span className={estilos.punto} aria-hidden="true" />
        <span>
          {pendientes === 1
            ? "Tienes 1 solicitud de crédito por aprobar"
            : `Tienes ${pendientes} solicitudes de crédito por aprobar`}
        </span>
        <b>Revisar</b>
      </Link>
    </div>
  );
}
