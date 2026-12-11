// Cierres de caja por semana, quincena o mes (R-18). El periodo va en la dirección
// (?periodo=semana|quincena|mes&fecha=AAAA-MM-DD) para poder ir al anterior y al siguiente.
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Billete } from "@/components/billete";
import { ErrorCaja } from "@/lib/caja";
import {
  cierreDe,
  leerTipoPeriodo,
  nombrePeriodo,
  periodoDe,
  periodoVecino,
  TIPOS_PERIODO,
  type Cierre,
  type CuentaCierre,
  type TipoPeriodo,
} from "@/lib/cierres";
import { leerFechaIso } from "@/lib/fechas";
import { fechaEnColombia, formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import { leerDatosCierre } from "@/lib/servidor/caja";
import { listarTrabajadores } from "@/lib/servidor/trabajadores";
import caja from "../caja.module.css";
import estilos from "./cierres.module.css";

export const metadata = { title: "Cierres de caja" };

const NOMBRES: Record<TipoPeriodo, string> = { semana: "Semana", quincena: "Quincena", mes: "Mes" };

const pesos = formatearPesos;
const enlace = (tipo: TipoPeriodo, fecha: string) =>
  `/admin/caja/cierres?periodo=${tipo}&fecha=${fecha}`;

function Fila({ nombre, valor, signo = "" }: { nombre: string; valor: number; signo?: string }) {
  return (
    <div data-total={signo === "=" ? "" : undefined}>
      <dt>{nombre}</dt>
      <dd className="cifra">
        {signo && `${signo} `}
        {pesos(valor)}
      </dd>
    </div>
  );
}

/** Lo de un grupo de préstamos: prestado, cobrado y su reparto. */
function Cuenta({ c, conTrabajador }: { c: CuentaCierre; conTrabajador: boolean }) {
  return (
    <>
      <Fila
        nombre={`Prestado (${c.desembolsos} ${c.desembolsos === 1 ? "préstamo" : "préstamos"})`}
        valor={c.prestado}
      />
      <Fila nombre="Cobrado" valor={c.cobrado} />
      <Fila nombre="De eso, capital que volvió" valor={c.capital} />
      <Fila nombre="De eso, tu ganancia" valor={c.gananciaDueno} />
      {conTrabajador && <Fila nombre="De eso, la parte del trabajador" valor={c.parteTrabajador} />}
    </>
  );
}

async function leerCierre(tipo: TipoPeriodo, fecha: string) {
  try {
    const [datos, trabajadores] = await Promise.all([leerDatosCierre(), listarTrabajadores()]);
    return {
      cierre: cierreDe(datos, periodoDe(tipo, fecha)),
      inicio: datos.inicioCaja,
      trabajadores,
    };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ErrorCaja) return { error: e.message };
    throw e;
  }
}

async function VistaCierre({
  parametros,
}: {
  parametros: PageProps<"/admin/caja/cierres">["searchParams"];
}) {
  const sp = await parametros;
  // La fecha de hoy depende de la petición (node_modules/next/dist/docs/app/api-reference/functions/connection.md).
  await connection();
  const hoy = fechaEnColombia(new Date());
  const tipo = leerTipoPeriodo(sp.periodo);
  const pedida = typeof sp.fecha === "string" && leerFechaIso(sp.fecha) ? sp.fecha : hoy;
  const fecha = pedida > hoy ? hoy : pedida;
  const periodo = periodoDe(tipo, fecha);
  const anterior = periodoVecino(periodo, -1);
  const siguiente = periodoVecino(periodo, 1);
  const leido = await leerCierre(tipo, fecha);

  return (
    <>
      <nav className={estilos.tipos} aria-label="Tipo de cierre">
        {TIPOS_PERIODO.map((t) => (
          <Link key={t} href={enlace(t, fecha)} aria-current={t === tipo ? "page" : undefined}>
            {NOMBRES[t]}
          </Link>
        ))}
      </nav>

      <nav className={estilos.navegar} aria-label="Cambiar de periodo">
        <Link
          href={enlace(tipo, anterior.desde)}
          className="boton boton-secundario"
          aria-label="Periodo anterior"
        >
          ←
        </Link>
        <h2>{nombrePeriodo(periodo)}</h2>
        {siguiente.desde <= hoy ? (
          <Link
            href={enlace(tipo, siguiente.desde)}
            className="boton boton-secundario"
            aria-label="Periodo siguiente"
          >
            →
          </Link>
        ) : (
          <span className={`boton boton-secundario ${estilos.inactivo}`} aria-hidden="true">
            →
          </span>
        )}
      </nav>

      {"error" in leido ? (
        <p className="aviso-error" role="alert">
          No se pudo calcular el cierre: {leido.error}
        </p>
      ) : (
        <Detalle
          cierre={leido.cierre}
          inicio={leido.inicio}
          hoy={hoy}
          nombres={leido.trabajadores}
        />
      )}
    </>
  );
}

