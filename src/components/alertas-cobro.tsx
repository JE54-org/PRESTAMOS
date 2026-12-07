"use client";

import { diasEntre } from "@/lib/cartera";
import type { AlertaCobro } from "@/lib/cobros";
import { DIAS_PROXIMOS } from "@/lib/cobros";
import { formatearPesos } from "@/lib/prestamo";
import { formatearFecha } from "@/lib/resumen";
import { HAY_EJEMPLO, useCobros } from "./use-cobros";
import estilos from "./alertas-cobro.module.css";

const DIA_CORTO = new Intl.DateTimeFormat("es-CO", {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "Mañana", "Pasado mañana" o "martes, 8 dic.". */
function cuando(vence: string, hoy: string): string {
  const dias = diasEntre(hoy, vence);
  if (dias === 1) return "Mañana";
  if (dias === 2) return "Pasado mañana";
  const texto = formatearFecha(vence, DIA_CORTO);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function detalle(a: AlertaCobro, hoy: string): string {
  const cuota = `cuota ${a.cuota} de ${a.totalCuotas}`;
  if (a.grupo === "atrasado") {
    return `${a.diasAtraso} ${a.diasAtraso === 1 ? "día" : "días"} de atraso`;
  }
  if (a.grupo === "hoy") return `Vence hoy, ${cuota}`;
  return `${cuando(a.vence, hoy)}, ${cuota}`;
}

/** Teléfono colombiano de 10 dígitos como "300 000 0001". */
function telefonoLegible(t: string): string {
  return /^\d{10}$/.test(t) ? `${t.slice(0, 3)} ${t.slice(3, 6)} ${t.slice(6)}` : t;
}

const ICONO_LLAMAR = (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 4h3.5l1.8 4.4-2.3 1.4a11 11 0 0 0 6.2 6.2l1.4-2.3L20 15.5V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z" />
  </svg>
);

function Lista({
  titulo,
  tipo,
  alertas,
  vacio,
  hoy,
}: {
  titulo: string;
  tipo: AlertaCobro["grupo"];
  alertas: AlertaCobro[];
  vacio: string;
  hoy: string;
}) {
  const id = `cobros-${tipo}`;
  const total = alertas.reduce((suma, a) => suma + a.valor, 0);
  return (
    <section className={estilos.grupo} data-tipo={tipo} aria-labelledby={id}>
      <header className={estilos.cabezaGrupo}>
        <h3 id={id}>
          {titulo} <span className={estilos.cuenta}>{alertas.length}</span>
        </h3>
        {alertas.length > 0 && <span className="cifra">{formatearPesos(total)}</span>}
      </header>
      {alertas.length === 0 ? (
        <p className={estilos.vacio}>{vacio}</p>
      ) : (
        <ul className={estilos.lista}>
          {alertas.map((a) => (
            <li key={a.creditoId} className={estilos.alerta}>
              <div className={estilos.quien}>
                <b>{a.cliente.nombre}</b>
                <span>{a.cliente.barrio}</span>
                <span className={estilos.detalle}>{detalle(a, hoy)}</span>
              </div>
              <span className={`cifra ${estilos.valor}`}>{formatearPesos(a.valor)}</span>
              <a
                className={estilos.llamar}
                href={`tel:+57${a.cliente.telefono}`}
                aria-label={`Llamar a ${a.cliente.nombre}, ${telefonoLegible(a.cliente.telefono)}`}
              >
                {ICONO_LLAMAR}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Alertas de cobro del panel (T-11): atrasados, hoy y los próximos días. */
export function AlertasCobro() {
  const datos = useCobros();

  return (
    <section className={estilos.cobros} aria-labelledby="titulo-cobros" aria-busy={!datos}>
      <header className={estilos.cabeza}>
        <h2 id="titulo-cobros">Para cobrar</h2>
        {HAY_EJEMPLO && (
          <span className={estilos.ejemplo} title="Datos inventados para ver el diseño en local">
            Datos de ejemplo
          </span>
        )}
      </header>

      {!datos ? (
        <div className={estilos.cargando} />
      ) : (
        <div className={estilos.grupos}>
          <Lista
            titulo="Atrasados"
            tipo="atrasado"
            alertas={datos.alertas.atrasados}
            vacio="Nadie está atrasado."
            hoy={datos.hoy}
          />
          <Lista
            titulo="Hoy"
            tipo="hoy"
            alertas={datos.alertas.hoy}
            vacio="No hay cuotas que venzan hoy."
            hoy={datos.hoy}
          />
          <Lista
            titulo={`Próximos ${DIAS_PROXIMOS} días`}
            tipo="proximo"
            alertas={datos.alertas.proximos}
            vacio={`Nada vence en los próximos ${DIAS_PROXIMOS} días.`}
            hoy={datos.hoy}
          />
        </div>
      )}
      {!HAY_EJEMPLO && (
        <p className={estilos.nota}>Las alertas se llenan cuando registres créditos.</p>
      )}
    </section>
  );
}
