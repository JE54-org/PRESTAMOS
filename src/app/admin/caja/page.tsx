import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { Billete } from "@/components/billete";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { ErrorCaja, formatearRentabilidad, type ResumenCaja } from "@/lib/caja";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import {
  leerDeudasConTrabajadores,
  leerResumenCaja,
  listarMovimientos,
  listarPagos,
} from "@/lib/servidor/caja";
import { listarTrabajadoresConResumen } from "@/lib/servidor/trabajadores";
import { FormularioMovimiento } from "./formulario-movimiento";
import { FormularioPago } from "./formulario-pago";
import estilos from "./caja.module.css";

export const metadata = { title: "Caja" };

/** Lee el resumen; un dato incompleto de la cartera se muestra como aviso en vez de romper la página. */
async function leerResumen(): Promise<{ resumen: ResumenCaja } | { error: string }> {
  try {
    return { resumen: await leerResumenCaja() };
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ErrorCaja) return { error: e.message };
    throw e;
  }
}

function Cifra({ nombre, valor, ayuda }: { nombre: string; valor: string; ayuda: string }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>
        <span className="cifra">{valor}</span>
        <small>{ayuda}</small>
      </dd>
    </div>
  );
}

/** Un renglón de la cuenta de "Tu dinero": signo, qué es, para qué sirve y cuánto. */
function Renglon({
  signo,
  nombre,
  ayuda,
  valor,
  total,
}: {
  signo: "+" | "=" | "";
  nombre: string;
  ayuda: string;
  valor: number;
  total?: boolean;
}) {
  return (
    <div className={estilos.renglon} data-total={total || undefined}>
      <dt>
        <span className={estilos.signo} aria-hidden="true">
          {signo}
        </span>
        {signo && <span className="solo-lector">{signo === "+" ? "más " : "igual a "}</span>}
        <span>
          {nombre}
          <small>{ayuda}</small>
        </span>
      </dt>
      <dd className="cifra">{formatearPesos(valor)}</dd>
    </div>
  );
}

