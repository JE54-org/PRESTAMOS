import { Suspense } from "react";
import { formatearPesos, type Frecuencia } from "@/lib/prestamo";
import { textoTasa } from "@/lib/resumen";
import {
  listarMisClientes,
  listarMisSolicitudes,
  type EstadoSolicitud,
} from "@/lib/servidor/area-trabajador";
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

async function MisSolicitudes() {
  const solicitudes = await listarMisSolicitudes();
  if (solicitudes.length === 0) {
    return <p className={`panel ${estilos.vacio}`}>Todavía no has pedido créditos.</p>;
  }
  return (
    <ul className={`${estilos.lista} ${estilos.unaColumna}`} aria-label="Tus solicitudes">
      {solicitudes.map((s) => (
        <li key={s.id} className={`panel ${estilos.solicitud}`}>
          <div className={estilos.cabezaSolicitud}>
            <strong>
              {s.cliente}
              {s.clienteNuevo && " (nuevo)"}
            </strong>
            <span className={estilos.estado} data-estado={s.estado}>
              {NOMBRE_ESTADO[s.estado]}
            </span>
          </div>
          <p className={estilos.detalle}>
            <span className="cifra">{formatearPesos(s.capital)}</span> a{" "}
            {s.meses === 1 ? "1 mes" : `${s.meses} meses`}, {FRECUENCIA[s.frecuencia]}, al{" "}
            {textoTasa(s.tasa)} · pedida el {FECHA.format(new Date(s.creadoEn))}
            {s.resueltoEn && ` · respondida el ${FECHA.format(new Date(s.resueltoEn))}`}
          </p>
          {s.motivoRechazo && <p className={estilos.motivo}>Motivo: {s.motivoRechazo}</p>}
        </li>
      ))}
    </ul>
  );
}

export default function PaginaSolicitudes() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Solicitudes de crédito</h1>
        <p>Pide un crédito para uno de tus clientes o para uno nuevo, y mira cómo va cada uno.</p>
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
