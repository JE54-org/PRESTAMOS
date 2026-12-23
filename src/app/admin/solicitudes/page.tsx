import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { leerResumenCaja } from "@/lib/servidor/caja";
import { listarSolicitudesPendientes } from "@/lib/servidor/solicitudes";
import { TarjetaSolicitud } from "../trabajadores/tarjeta-solicitud";
import estilos from "../trabajadores/trabajadores.module.css";

export const metadata = { title: "Solicitudes" };

/** Lo disponible en la caja, para avisar si no alcanza; si no se puede leer, se aprueba sin ese aviso. */
async function leerDisponible(): Promise<number | null> {
  try {
    return (await leerResumenCaja()).disponible;
  } catch (e) {
    unstable_rethrow(e);
    console.error("Solicitudes: no se pudo leer la caja", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Solicitudes de crédito de los trabajadores que esperan tu respuesta (R-16). */
async function PorAprobar() {
  const [solicitudes, disponible] = await Promise.all([
    listarSolicitudesPendientes(),
    leerDisponible(),
  ]);
  if (solicitudes.length === 0) {
    return (
      <div className={`panel ${estilos.sinSolicitudes}`}>
        <p>No tienes solicitudes por aprobar. Cuando un trabajador pida un crédito, sale aquí.</p>
        <Link href="/admin/trabajadores" className="boton boton-secundario">
          Ver trabajadores
        </Link>
      </div>
    );
  }
  return (
    <section className={estilos.porAprobar} aria-labelledby="titulo-por-aprobar">
      <h2 id="titulo-por-aprobar">
        Por aprobar <span className={estilos.cuenta}>{solicitudes.length}</span>
      </h2>
      <ul className={estilos.lista}>
        {solicitudes.map((s) => (
          <TarjetaSolicitud
            key={s.id}
            solicitud={{ ...s, clienteNuevo: s.clienteId === null }}
            disponible={disponible}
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
        Los créditos que te piden tus trabajadores: revísalos y apruébalos o recházalos.
      </EncabezadoModulo>
      <Suspense fallback={<p className="panel">Cargando solicitudes…</p>}>
        <PorAprobar />
      </Suspense>
    </main>
  );
}