async function Resumen() {
  const leido = await leerResumen();
  if ("error" in leido) {
    return (
      <p className="aviso-error" role="alert">
        No se pudo calcular la caja: {leido.error}
      </p>
    );
  }
  const r = leido.resumen;
  const pesos = formatearPesos;
  return (
    <>
      <Billete etiqueta="Disponible para prestar" className={estilos.disponible}>
        <p className={estilos.etiqueta}>Disponible para prestar</p>
        <p className={`cifra ${estilos.grande}`}>{pesos(r.disponible)}</p>
        <p className={estilos.nota}>
          {r.ingresos === 0
            ? "Registra el efectivo que tienes hoy: esa cifra queda disponible para prestar."
            : r.disponible < 0
              ? "Prestaste más de lo que hay en la caja: ingresa el dinero que pusiste."
              : r.pagadoTrabajadores + r.deudaTrabajadores > 0
                ? "Lo que ingresaste, menos lo que prestaste, más los abonos que recibiste, menos lo que les pagaste y les debes a tus trabajadores."
                : "Lo que ingresaste, menos lo que prestaste, más los abonos que recibiste."}
        </p>
        {r.deudaTrabajadores > 0 && (
          <p className={estilos.nota}>
            En efectivo tienes <b className="cifra">{pesos(r.efectivo)}</b>; de eso,{" "}
            <b className="cifra">{pesos(r.deudaTrabajadores)}</b> es de tus trabajadores.
          </p>
        )}
        {r.deudaTrabajadores < 0 && (
          <p className={estilos.nota}>
            Les adelantaste <b className="cifra">{pesos(-r.deudaTrabajadores)}</b> a tus
            trabajadores: se descuenta de lo que paguen sus clientes.
          </p>
        )}
        {r.ingresos === 0 && (
          <a href="#movimiento-monto" className={`boton ${estilos.abrirCaja}`}>
            Registrar el efectivo de hoy
          </a>
        )}
      </Billete>

      <section className={`panel ${estilos.cuenta}`} aria-labelledby="titulo-cartera">
        <h2 id="titulo-cartera">Tu dinero</h2>
        <dl>
          <Renglon
            signo=""
            nombre="Disponible en caja"
            ayuda="Lo que puedes prestar hoy"
            valor={r.disponible}
          />
          <Renglon
            signo="+"
            nombre="Prestado"
            ayuda={`Capital que falta por volver, en ${r.prestamosActivos} ${r.prestamosActivos === 1 ? "préstamo activo" : "préstamos activos"}`}
            valor={r.capitalEnCalle}
          />
          <Renglon
            signo="="
            nombre="Lo que tienes hoy"
            ayuda="Sin contar la ganancia"
            valor={r.totalSinGanancia}
            total
          />
          <Renglon
            signo="+"
            nombre="Interés que esperas cobrar"
            ayuda="Lo que te falta cobrar de ganancia"
            valor={r.interesPorCobrar}
          />
          <Renglon
            signo="="
            nombre="Lo que tendrás al cobrar todo"
            ayuda={`Disponible + ${pesos(r.porCobrar)} que te deben`}
            valor={r.totalConGanancia}
            total
          />
        </dl>
      </section>

      <section className={`panel ${estilos.cifras}`} aria-labelledby="titulo-ganancia">
        <h2 id="titulo-ganancia">Ganancia y rentabilidad</h2>
        <dl>
          <Cifra
            nombre="Rentabilidad esperada"
            valor={formatearRentabilidad(r.rentabilidadEsperada)}
            ayuda={`${pesos(r.gananciaEsperada)} de interés sobre ${pesos(r.entregado)} prestados`}
          />
          <Cifra
            nombre="Rentabilidad ya ganada"
            valor={formatearRentabilidad(r.rentabilidadCobrada)}
            ayuda={`${pesos(r.gananciaCobrada)} de interés ya cobrado`}
          />
          {r.gananciaTrabajadores > 0 && (
            <Cifra
              nombre="Interés de tus trabajadores"
              valor={pesos(r.gananciaTrabajadores)}
              ayuda={`${pesos(r.gananciaTrabajadoresCobrada)} ya cobrado; entra a tu caja y se lo pagas a medida que sus clientes pagan`}
            />
          )}
        </dl>
        <details className={estilos.detalle}>
          <summary>Cómo se calcula</summary>
          <dl>
            <div>
              <dt>Ingresos a la caja</dt>
              <dd className="cifra">{pesos(r.ingresos)}</dd>
            </div>
            <div>
              <dt>− Retiros</dt>
              <dd className="cifra">{pesos(r.retiros)}</dd>
            </div>
            <div>
              <dt>− Prestado desde que abrió la caja</dt>
              <dd className="cifra">{pesos(r.prestadoEnCaja)}</dd>
            </div>
            <div>
              <dt>+ Abonos desde que abrió la caja</dt>
              <dd className="cifra">
                {pesos(r.cobradoEnCaja + r.deudaTrabajadores + r.pagadoTrabajadores)}
              </dd>
            </div>
            <div>
              <dt>− Pagado a tus trabajadores</dt>
              <dd className="cifra">{pesos(r.pagadoTrabajadores)}</dd>
            </div>
            <div>
              <dt>= Efectivo en caja</dt>
              <dd className="cifra">{pesos(r.efectivo)}</dd>
            </div>
            <div>
              <dt>
                {r.deudaTrabajadores < 0
                  ? "+ Les adelantaste a tus trabajadores"
                  : "− Lo que les debes a tus trabajadores"}
              </dt>
              <dd className="cifra">{pesos(Math.abs(r.deudaTrabajadores))}</dd>
            </div>
            <div>
              <dt>= Disponible para prestar</dt>
              <dd className="cifra">{pesos(r.disponible)}</dd>
            </div>
          </dl>
          {r.capitalPrevio > 0 && (
            <p>
              Antes de abrir la caja ya tenías <b className="cifra">{pesos(r.capitalPrevio)}</b>{" "}
              prestados: ese capital no salió de la caja, pero sí cuenta en lo prestado.
            </p>
          )}
          <p>
            La caja empieza el día de tu primer ingreso. Lo prestado antes es capital que ya tenías
            invertido, y los abonos de antes ya están en ese ingreso. Desde ese día, cada préstamo
            resta y cada abono suma.
          </p>
          <p>
            Tus ingresos son capital, no ganancia. La ganancia es el interés de los préstamos: cada
            abono se reparte entre capital e interés en la misma proporción del préstamo, y la
            rentabilidad es la ganancia sobre todo el dinero prestado.
          </p>
          <p>
            En los préstamos de tus trabajadores, la ganancia y la rentabilidad se cuentan solo con
            tu parte: el capital y tu interés. Todo lo que pagan sus clientes entra a tu caja, y la
            parte del trabajador de cada abono se le debe desde ese día, aunque el préstamo siga
            abierto.
          </p>
        </details>
      </section>
    </>
  );
}

