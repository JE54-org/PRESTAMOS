import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { textoPendientes } from "@/lib/cobro-trabajador";
import { contarCobrosPendientes } from "@/lib/servidor/cobros-trabajador";
import { contarSolicitudesPendientes } from "@/lib/servidor/solicitudes";
import { contarCambiosPendientes } from "@/lib/servidor/solicitudes-cambio";
import estilos from "./aviso-solicitudes.module.css";

/**
 * Barra que recuerda, en todas las pantallas del administrador, que hay solicitudes de crédito,
 * pagos y cambios de los trabajadores por responder (R-16, T-14b, T-32). Lleva a Solicitudes, donde se aprueban.
 * Sin pendientes (o si no se pudo contar) no se muestra: el aviso no debe tumbar la pantalla.
 */
export async function AvisoSolicitudes() {
  let texto: string | null = null;
  try {
    const [solicitudes, cobros, cambios] = await Promise.all([
      contarSolicitudesPendientes(),
      contarCobrosPendientes(),
      contarCambiosPendientes(),
    ]);
    texto = textoPendientes(solicitudes, cobros, cambios);
  } catch (e) {
    unstable_rethrow(e);
    console.error("Aviso de pendientes: no se pudo contar", e instanceof Error ? e.message : e);
    return null;
  }
  if (texto === null) return null;
  return (
    <div className={estilos.barra} role="status">
      <Link href="/admin/solicitudes" className={estilos.enlace}>
        <span className={estilos.punto} aria-hidden="true" />
        <span>{texto}</span>
        <b>Revisar</b>
      </Link>
    </div>
  );
}
