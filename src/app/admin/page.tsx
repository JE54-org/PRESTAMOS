import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AlertasCobro, PrestamosPorTerminar } from "@/components/alertas-cobro";
import { AvanceDeMeta } from "@/components/avance-meta";
import { FechaHoy } from "@/components/fecha-hoy";
import type { ResumenCaja } from "@/lib/caja";
import { avanceMeta, metaVigente, type Meta } from "@/lib/meta";
import { fechaEnColombia, formatearPesos } from "@/lib/prestamo";
import { leerResumenCaja } from "@/lib/servidor/caja";
import { listarMetas } from "@/lib/servidor/metas";
import { leerResumenPanel } from "@/lib/servidor/panel";
import { listarTrabajadoresConResumen } from "@/lib/servidor/trabajadores";
import estilos from "./inicio.module.css";

export const metadata = { title: "Panel" };

/**
 * Lee un bloque del panel. Si falla, ese bloque muestra un aviso y el resto del panel sigue; el
 * error queda en el registro del servidor. Los errores internos de Next (redirect) suben.
 */
async function intentar<T>(leer: () => Promise<T>, que: string): Promise<T | null> {
  try {
    return await leer();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Panel: no se pudo leer ${que}`, e instanceof Error ? e.message : e);
    return null;
  }
}

function Aviso({ que }: { que: string }) {
  return (
    <p className="aviso-error" role="alert">
      No se pudo leer {que} en este momento. Recarga la página en un rato.
    </p>
  );
}

/**
 * Una cifra del panel. Con `href`, toda la celda lleva a la lista que la explica (T-20): el enlace
 * es la cifra y su área se estira a la celda; el lector de pantalla oye qué abre.
 */
function Cifra({
  nombre,
  valor,
  ayuda,
  tono,
  href,
  abre,
}: {
  nombre: string;
  valor: string;
  ayuda: string;
  tono?: "mora";
  href?: string;
  /** Qué se abre al tocarla, para el lector de pantalla. */
  abre?: string;
}) {
  return (
    <div data-tono={tono}>
      <dt>{nombre}</dt>
      <dd>
        {href ? (
          <Link
            href={href}
            className={`cifra ${estilos.enlace}`}
            aria-label={`${nombre}: ${valor}, ${ayuda}. ${abre ?? "Ver detalle"}`}
          >
            {valor}
          </Link>
        ) : (
          <span className="cifra">{valor}</span>
        )}
        <small>{ayuda}</small>
      </dd>
    </div>
  );
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Caja y lo prestado, invertido y con ganancia (R-09 con las cifras de R-14), y la meta vigente
 * (R-17), que usa las mismas cifras: la caja se lee una sola vez.
 */
async function TuDinero() {
  const [caja, metas] = await Promise.all([
    intentar(leerResumenCaja, "la caja"),
    intentar(listarMetas, "las metas"),
  ]);
  if (!caja) return <Aviso que="la caja" />;
  return (
    <>
      <Cifras caja={caja} />
      {metas ? <TuMeta caja={caja} metas={metas} /> : <Aviso que="las metas" />}
    </>
  );
}

async function TuMeta({ caja, metas }: { caja: ResumenCaja; metas: Meta[] }) {
  // La fecha de hoy depende de la petición, no del prerender
  // (node_modules/next/dist/docs/app/api-reference/functions/connection.md).
  await connection();
  const hoy = fechaEnColombia(new Date());
  const meta = metaVigente(metas, hoy);
  return (
    <section className={`panel ${estilos.meta}`} aria-labelledby="titulo-meta">
      <h2 id="titulo-meta" className="solo-lector">
        Tu meta
      </h2>
      {meta ? (
        <AvanceDeMeta avance={avanceMeta(meta, caja, hoy)} titulo="Tu meta" />
      ) : (
        <p className={estilos.vacio}>
          Ponte una meta: cuánto capital quieres reunir y prestar, y para cuándo.
        </p>
      )}
      <Link href="/admin/metas" className="boton boton-secundario">
        {meta ? "Ver metas" : "Crear una meta"}
      </Link>
    </section>
  );
}

function Cifras({ caja }: { caja: ResumenCaja }) {
  return (
    <section className={estilos.franja} aria-labelledby="titulo-dinero">
      <h2 id="titulo-dinero" className="solo-lector">
        Tu dinero
      </h2>
      <dl className={estilos.cifras}>
        <Cifra
          nombre="En caja"
          valor={formatearPesos(caja.disponible)}
          ayuda="Disponible para prestar"
          href="/admin/caja"
          abre="Ver la caja"
        />
        <Cifra
          nombre="Prestado"
          valor={formatearPesos(caja.capitalEnCalle)}
          ayuda="Lo invertido, sin interés"
          href="/admin/caja"
          abre="Ver la caja"
        />
        <Cifra
          nombre="Prestado con ganancia"
          valor={formatearPesos(caja.porCobrar)}
          ayuda="Lo que te deben, con interés"
          href="/admin/caja"
          abre="Ver la caja"
        />
      </dl>
      <p className={estilos.pie}>
        <span>
          Total con ganancia (caja + lo que te deben):{" "}
          <b className="cifra">{formatearPesos(caja.totalConGanancia)}</b>
        </span>
        <Link href="/admin/caja">Ver caja</Link>
      </p>
    </section>
  );
}

/**
 * Quién te debe, lo próximo a vencer y lo que hay que cobrar (R-09, R-05). El bloque de los
 * trabajadores llega armado desde el panel y se muestra aunque falle la lectura de los préstamos.
 */
async function Cartera({ trabajadores }: { trabajadores: ReactNode }) {
  const leido = await intentar(leerResumenPanel, "los préstamos");
  if (!leido) {
    return (
      <>
        <Aviso que="los préstamos" />
        {trabajadores}
      </>
    );
  }
  const { hoy, resumen } = leido;
  const d = resumen.deudores;
  return (
    <>
      <section className={estilos.franja} aria-labelledby="titulo-deudores">
        <h2 id="titulo-deudores" className={estilos.tituloFranja}>
          Quién te debe
        </h2>
        <dl className={`${estilos.cifras} ${estilos.conteos}`}>
          <Cifra
            nombre="Deben"
            valor={String(d.clientesConSaldo)}
            ayuda={d.clientesConSaldo === 1 ? "cliente con saldo" : "clientes con saldo"}
            href="/admin/clientes?estado=deben"
            abre="Ver quiénes te deben"
          />
          <Cifra
            nombre="En mora"
            valor={String(d.clientesEnMora)}
            ayuda={
              d.clientesEnMora > 0
                ? `${d.clientesEnMora === 1 ? "cliente" : "clientes"}, ${formatearPesos(d.valorVencido)} vencidos`
                : "todos al día"
            }
            tono={d.clientesEnMora > 0 ? "mora" : undefined}
            href="/admin/clientes?estado=mora"
            abre="Ver los clientes en mora"
          />
          <Cifra
            nombre="Préstamos"
            valor={String(d.prestamosActivos)}
            ayuda={d.prestamosActivos === 1 ? "activo" : "activos"}
            href="/admin/clientes?estado=activos"
            abre="Ver los clientes con préstamo"
          />
        </dl>
      </section>

      <AlertasCobro alertas={resumen.alertas} hoy={hoy} />

      <div className={estilos.rejilla}>
        <PrestamosPorTerminar prestamos={resumen.porTerminar} />
        {trabajadores}
      </div>
    </>
  );
}

/** Lo que lleva cada trabajador: tu capital invertido y lo que le deben sus clientes (R-15). */
async function Trabajadores() {
  const todos = await intentar(listarTrabajadoresConResumen, "los trabajadores");
  if (!todos) return <Aviso que="los trabajadores" />;
  const lista = todos.filter((t) => t.activo || t.resumen.prestamosActivos > 0);
  return (
    <section className={`panel ${estilos.trabajadores}`} aria-labelledby="titulo-trabajadores">
      <h2 id="titulo-trabajadores">Trabajadores</h2>
      {lista.length === 0 ? (
        <p className={estilos.vacio}>Todavía no tienes trabajadores.</p>
      ) : (
        <ul>
          {lista.map((t) => (
            <li key={t.id}>
              <div>
                <b>{t.nombre}</b>
                <span>
                  {plural(t.resumen.prestamosActivos, "préstamo activo", "préstamos activos")}
                </span>
              </div>
              <dl>
                <div>
                  <dt>Invertido</dt>
                  <dd className="cifra">{formatearPesos(t.resumen.capitalEnCalle)}</dd>
                </div>
                <div>
                  <dt>Con ganancia</dt>
                  <dd className="cifra">{formatearPesos(t.resumen.porCobrarClientes)}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
      <Link href="/admin/trabajadores" className="boton boton-secundario">
        Ver trabajadores
      </Link>
    </section>
  );
}

const Cargando = ({ alto }: { alto: number }) => (
  <div className={estilos.cargando} style={{ minHeight: alto }} aria-hidden="true" />
);

export default function Panel() {
  return (
    <main className="contenido">
      <header className={estilos.cabeza}>
        <div className="encabezado-pagina">
          <h1>Tu cartera</h1>
          <p className={estilos.fecha}>
            <FechaHoy />
          </p>
        </div>
        <div className={estilos.atajos}>
          <Link href="/admin/abonar" className="boton">
            Registrar abono
          </Link>
          <Link href="/admin/clientes/nuevo" className="boton boton-secundario">
            Nuevo cliente
          </Link>
          <Link href="/admin/simulador" className="boton boton-secundario">
            Simular un préstamo
          </Link>
        </div>
      </header>

      <Suspense fallback={<Cargando alto={400} />}>
        <TuDinero />
      </Suspense>
      <Suspense fallback={<Cargando alto={420} />}>
        <Cartera
          trabajadores={
            <Suspense fallback={<p className="panel">Leyendo los trabajadores…</p>}>
              <Trabajadores />
            </Suspense>
          }
        />
      </Suspense>
    </main>
  );
}
