import Link from "next/link";
import { diasEntre } from "@/lib/cartera";
import { enlaceTelefono, formatearTelefono } from "@/lib/cliente";
import {
  DIAS_PROXIMOS,
  type AlertaCobro,
  type AlertasCobro as Alertas,
  type ClienteCobro,
} from "@/lib/cobros";
import { DIAS_POR_TERMINAR, type PrestamoPorTerminar } from "@/lib/panel";
import { formatearPesos } from "@/lib/prestamo";
import { formatearFecha } from "@/lib/resumen";
import estilos from "./alertas-cobro.module.css";
import { BotonWhatsApp } from "./boton-whatsapp";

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

interface Renglon {
  clave: string;
  cliente: ClienteCobro;
  detalle: string;
  valor: number;
}

/** Un grupo de la libreta: título con cuántos y cuánto, y un renglón por persona con botón Llamar. */
function Grupo({
  titulo,
  tipo,
  renglones,
  vacio,
}: {
  titulo: string;
  tipo: AlertaCobro["grupo"] | "termina";
  renglones: Renglon[];
  vacio: string;
}) {
  const id = `cobros-${tipo}`;
  const total = renglones.reduce((suma, r) => suma + r.valor, 0);
  return (
    <section className={estilos.grupo} data-tipo={tipo} aria-labelledby={id}>
      <header className={estilos.cabezaGrupo}>
        <h3 id={id}>
          {titulo} <span className={estilos.cuenta}>{renglones.length}</span>
        </h3>
        {renglones.length > 0 && <span className="cifra">{formatearPesos(total)}</span>}
      </header>
      {renglones.length === 0 ? (
        <p className={estilos.vacio}>{vacio}</p>
      ) : (
        <ul className={estilos.lista}>
          {renglones.map((r) => (
            <li key={r.clave} className={estilos.alerta}>
              <div className={estilos.quien}>
                <b>{r.cliente.nombre}</b>
                <span>{r.cliente.barrio}</span>
                <span className={estilos.detalle}>{r.detalle}</span>
                <div className={estilos.atajos}>
                  <Link
                    href={`/admin/abonar?prestamo=${r.clave}`}
                    className={estilos.atajo}
                    aria-label={`Abonar a ${r.cliente.nombre}`}
                  >
                    Abonar
                  </Link>
                  {tipo === "termina" && (
                    <Link
                      href={`/admin/renovar?prestamo=${r.clave}`}
                      className={estilos.atajo}
                      aria-label={`Renovar el préstamo de ${r.cliente.nombre}`}
                    >
                      Renovar
                    </Link>
                  )}
                </div>
              </div>
              <span className={`cifra ${estilos.valor}`}>{formatearPesos(r.valor)}</span>
              <div className={estilos.contacto}>
                <BotonWhatsApp
                  telefono={r.cliente.telefono}
                  nombre={r.cliente.nombre}
                  className={estilos.llamar}
                />
                <a
                  className={estilos.llamar}
                  href={enlaceTelefono(r.cliente.telefono)}
                  aria-label={`Llamar a ${r.cliente.nombre}, ${formatearTelefono(r.cliente.telefono)}`}
                >
                  {ICONO_LLAMAR}
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function renglones(alertas: AlertaCobro[], hoy: string): Renglon[] {
  return alertas.map((a) => ({
    clave: a.creditoId,
    cliente: a.cliente,
    detalle: detalle(a, hoy),
    valor: a.valor,
  }));
}

/** Alertas de cobro del panel (T-11, R-09): atrasados, hoy y los próximos días, con datos reales. */
export function AlertasCobro({ alertas, hoy }: { alertas: Alertas; hoy: string }) {
  return (
    <section className={estilos.cobros} aria-labelledby="titulo-cobros">
      <h2 id="titulo-cobros">Para cobrar</h2>
      <div className={estilos.grupos}>
        <Grupo
          titulo="Atrasados"
          tipo="atrasado"
          renglones={renglones(alertas.atrasados, hoy)}
          vacio="Nadie está atrasado."
        />
        <Grupo
          titulo="Hoy"
          tipo="hoy"
          renglones={renglones(alertas.hoy, hoy)}
          vacio="No hay cuotas que venzan hoy."
        />
        <Grupo
          titulo={`Próximos ${DIAS_PROXIMOS} días`}
          tipo="proximo"
          renglones={renglones(alertas.proximos, hoy)}
          vacio={`Nada vence en los próximos ${DIAS_PROXIMOS} días.`}
        />
      </div>
    </section>
  );
}

/** "Termina hoy", "Termina mañana" o "Termina en 5 días"; el valor es el saldo que falta. */
function textoTermina(p: PrestamoPorTerminar): string {
  if (p.dias === 0) return "Termina hoy";
  if (p.dias === 1) return "Termina mañana";
  return `Termina en ${p.dias} días`;
}

/** Préstamos cuya última cuota vence pronto (R-09): para ofrecer la renovación. */
export function PrestamosPorTerminar({ prestamos }: { prestamos: PrestamoPorTerminar[] }) {
  return (
    <Grupo
      titulo="Préstamos que terminan"
      tipo="termina"
      renglones={prestamos.map((p) => ({
        clave: p.prestamoId,
        cliente: p.cliente,
        detalle: `${textoTermina(p)} · le falta`,
        valor: p.saldo,
      }))}
      vacio={`Ningún préstamo termina en los próximos ${DIAS_POR_TERMINAR} días.`}
    />
  );
}
