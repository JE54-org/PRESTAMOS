import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { cajaParaPrestar } from "@/lib/servidor/caja";
import { listarCobrosPendientes } from "@/lib/servidor/cobros-trabajador";
import { listarSolicitudesPendientes } from "@/lib/servidor/solicitudes";
import { listarCambiosPendientes } from "@/lib/servidor/solicitudes-cambio";
import { TarjetaCobro } from "../trabajadores/tarjeta-cobro";
import { TarjetaSolicitud } from "../trabajadores/tarjeta-solicitud";
import estilos from "../trabajadores/trabajadores.module.css";
import { TarjetaCambio } from "./tarjeta-cambio";

export const metadata = { title: "Solicitudes" };

/** Lee una parte de la pantalla; si falla, devuelve null y el resto sigue (queda en el registro). */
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
 * Lo que los trabajadores pidieron y espera tu respuesta (R-16, T-14b, T-32). Primero los pagos (son
 * dinero que ya te entregaron o te van a entregar, y una renovación espera a que los respondas),
 * después los cambios y al final los créditos.
 */
async function PorAprobar() {
  const [solicitudes, cobros, pedidos, caja] = await Promise.all([
    opcional(listarSolicitudesPendientes, "las solicitudes de crédito"),
    opcional(listarCobrosPendientes, "los pagos pendientes"),
    opcional(listarCambiosPendientes, "los cambios pedidos"),
    // Si no se puede leer da null (y queda en el registro): se aprueba sin los avisos de la caja.
    cajaParaPrestar(),
  ]);
  const faltan = [
    cobros === null && "los pagos de los trabajadores",
    pedidos === null && "los cambios que pidieron",
    solicitudes === null && "las solicitudes de crédito",
  ].filter((f) => f !== false);
  const total = (solicitudes?.length ?? 0) + (cobros?.length ?? 0) + (pedidos?.cambios.length ?? 0);
  if (total === 0 && faltan.length === 0) {
    return (
      <div className={`panel ${estilos.sinSolicitudes}`}>
        <p>
          No tienes solicitudes por aprobar. Cuando un trabajador pida algo o registre un pago, sale
          aquí.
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
      {faltan.map((que) => (
        <p key={que} className={estilos.avisoCaja} role="status">
          No se pudieron leer {que}. Recarga la página en un momento.
        </p>
      ))}
      <ul className={estilos.lista}>
        {cobros?.map((c) => (
          <TarjetaCobro key={c.id} cobro={c} />
        ))}
        {pedidos?.cambios.map((c) => (
          <TarjetaCambio key={c.id} cambio={c} hoy={pedidos.hoy} caja={caja} />
        ))}
        {solicitudes?.map((s) => (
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
        Lo que piden tus trabajadores: créditos, renovaciones, correcciones y pagos. Nada cambia
        hasta que lo apruebes.
      </EncabezadoModulo>
      <Suspense fallback={<p className="panel">Cargando solicitudes…</p>}>
        <PorAprobar />
      </Suspense>
    </main>
  );
}
