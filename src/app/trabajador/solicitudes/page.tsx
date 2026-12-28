import { unstable_rethrow } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { fueCancelada, NOMBRE_DATO } from "@/lib/cambio-trabajador";
import { formatearPesos, textoPlazo, type Frecuencia } from "@/lib/prestamo";
import { fechaLarga, textoTasa } from "@/lib/resumen";
import {
  listarMisClientes,
  listarMisSolicitudes,
  type EstadoSolicitud,
  type MiSolicitud,
} from "@/lib/servidor/area-trabajador";
import { listarMisCambios, type MiCambio } from "@/lib/servidor/solicitudes-cambio";
import { BotonCancelar } from "../boton-cancelar";
import estilos from "../trabajador.module.css";
import { FormularioSolicitud } from "./formulario-solicitud";

export const metadata = { title: "Solicitudes" };

const NOMBRE_ESTADO: Record<EstadoSolicitud, string> = {
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
};

const FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "semanal",
  quincenal: "quincenal",
  mensual: "mensual",
};

const FECHA = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  timeZone: "America/Bogota",
});

async function Formulario() {
  const clientes = await listarMisClientes();
  return <FormularioSolicitud clientes={clientes.map(({ id, nombre }) => ({ id, nombre }))} />;
}

/** Una solicitud de cualquier tipo, lista para mostrar. */
interface Fila {
  id: string;
  origen: "credito" | "cambio";
  cliente: string;
  que: string;
  estado: EstadoSolicitud;
  motivoRechazo: string | null;
  creadoEn: string;
  resueltoEn: string | null;
  detalle: ReactNode;
}

function deCredito(s: MiSolicitud): Fila {
  return {
    ...s,
    origen: "credito",
    que: s.clienteNuevo ? "Crédito · cliente nuevo" : "Crédito",
    detalle: (
      <>
        <span className="cifra">{formatearPesos(s.capital)}</span> a {textoPlazo(s.meses)},{" "}
        {FRECUENCIA[s.frecuencia]}, al {textoTasa(s.tasa)}
      </>
    ),
  };
}

function deCambio(c: MiCambio): Fila {
  const { renovacion: r, pago } = c;
  if (r) {
    return {
      ...c,
      origen: "cambio",
      que: "Renovación",
      detalle: (
        <>
          <span className="cifra">{formatearPesos(r.entregado)}</span> nuevos el{" "}
          {fechaLarga(r.fecha)}, a {textoPlazo(r.meses)}, {FRECUENCIA[r.frecuencia]}, al{" "}
          {textoTasa(r.tasa)}
        </>
      ),
    };
  }
  if (pago) {
    return {
      ...c,
      origen: "cambio",
      que: "Anular un pago",
      detalle: (
        <>
          <span className="cifra">{formatearPesos(pago.valor)}</span> del {fechaLarga(pago.fecha)}:
          “{pago.motivo}”
        </>
      ),
    };
  }
  return {
    ...c,
    origen: "cambio",
    que: "Corregir datos",
    detalle: c.cambios.map((d) => `${NOMBRE_DATO[d.campo]}: ${d.despues}`).join(" · "),
  };
}

/** Lee una parte de la lista; si falla, devuelve null y la otra se ve igual (queda en el registro). */
async function opcional<T>(leer: () => Promise<T>, que: string): Promise<T | null> {
  try {
    return await leer();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Tus solicitudes: no se pudo leer ${que}`, e instanceof Error ? e.message : e);
    return null;
  }
}

async function MisSolicitudes() {
  const [creditos, cambios] = await Promise.all([
    opcional(listarMisSolicitudes, "los créditos"),
    opcional(listarMisCambios, "los cambios"),
  ]);
  const incompleta = creditos === null || cambios === null;
  // Las pendientes primero; después, las últimas respondidas.
  const filas = [...(creditos ?? []).map(deCredito), ...(cambios ?? []).map(deCambio)].sort(
    (a, b) =>
      Number(b.estado === "pendiente") - Number(a.estado === "pendiente") ||
      (b.resueltoEn ?? b.creadoEn).localeCompare(a.resueltoEn ?? a.creadoEn),
  );
  if (filas.length === 0 && !incompleta) {
    return <p className={`panel ${estilos.vacio}`}>Todavía no has pedido nada.</p>;
  }
  return (
    <>
      {incompleta && (
        <p className="aviso-error" role="status">
          No se pudieron leer todas tus solicitudes. Recarga la página en un momento.
        </p>
      )}
      <ul className={`${estilos.lista} ${estilos.unaColumna}`} aria-label="Tus solicitudes">
        {filas.map((f) => {
          const cancelada = fueCancelada(f.motivoRechazo);
          return (
            <li key={f.id} className={`panel ${estilos.solicitud}`}>
              <div className={estilos.cabezaSolicitud}>
                <strong>{f.cliente}</strong>
                <span className={estilos.estado} data-estado={cancelada ? "cancelada" : f.estado}>
                  {cancelada ? "Cancelada" : NOMBRE_ESTADO[f.estado]}
                </span>
              </div>
              <p className={estilos.detalle}>
                <b>{f.que}.</b> {f.detalle}
              </p>
              <p className={estilos.detalle}>
                Pedida el {FECHA.format(new Date(f.creadoEn))}
                {f.resueltoEn &&
                  ` · ${cancelada ? "cancelada" : "respondida"} el ${FECHA.format(new Date(f.resueltoEn))}`}
              </p>
              {f.motivoRechazo && !cancelada && (
                <p className={estilos.motivo}>Motivo: {f.motivoRechazo}</p>
              )}
              {f.estado === "pendiente" && (
                <BotonCancelar origen={f.origen} id={f.id} de={f.cliente} />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default function PaginaSolicitudes() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Solicitudes</h1>
        <p>
          Pide un crédito y mira cómo va todo lo que has pedido. Para renovar, corregir datos o
          anular un pago, usa los botones de cada cliente en Mis clientes.
        </p>
      </header>
      <div className={estilos.rejilla}>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Cargando…</p>}>
            <Formulario />
          </Suspense>
        </div>
        <section className={estilos.columna} aria-labelledby="titulo-mis-solicitudes">
          <h2 id="titulo-mis-solicitudes">Tus solicitudes</h2>
          <Suspense fallback={<p className="panel">Cargando tus solicitudes…</p>}>
            <MisSolicitudes />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