function Detalle({
  cierre: c,
  inicio,
  hoy,
  nombres,
}: {
  cierre: Cierre;
  inicio: string | null;
  hoy: string;
  nombres: { id: string; nombre: string }[];
}) {
  const nombre = (id: string) => nombres.find((t) => t.id === id)?.nombre ?? "Trabajador";
  const enCurso = c.periodo.hasta >= hoy;
  return (
    <div className={caja.rejilla}>
      <div className={caja.columna}>
        <Billete etiqueta="Caja al cierre" className={caja.disponible}>
          <p className={caja.etiqueta}>
            {enCurso ? "Caja hoy (periodo en curso)" : "Caja al cierre"}
          </p>
          <p className={`cifra ${caja.grande}`}>{pesos(c.cajaAlCierre)}</p>
          <p className={caja.nota}>
            {inicio === null
              ? "La caja todavía no ha abierto: registra tu primer ingreso."
              : c.periodo.hasta < inicio
                ? `La caja empezó el ${fechaLarga(inicio)}: lo de antes no pasa por los cierres.`
                : c.deudaAlCierre !== 0
                  ? `De eso, ${pesos(c.deudaAlCierre)} se lo debes a tus trabajadores (préstamos cerrados).`
                  : "Efectivo en la caja."}
          </p>
        </Billete>

        <section className={`panel ${caja.cifras}`} aria-labelledby="titulo-cuadre">
          <h2 id="titulo-cuadre">Cuadre de la caja</h2>
          <dl className={estilos.cuadre}>
            <Fila nombre="Caja al empezar" valor={c.cajaAlInicio} />
            <Fila nombre="Ingresos" valor={c.ingresos} signo="+" />
            <Fila nombre="Retiros" valor={c.retiros} signo="−" />
            <Fila nombre="Prestado" valor={c.prestado} signo="−" />
            <Fila nombre="Cobrado" valor={c.cobrado} signo="+" />
            <Fila nombre="Pagado a trabajadores" valor={c.pagadoTrabajadores} signo="−" />
            <Fila
              nombre={enCurso ? "Caja hoy" : "Caja al cierre"}
              valor={c.cajaAlCierre}
              signo="="
            />
          </dl>
        </section>

        <section className={`panel ${caja.cifras}`} aria-labelledby="titulo-cobrado">
          <h2 id="titulo-cobrado">Lo cobrado</h2>
          <dl className={estilos.cuadre}>
            <Fila nombre="Capital que volvió" valor={c.capital} />
            <Fila nombre="Tu ganancia" valor={c.gananciaDueno} />
            <Fila nombre="Parte de tus trabajadores" valor={c.parteTrabajador} />
            <Fila nombre="Total cobrado" valor={c.cobrado} signo="=" />
          </dl>
        </section>
      </div>

      <div className={caja.columna}>
        <section className={`panel ${caja.cifras}`} aria-labelledby="titulo-mios">
          <h2 id="titulo-mios">Tus préstamos</h2>
          <dl className={estilos.cuadre}>
            <Cuenta c={c.dueno} conTrabajador={false} />
          </dl>
        </section>

        {c.trabajadores.map((t) => (
          <section
            key={t.trabajadorId}
            className={`panel ${caja.cifras}`}
            aria-label={`Préstamos de ${nombre(t.trabajadorId)}`}
          >
            <h2>{nombre(t.trabajadorId)}</h2>
            <dl className={estilos.cuadre}>
              <Cuenta c={t} conTrabajador />
              <Fila nombre="Le debías al empezar" valor={t.deudaAlInicio} />
              <Fila nombre="Su parte de préstamos que se cerraron" valor={t.debido} signo="+" />
              <Fila nombre="Le pagaste" valor={t.pagado} signo="−" />
              <Fila
                nombre={enCurso ? "Le debes hoy" : "Le debías al cierre"}
                valor={t.deudaAlCierre}
                signo="="
              />
            </dl>
          </section>
        ))}
        {c.trabajadores.some((t) => t.deudaAlCierre > 0) && (
          <Link href="/admin/caja" className="boton">
            Pagarles en la caja
          </Link>
        )}
      </div>
    </div>
  );
}

export default function PaginaCierres({ searchParams }: PageProps<"/admin/caja/cierres">) {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Cierres de caja</h1>
        <p>
          Lo que entró y salió de tu caja en cada semana, quincena o mes: tus préstamos y los de
          cada trabajador, y lo que les debes.
        </p>
        <Link href="/admin/caja" className={`boton boton-secundario ${caja.enlaceCierres}`}>
          Volver a la caja
        </Link>
      </header>
      <Suspense fallback={<p className="panel">Calculando el cierre…</p>}>
        <VistaCierre parametros={searchParams} />
      </Suspense>
    </main>
  );
}
