import Link from "next/link";
import { Suspense } from "react";
import { CifrasCuadre } from "@/components/cuadre-cobros";
import { fueCancelada } from "@/lib/cambio-trabajador";
import type { EstadoCobro } from "@/lib/cobro-trabajador";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import {
  leerMiCuadre,
  leerPrestamosParaCobrar,
  listarMisCobros,
  type MiCobro,
} from "@/lib/servidor/cobros-trabajador";
import { BotonCancelar } from "../boton-cancelar";
import estilos from "../trabajador.module.css";
import { FormularioPago } from "./formulario-pago";

export const metadata = { title: "Pagos" };

const NOMBRE_ESTADO: Record<EstadoCobro | "cancelado" | "anulado", string> = {
  pendiente: "Pendiente",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
  cancelado: "Cancelado",
  anulado: "Anulado",
};

/** Como lo ve el trabajador: lo que canceló y lo que se anuló después de aprobado se dicen aparte. */
function estadoVisible(p: MiCobro): keyof typeof NOMBRE_ESTADO {
  if (p.anulado) return "anulado";
  return fueCancelada(p.motivoRechazo) ? "cancelado" : p.estado;
}

const FECHA = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  timeZone: "America/Bogota",
});

async function Formulario() {
  const { opciones } = await leerPrestamosParaCobrar();
  return <FormularioPago opciones={opciones} />;
}

async function MiCuadre() {
  const cuadre = await leerMiCuadre();
  return (
    <section className={`panel ${estilos.solicitud}`} aria-labelledby="titulo-cuadre">
      <h2 id="titulo-cuadre">Tu cuadre</h2>
      <CifrasCuadre cuadre={cuadre} vista="trabajador" />
    </section>
  );
}

async function MisPagos() {
  const pagos = await listarMisCobros();
  if (pagos.length === 0) {
    return <p className={`panel ${estilos.vacio}`}>Todavía no has registrado pagos.</p>;
  }
  return (
    <ul className={`${estilos.lista} ${estilos.unaColumna}`} aria-label="Tus pagos">
      {pagos.map((p) => (
        <li key={p.id} className={`panel ${estilos.solicitud}`}>
          <div className={estilos.cabezaSolicitud}>
            <strong>{p.cliente}</strong>
            <span className={estilos.estado} data-estado={estadoVisible(p)}>
              {NOMBRE_ESTADO[estadoVisible(p)]}
            </span>
          </div>
          <p className={estilos.detalle}>
            <span className="cifra">{formatearPesos(p.valor)}</span> · pagó el {fechaLarga(p.fecha)}
            {p.resueltoEn && ` · respondido el ${FECHA.format(new Date(p.resueltoEn))}`}
          </p>
          {p.nota && <p className={estilos.detalle}>“{p.nota}”</p>}
          {p.anulado && (
            <p className={estilos.detalle}>
              Se aprobó y después se anuló: ya no cuenta en el saldo del cliente.
            </p>
          )}
          {p.motivoRechazo && !fueCancelada(p.motivoRechazo) && (
            <p className={estilos.motivo}>
              Motivo: {p.motivoRechazo}. Si hace falta, regístralo de nuevo corregido.
            </p>
          )}
          {p.estado === "pendiente" && <BotonCancelar origen="pago" id={p.id} de={p.cliente} />}
        </li>
      ))}
    </ul>
  );
}

export default function PaginaPagos() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Pagos de tus clientes</h1>
        <p>
          Registra lo que te pagan. El dueño lo aprueba cuando le entregas el dinero, y entonces
          baja el saldo del cliente.
        </p>
      </header>
      <div className={estilos.rejilla}>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Cargando…</p>}>
            <Formulario />
          </Suspense>
        </div>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Cargando tu cuadre…</p>}>
            <MiCuadre />
          </Suspense>
          <section className={estilos.columna} aria-labelledby="titulo-mis-pagos">
            <h2 id="titulo-mis-pagos">Tus pagos</h2>
            <Suspense fallback={<p className="panel">Cargando tus pagos…</p>}>
              <MisPagos />
            </Suspense>
            <p className={estilos.detalle}>
              ¿Se aprobó un pago mal registrado?{" "}
              <Link href="/trabajador/anular-pago" className={estilos.enlaceTexto}>
                Pide anularlo
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
