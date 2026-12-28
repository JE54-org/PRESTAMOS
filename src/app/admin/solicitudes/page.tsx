import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { leerResumenCaja } from "@/lib/servidor/caja";
import { listarCobrosPendientes } from "@/lib/servidor/cobros-trabajador";
import { listarSolicitudesPendientes } from "@/lib/servidor/solicitudes";
import { TarjetaCobro } from "../trabajadores/tarjeta-cobro";
import { TarjetaSolicitud } from "../trabajadores/tarjeta-solicitud";
import estilos from "../trabajadores/trabajadores.module.css";

export const metadata = { title: "Solicitudes" };

/** Lee algo que no es indispensable; si falla, devuelve null y la pantalla sigue (queda en el registro). */
async function opcional<T>(leer: () => Promise<T>, que: string): Promise<T | null> {
  try {
    return await leer();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Solicitudes: no se pudo leer ${que}`, e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Solicitudes de crédito y pagos de los trabajadores que esperan tu respuesta (R-16, T-14b).
 * Primero los pagos (son dinero que ya te entregaron o te van a entregar).
 */
async function PorAprobar() {
  // Si los pagos no se pueden leer, las solicitudes de crédito se siguen viendo (con un aviso).
  const [solicitudes, cobros, caja] = await Promise.all([
    listarSolicitudesPendientes(),
    opcional(listarCobrosPendientes, "los pagos pendientes"),
    opcional(leerResumenCaja, "la caja"),
  ]);
  const total = solicitudes.length + (cobros?.length ?? 0);
  if (total === 0 && cobros !== null) {
    return (
      <div className={`panel ${estilos.sinSolicitudes}`}>
        <p>
          No tienes solicitudes por aprobar. Cuando un trabajador pida un crédito o registre un
          pago, sale aquí.
        </p>
        <Link href="/admin/trabajadores" className="boton boton-secundario">
          Ver trabajadores
        </Link>
      </div>
    );
  }
  return (
    <section className={estilos.porAprobar} aria-labelledby="titulo-por-aprobar">
      <h2 id="titulo-por-aprobar">
        Por aprobar <span className={estilos.cuenta}>{total}</span>
      </h2>
      {cobros === null && (
        <p className={estilos.avisoCaja} role="status">
          No se pudieron leer los pagos de los trabajadores. Recarga la página en un momento.
        </p>
      )}
      <ul className={estilos.lista}>
        {cobros?.map((c) => (
          <TarjetaCobro key={c.id} cobro={c} />
        ))}
        {solicitudes.map((s) => (
          <TarjetaSolicitud
            key={s.id}
            solicitud={{ ...s, clienteNuevo: s.clienteId === null }}
            disponible={caja?.disponible ?? null}
          />
        ))}
      </ul>
    </section>
  );
}

export default function PaginaSolicitudes() {
  return (
    <main className="contenido">
      <EncabezadoModulo titulo="Solicitudes">
        Los créditos que te piden y los pagos que registran tus trabajadores: apruébalos o
        recházalos.
      </EncabezadoModulo>
      <Suspense fallback={<p className="panel">Cargando solicitudes…</p>}>
        <PorAprobar />
      </Suspense>
    </main>
  );
}
