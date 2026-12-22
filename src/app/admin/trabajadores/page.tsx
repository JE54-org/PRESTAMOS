import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { CifrasCuadre } from "@/components/cuadre-cobros";
import { enlaceTelefono, formatearTelefono } from "@/lib/cliente";
import { formatearPesos } from "@/lib/prestamo";
import { listarAccesos } from "@/lib/servidor/accesos";
import { leerResumenCaja } from "@/lib/servidor/caja";
import { leerCuadres, listarCobrosPendientes } from "@/lib/servidor/cobros-trabajador";
import { listarSolicitudesPendientes } from "@/lib/servidor/solicitudes";
import { listarTrabajadoresConResumen } from "@/lib/servidor/trabajadores";
import { FormularioAcceso } from "./formulario-acceso";
import { FormularioTrabajador } from "./formulario-trabajador";
import { TarjetaCobro } from "./tarjeta-cobro";
import { TarjetaSolicitud } from "./tarjeta-solicitud";
import estilos from "./trabajadores.module.css";

export const metadata = { title: "Trabajadores" };

function Cifra({ nombre, valor, ayuda }: { nombre: string; valor: number; ayuda?: string }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>
        <span className="cifra">{formatearPesos(valor)}</span>
        {ayuda && <small>{ayuda}</small>}
      </dd>
    </div>
  );
}

/** Lee algo que no es indispensable; si falla, devuelve null y la pantalla sigue (queda en el registro). */
async function opcional<T>(leer: () => Promise<T>, que: string): Promise<T | null> {
  try {
    return await leer();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Trabajadores: no se pudo leer ${que}`, e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Solicitudes de crédito y pagos de los trabajadores que esperan tu respuesta (R-16, T-14b). Sin
 * pendientes no se muestra. Primero los pagos (son dinero que ya te entregaron o te van a entregar).
 */
async function PorAprobar() {
  // Si los pagos no se pueden leer, las solicitudes de crédito se siguen viendo (con un aviso).
  const [solicitudes, cobros, caja] = await Promise.all([
    listarSolicitudesPendientes(),
    opcional(listarCobrosPendientes, "los pagos pendientes"),
    opcional(leerResumenCaja, "la caja"),
  ]);
  const total = solicitudes.length + (cobros?.length ?? 0);
  if (total === 0 && cobros !== null) return null;
  return (
    <section id="por-aprobar" className={estilos.porAprobar} aria-labelledby="titulo-por-aprobar">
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

async function Trabajadores() {
  const [trabajadores, accesos, cuadres] = await Promise.all([
    listarTrabajadoresConResumen(),
    opcional(listarAccesos, "los accesos"),
    opcional(leerCuadres, "el cuadre de los pagos"),
  ]);
  if (trabajadores.length === 0) {
    return (
      <p className={`panel ${estilos.vacio}`}>
        Todavía no tienes trabajadores. Crea el primero con su nombre y teléfono.
      </p>
    );
  }
  return (
    <ul className={estilos.lista}>
      {trabajadores.map((t) => {
        const r = t.resumen;
        const cuadre = cuadres?.get(t.id);
        return (
          <li key={t.id} className={`panel ${estilos.tarjeta}`}>
            <div className={estilos.cabezaTarjeta}>
              <div className={estilos.persona}>
                <h2>{t.nombre}</h2>
                <span>
                  {r.prestamosActivos === 1
                    ? "1 préstamo activo"
                    : `${r.prestamosActivos} préstamos activos`}
                  {!t.activo && " · inactivo"}
                </span>
              </div>
              <a
                href={enlaceTelefono(t.telefono)}
                className={`boton boton-secundario ${estilos.llamar}`}
                aria-label={`Llamar a ${t.nombre}, ${formatearTelefono(t.telefono)}`}
              >
                <span className="cifra">{formatearTelefono(t.telefono)}</span>
              </a>
            </div>
            <dl className={estilos.cifras}>
              <Cifra
                nombre="Le deben sus clientes"
                valor={r.porCobrarClientes}
                ayuda="Cuotas completas, con el interés de los dos"
              />
              <Cifra
                nombre="Tu capital en la calle"
                valor={r.capitalEnCalle}
                ayuda="Lo que le prestaste y no ha vuelto"
              />
              <Cifra
                nombre="Tu ganancia"
                valor={r.gananciaDueno}
                ayuda={`${formatearPesos(r.gananciaDuenoCobrada)} ya cobrados`}
              />
              <Cifra
                nombre="Ganancia del trabajador"
                valor={r.gananciaTrabajador}
                ayuda={`${formatearPesos(r.gananciaTrabajadorCobrada)} ya cobrados`}
              />
            </dl>
            {cuadres === null ? (
              <p className={estilos.vacio}>No se pudo leer el cuadre de sus pagos.</p>
            ) : (
              cuadre && (
                <section className={estilos.cuadre} aria-label={`Pagos que registró ${t.nombre}`}>
                  <h3>Pagos que registró</h3>
                  <CifrasCuadre cuadre={cuadre} vista="dueno" />
                </section>
              )
            )}
            {accesos === null ? (
              <p className={estilos.vacio}>No se pudo leer su acceso. Recarga la página.</p>
            ) : (
              (t.activo || accesos.has(t.id)) && (
                <FormularioAcceso
                  trabajadorId={t.id}
                  nombre={t.nombre}
                  correo={accesos.get(t.id) ?? null}
                />
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function PaginaTrabajadores() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Trabajadores</h1>
        <p>
          Tú les prestas a tu interés y ellos les cobran a sus clientes al suyo. Aquí apruebas lo
          que te piden y ves lo que lleva cada uno y lo que te deja.
        </p>
      </header>
      <Suspense fallback={null}>
        <PorAprobar />
      </Suspense>
      <div className={estilos.rejilla}>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Cargando trabajadores…</p>}>
            <Trabajadores />
          </Suspense>
        </div>
        <div className={estilos.columna}>
          <FormularioTrabajador />
        </div>
      </div>
    </main>
  );
}
