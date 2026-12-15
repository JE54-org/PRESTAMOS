// Mi ganancia (T-22; R-16, R-18, R-15): lo que el trabajador ya ganó, lo que espera ganar, lo que
// le pagaron y lo que se le debe, y sus cierres por semana, quincena o mes. El periodo va en la
// dirección (?periodo=semana|quincena|mes&fecha=AAAA-MM-DD) para ir al anterior y al siguiente.
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import inicio from "@/app/admin/inicio.module.css";
import caja from "@/app/admin/caja/caja.module.css";
import cierres from "@/app/admin/caja/cierres/cierres.module.css";
import { ErrorCaja } from "@/lib/caja";
import {
  leerTipoPeriodo,
  nombrePeriodo,
  periodoDe,
  periodoVecino,
  TIPOS_PERIODO,
  type TipoPeriodo,
} from "@/lib/cierres";
import { calculadoraDelTrabajador, cuentasTrabajador } from "@/lib/cuentas-trabajador";
import { leerFechaIso } from "@/lib/fechas";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import { leerCuentasDelTrabajador } from "@/lib/servidor/area-trabajador";

export const metadata = { title: "Mi ganancia" };

const NOMBRES: Record<TipoPeriodo, string> = { semana: "Semana", quincena: "Quincena", mes: "Mes" };
const pesos = formatearPesos;
const enlace = (tipo: TipoPeriodo, fecha: string) =>
  `/trabajador/ganancia?periodo=${tipo}&fecha=${fecha}`;

function Cifra({ nombre, valor, ayuda }: { nombre: string; valor: number; ayuda: string }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>
        <span className="cifra">{pesos(valor)}</span>
        <small>{ayuda}</small>
      </dd>
    </div>
  );
}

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

async function Ganancia({
  parametros,
}: {
  parametros: PageProps<"/trabajador/ganancia">["searchParams"];
}) {
  const sp = await parametros;
  const { hoy, datos } = await leerCuentasDelTrabajador();
  const tipo = leerTipoPeriodo(sp.periodo);
  const pedida = typeof sp.fecha === "string" && leerFechaIso(sp.fecha) ? sp.fecha : hoy;
  const fecha = pedida > hoy ? hoy : pedida;
  const periodo = periodoDe(tipo, fecha);
  let cuentas, c;
  try {
    cuentas = cuentasTrabajador(datos);
    c = calculadoraDelTrabajador(datos)(periodo);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ErrorCaja)) throw e;
    return (
      <p className="aviso-error" role="alert">
        No se pudieron calcular tus cuentas: {e.message}
      </p>
    );
  }
  const anterior = periodoVecino(periodo, -1);
  const siguiente = periodoVecino(periodo, 1);
  const enCurso = periodo.hasta >= hoy;

  return (
    <>
      <section className={inicio.franja} aria-labelledby="titulo-ganancia">
        <h2 id="titulo-ganancia" className="solo-lector">
          Tu ganancia
        </h2>
        <dl className={inicio.cifras}>
          <Cifra
            nombre="Ya ganaste"
            valor={cuentas.yaGano}
            ayuda="Tu parte de los préstamos ya cerrados"
          />
          <Cifra
            nombre="Esperas ganar"
            valor={cuentas.esperaGanar}
            ayuda={`En ${cuentas.prestamosActivos} ${
              cuentas.prestamosActivos === 1 ? "préstamo abierto" : "préstamos abiertos"
            }`}
          />
          <Cifra
            nombre={cuentas.deuda < 0 ? "Te adelantaron" : "Te deben"}
            valor={Math.abs(cuentas.deuda)}
            ayuda={`Te han pagado ${pesos(cuentas.pagado)} en total`}
          />
        </dl>
      </section>
      <p className={caja.nota} style={{ marginBlockEnd: "1.25rem" }}>
        Tu ganancia es tu parte del interés de tus préstamos. Se te paga cuando cada préstamo se
        cierra (pagado o renovado).
        {cuentas.guardado > 0 &&
          ` De lo que ya pagaron tus clientes, ${pesos(cuentas.guardado)} son tuyos y se te deben cuando sus préstamos se cierren.`}
      </p>

      <section className="panel" aria-labelledby="titulo-cierres">
        <h2 id="titulo-cierres">Tus cierres</h2>
        <nav className={cierres.tipos} aria-label="Tipo de cierre">
          {TIPOS_PERIODO.map((t) => (
            <Link key={t} href={enlace(t, fecha)} aria-current={t === tipo ? "page" : undefined}>
              {NOMBRES[t]}
            </Link>
          ))}
        </nav>
        <nav className={cierres.navegar} aria-label="Cambiar de periodo">
          <Link
            href={enlace(tipo, anterior.desde)}
            className="boton boton-secundario"
            aria-label="Periodo anterior"
          >
            ←
          </Link>
          <h3>{nombrePeriodo(periodo)}</h3>
          {siguiente.desde <= hoy ? (
            <Link
              href={enlace(tipo, siguiente.desde)}
              className="boton boton-secundario"
              aria-label="Periodo siguiente"
            >
              →
            </Link>
          ) : (
            <span className={`boton boton-secundario ${cierres.inactivo}`} aria-hidden="true">
              →
            </span>
          )}
        </nav>
        {datos.inicioCaja === null ? (
          <p className={caja.nota}>
            Todavía no se abrió la caja: los cierres empiezan cuando se registre el primer ingreso.
          </p>
        ) : periodo.hasta < datos.inicioCaja ? (
          <p className={caja.nota}>
            Las cuentas empiezan el {fechaLarga(datos.inicioCaja)}: lo de antes no pasa por los
            cierres.
          </p>
        ) : (
          <div className={caja.cifras}>
            <dl className={cierres.cuadre}>
              <Fila nombre="Cobrado a tus clientes" valor={c.cobrado} />
              <Fila nombre="De eso, tu parte" valor={c.parteTrabajador} />
              <Fila nombre="Te debían al empezar" valor={c.deudaAlInicio} />
              <Fila nombre="Tu parte de préstamos que se cerraron" valor={c.debido} signo="+" />
              <Fila nombre="Te pagaron" valor={c.pagado} signo="−" />
              <Fila
                nombre={enCurso ? "Te deben hoy" : "Te debían al cierre"}
                valor={c.deudaAlCierre}
                signo="="
              />
            </dl>
          </div>
        )}
      </section>
    </>
  );
}

export default function PaginaGanancia({ searchParams }: PageProps<"/trabajador/ganancia">) {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Mi ganancia</h1>
        <p>Lo que ya ganaste, lo que esperas ganar y tus cierres por semana, quincena o mes.</p>
      </header>
      <Suspense fallback={<p className="panel">Calculando tus cuentas…</p>}>
        <Ganancia parametros={searchParams} />
      </Suspense>
    </main>
  );
}