async function Movimientos() {
  const [movimientos, pagos] = await Promise.all([listarMovimientos(), listarPagos()]);
  // Ingresos, retiros y pagos a trabajadores juntos, los más recientes primero (orden estable).
  const filas = [
    ...movimientos.map((m) => ({
      id: m.id,
      tipo: m.tipo,
      titulo: m.tipo === "ingreso" ? "Ingreso" : "Retiro",
      valor: m.valor,
      fecha: m.fecha,
      nota: m.nota,
    })),
    ...pagos.map((p) => ({
      id: p.id,
      tipo: "retiro" as const,
      titulo: `Pago a ${p.nombre}`,
      valor: p.valor,
      fecha: p.fecha,
      nota: p.nota,
    })),
  ].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
  if (filas.length === 0) {
    return <p className={estilos.vacio}>Todavía no hay ingresos ni retiros registrados.</p>;
  }
  return (
    <ul className={estilos.movimientos}>
      {filas.map((m) => (
        <li key={m.id} data-tipo={m.tipo}>
          <span>
            <b>{m.titulo}</b>
            <small>
              {fechaLarga(m.fecha)}
              {m.nota && ` · ${m.nota}`}
            </small>
          </span>
          <span className="cifra">
            {m.tipo === "ingreso" ? "+" : "−"} {formatearPesos(m.valor)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Lo de cada trabajador con préstamos (R-15, R-18, T-23): lo que le falta ganar (sus préstamos
 * activos), lo que ya ganó (su parte de lo que han pagado sus clientes) y lo que le debes, con
 * el botón para pagarle. Si ningún trabajador tiene préstamos ni pagos, la sección no aparece.
 */
async function Liquidacion() {
  let datos;
  try {
    datos = await Promise.all([listarTrabajadoresConResumen(), leerDeudasConTrabajadores()]);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ErrorCaja)) throw e;
    return (
      <section className="panel" aria-labelledby="titulo-liquidacion">
        <h2 id="titulo-liquidacion">Tus trabajadores</h2>
        <p className="aviso-error" role="alert">
          No se pudo calcular lo que les debes: {e.message}
        </p>
      </section>
    );
  }
  const [trabajadores, deudas] = datos;
  const conCuentas = trabajadores.filter((t) => deudas.has(t.id));
  if (conCuentas.length === 0) return null;
  return (
    <section className="panel" aria-labelledby="titulo-liquidacion">
      <h2 id="titulo-liquidacion">Tus trabajadores</h2>
      <p className={estilos.nota}>
        Su ganancia es su parte del interés: se la pagas a medida que sus clientes pagan.
      </p>
      <ul className={estilos.liquidacion}>
        {conCuentas.map((t) => {
          const deuda = deudas.get(t.id) as number;
          return (
            <li key={t.id}>
              <h3 className={estilos.nombreTrabajador}>{t.nombre}</h3>
              <dl className={estilos.gananciaTrabajador}>
                <div>
                  <dt>Le falta ganar</dt>
                  <dd className="cifra">{formatearPesos(t.resumen.gananciaTrabajadorPorCobrar)}</dd>
                  <dd>
                    <small>
                      En {t.resumen.prestamosActivos}{" "}
                      {t.resumen.prestamosActivos === 1 ? "préstamo activo" : "préstamos activos"}
                    </small>
                  </dd>
                </div>
                <div>
                  <dt>Ya ganó</dt>
                  <dd className="cifra">{formatearPesos(t.resumen.gananciaTrabajadorCobrada)}</dd>
                  <dd>
                    <small>
                      De lo que han pagado sus clientes
                      {t.resumen.gananciaTrabajadorAntesDeCaja > 0 &&
                        `; ${formatearPesos(t.resumen.gananciaTrabajadorAntesDeCaja)} de antes de abrir la caja, ya saldado por fuera`}
                    </small>
                  </dd>
                </div>
              </dl>
              <details className={estilos.detalle}>
                <summary>
                  <span>{deuda > 0 ? "Le debes" : deuda < 0 ? "Le adelantaste" : "Al día"}</span>
                  {deuda !== 0 && <span className="cifra">{formatearPesos(Math.abs(deuda))}</span>}
                </summary>
                <FormularioPago trabajadorId={t.id} nombre={t.nombre} deuda={deuda} />
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function PaginaCaja() {
  return (
    <main className="contenido">
      <EncabezadoModulo
        titulo="Caja"
        acciones={
          <Link href="/admin/caja/cierres" className="boton boton-secundario">
            Ver cierres
          </Link>
        }
      >
        Lo que tienes para prestar, lo que está en la calle y lo que te deja la cartera.
      </EncabezadoModulo>
      <div className={estilos.rejilla}>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Calculando la caja…</p>}>
            <Resumen />
          </Suspense>
        </div>
        <div className={estilos.columna}>
          <FormularioMovimiento />
          <Suspense fallback={<p className="panel">Calculando lo que les debes…</p>}>
            <Liquidacion />
          </Suspense>
          <section className="panel" aria-labelledby="titulo-movimientos">
            <h2 id="titulo-movimientos">Movimientos</h2>
            <Suspense fallback={<p>Cargando movimientos…</p>}>
              <Movimientos />
            </Suspense>
          </section>
        </div>
      </div>
    </main>
  );
}
