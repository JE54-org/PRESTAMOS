import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AlertasCobro, PrestamosPorTerminar } from "@/components/alertas-cobro";
import { AvanceDeMeta } from "@/components/avance-meta";
import { Billete } from "@/components/billete";
import { FechaHoy } from "@/components/fecha-hoy";
import { IconoSeccion } from "@/components/icono-seccion";
import type { ResumenCaja } from "@/lib/caja";
import { avanceMeta, metaVigente, type Meta as MetaGuardada } from "@/lib/meta";
import { fechaEnColombia, formatearPesos } from "@/lib/prestamo";
import { MODULOS_PANEL } from "@/lib/secciones-admin";
import { leerResumenCaja } from "@/lib/servidor/caja";
import { listarMetas } from "@/lib/servidor/metas";
import { leerResumenPanel } from "@/lib/servidor/panel";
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
 * Una cifra del panel. Toda la celda lleva a la lista que la explica (T-20): el enlace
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
  href: string;
  /** Qué se abre al tocarla, para el lector de pantalla. */
  abre: string;
}) {
  return (
    <div data-tono={tono}>
      <dt>{nombre}</dt>
      <dd>
        <Link
          href={href}
          className={`cifra ${estilos.enlace}`}
          aria-label={`${nombre}: ${valor}, ${ayuda}. ${abre}`}
        >
          {valor}
        </Link>
        <small>{ayuda}</small>
      </dd>
    </div>
  );
}

/** Dinero en la caja, lo prestado, lo que te deben y el total (R-09 con las cifras de R-14). */
async function TuDinero({ caja: lectura }: { caja: Promise<ResumenCaja | null> }) {
  const caja = await lectura;
  return caja ? <Cifras caja={caja} /> : <Aviso que="la caja" />;
}

/** La meta vigente (R-17), con las mismas cifras de la caja. Sin caja no hay avance que mostrar. */
async function Meta({ caja: lectura }: { caja: Promise<ResumenCaja | null> }) {
  const [caja, metas] = await Promise.all([lectura, intentar(listarMetas, "las metas")]);
  if (!caja) return null;
  return metas ? <TuMeta caja={caja} metas={metas} /> : <Aviso que="las metas" />;
}

async function TuMeta({ caja, metas }: { caja: ResumenCaja; metas: MetaGuardada[] }) {
  // La fecha de hoy depende de la petición, no del prerender
  // (node_modules/next/dist/docs/app/api-reference/functions/connection.md).
  await connection();
  const hoy = fechaEnColombia(new Date());
  const meta = metaVigente(metas, hoy);
  // Sin meta vigente el panel no muestra nada: se crean en el módulo Metas.
  if (!meta) return null;
  return (
    <section className={`panel ${estilos.meta}`} aria-labelledby="titulo-meta">
      <h2 id="titulo-meta" className="solo-lector">
        Tu meta
      </h2>
      <AvanceDeMeta avance={avanceMeta(meta, caja, hoy)} titulo="Tu meta" />
      <Link href="/admin/metas" className="boton boton-secundario">
        Ver metas
      </Link>
    </section>
  );
}

function Cifras({ caja }: { caja: ResumenCaja }) {
  const sinAbrir = caja.ingresos === 0;
  return (
    <Billete etiqueta="Tu dinero" className={estilos.dinero}>
      <dl>
        <div>
          <dt>Dinero en la caja</dt>
          <dd className="cifra">{formatearPesos(caja.efectivo)}</dd>
          <dd>
            {sinAbrir ? (
              "Registra el efectivo que tienes hoy para verlo aquí"
            ) : (
              <>
                Para prestar: <b className="cifra">{formatearPesos(caja.disponible)}</b>
                {caja.deudaTrabajadores > 0 && " (el resto es de tus trabajadores)"}
                {caja.deudaTrabajadores < 0 && " (con lo que les adelantaste a tus trabajadores)"}
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Prestado</dt>
          <dd className="cifra">{formatearPesos(caja.capitalEnCalle)}</dd>
          <dd>Sin interés</dd>
        </div>
        <div>
          <dt>Te deben</dt>
          <dd className="cifra">{formatearPesos(caja.porCobrar)}</dd>
          <dd>Con interés</dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd className="cifra">{formatearPesos(caja.totalConGanancia)}</dd>
          <dd>Para prestar + te deben</dd>
        </div>
      </dl>
      {sinAbrir ? (
        <Link href="/admin/caja#movimiento-monto" className="boton">
          Registrar efectivo
        </Link>
      ) : (
        <Link href="/admin/caja" className="boton boton-secundario">
          Ver caja
        </Link>
      )}
    </Billete>
  );
}

/** Los módulos como botones con ícono: en PC ya están en el menú lateral, así que solo en celular. */
function Modulos() {
  return (
    <nav className={estilos.modulos} aria-labelledby="titulo-modulos">
      <h2 id="titulo-modulos">Más módulos</h2>
      <ul>
        {MODULOS_PANEL.map((m) => (
          <li key={m.ruta}>
            <Link href={m.ruta}>
              <IconoSeccion nombre={m.icono} tamano={24} />
              {m.nombre}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Quién te debe, lo próximo a vencer y lo que hay que cobrar (R-09, R-05). La meta llega
 * armada desde el panel y se muestra aunque falle la lectura de los préstamos.
 */
async function Cartera({ meta }: { meta: ReactNode }) {
  const leido = await intentar(leerResumenPanel, "los préstamos");
  if (!leido) {
    return (
      <>
        <Aviso que="los préstamos" />
        {meta}
      </>
    );
  }
  const { hoy, resumen } = leido;
  const d = resumen.deudores;
  return (
    <>
      <section className={estilos.deudores} aria-labelledby="titulo-deudores">
        <h2 id="titulo-deudores">Quién te debe</h2>
        <dl className={estilos.conteos}>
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
        {meta}
      </div>
    </>
  );
}

const Cargando = ({ alto }: { alto: number }) => (
  <div className={estilos.cargando} style={{ minHeight: alto }} aria-hidden="true" />
);

export default function Panel() {
  // Sin await: la caja se lee una sola vez y la esperan los dos bloques que la usan.
  const caja = intentar(leerResumenCaja, "la caja");
  return (
    <main className={`contenido ${estilos.pantalla}`}>
      <header className={estilos.cabeza}>
        <div>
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
        </div>
      </header>

      <Suspense fallback={<Cargando alto={250} />}>
        <TuDinero caja={caja} />
      </Suspense>
      <Modulos />
      <Suspense fallback={<Cargando alto={420} />}>
        <Cartera
          meta={
            <Suspense fallback={null}>
              <Meta caja={caja} />
            </Suspense>
          }
        />
      </Suspense>
    </main>
  );
}
