import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { Billete } from "@/components/billete";
import { ErrorCaja, formatearRentabilidad, type ResumenCaja } from "@/lib/caja";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import { leerResumenCaja, listarMovimientos } from "@/lib/servidor/caja";
import { FormularioMovimiento } from "./formulario-movimiento";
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
            ? "Ingresa el efectivo que tienes hoy para abrir la caja."
            : r.disponible < 0
              ? "Prestaste más de lo que hay en la caja: ingresa el dinero que pusiste."
              : `${r.prestamosActivos} ${r.prestamosActivos === 1 ? "préstamo activo" : "préstamos activos"}`}
        </p>
      </Billete>

      <section className={`panel ${estilos.cifras}`} aria-labelledby="titulo-cartera">
        <h2 id="titulo-cartera">Tu dinero</h2>
        <dl>
          <Cifra
            nombre="Total con ganancia"
            valor={pesos(r.totalConGanancia)}
            ayuda="Caja + todo lo que te deben, con interés"
          />
          <Cifra
            nombre="Total sin ganancia"
            valor={pesos(r.totalSinGanancia)}
            ayuda="Caja + el capital prestado que no ha vuelto"
          />
          <Cifra
            nombre="Invertido (capital en la calle)"
            valor={pesos(r.capitalEnCalle)}
            ayuda="Lo prestado que falta por volver, sin interés"
          />
          {r.capitalPrevio > 0 && (
            <Cifra
              nombre="Prestado antes de abrir la caja"
              valor={pesos(r.capitalPrevio)}
              ayuda="Capital que ya tenías invertido: no salió de la caja"
            />
          )}
          <Cifra
            nombre="Por cobrar"
            valor={pesos(r.porCobrar)}
            ayuda={`Capital + ${pesos(r.interesPorCobrar)} de interés`}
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
              ayuda={`${pesos(r.gananciaTrabajadoresCobrada)} ya cobrado; es de ellos, no entra a tu caja`}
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
              <dd className="cifra">{pesos(r.cobradoEnCaja)}</dd>
            </div>
            <div>
              <dt>= Disponible para prestar</dt>
              <dd className="cifra">{pesos(r.disponible)}</dd>
            </div>
          </dl>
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
            En los préstamos de tus trabajadores todo se cuenta solo con tu parte: el capital y tu
            interés. El resto del interés es del trabajador y se queda con él.
          </p>
        </details>
      </section>
    </>
  );
}

async function Movimientos() {
  const movimientos = await listarMovimientos();
  if (movimientos.length === 0) {
    return <p className={estilos.vacio}>Todavía no hay ingresos ni retiros registrados.</p>;
  }
  return (
    <ul className={estilos.movimientos}>
      {movimientos.map((m) => (
        <li key={m.id} data-tipo={m.tipo}>
          <span>
            <b>{m.tipo === "ingreso" ? "Ingreso" : "Retiro"}</b>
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

export default function PaginaCaja() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Caja</h1>
        <p>Lo que tienes para prestar, lo que está en la calle y lo que te deja la cartera.</p>
      </header>
      <div className={estilos.rejilla}>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Calculando la caja…</p>}>
            <Resumen />
          </Suspense>
        </div>
        <div className={estilos.columna}>
          <FormularioMovimiento />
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
