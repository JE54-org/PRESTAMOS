import Link from "next/link";
import { Suspense } from "react";
import { AlertasCobro } from "@/components/alertas-cobro";
import { Billete } from "@/components/billete";
import { Composicion } from "@/components/composicion";
import { FechaHoy } from "@/components/fecha-hoy";
import { TarjetaCaja } from "./tarjeta-caja";
import {
  calcularPrestamo,
  formatearPesos,
  MONTO_MAXIMO,
  PLAZO_MAXIMO,
  TASA_POR_DEFECTO,
} from "@/lib/prestamo";
import { cuotasPorMesTexto, textoTasa } from "@/lib/resumen";
import estilos from "./inicio.module.css";

const EJEMPLO = calcularPrestamo({
  capital: 1_000_000,
  meses: 3,
  frecuencia: "semanal",
  tasa: TASA_POR_DEFECTO,
});

/** Totales del panel de cartera (R-09). Quedan vacíos hasta que haya créditos (T-07). */
const CARTERA = [
  { nombre: "Prestado", ayuda: "Capital entregado" },
  { nombre: "Cobrado", ayuda: "Abonos recibidos" },
  { nombre: "Por cobrar", ayuda: "Saldo de los créditos" },
  { nombre: "En mora", ayuda: "Cuotas vencidas", mora: true },
];

const CONDICIONES = [
  ["Interés", `${textoTasa(TASA_POR_DEFECTO)} mensual, simple sobre el capital`],
  ["Monto", `Hasta ${formatearPesos(MONTO_MAXIMO)}`],
  ["Plazo", `De 1 a ${PLAZO_MAXIMO} meses`],
  ["Semanal", cuotasPorMesTexto("semanal")],
  ["Quincenal", `Cada 14 días, ${cuotasPorMesTexto("quincenal")}`],
  ["Mensual", "El mismo día de cada mes"],
  ["Cuota", "Redondeada a la centena; la última ajusta"],
];

export const metadata = { title: "Panel" };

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
          <Link href="/admin/clientes/nuevo" className="boton">
            Nuevo cliente
          </Link>
          <Link href="/admin/simulador" className="boton boton-secundario">
            Simular un préstamo
          </Link>
        </div>
      </header>

      <AlertasCobro />

      <section className={estilos.cartera} aria-labelledby="titulo-cartera">
        <h2 id="titulo-cartera" className="solo-lector">
          Resumen de la cartera
        </h2>
        <dl className={estilos.totales}>
          {CARTERA.map((t) => (
            <div key={t.nombre} data-mora={t.mora || undefined}>
              <dt>{t.nombre}</dt>
              <dd>
                <span className="cifra" aria-hidden="true">
                  $ —
                </span>
                <span className="solo-lector">Sin datos</span>
                <small>{t.ayuda}</small>
              </dd>
            </div>
          ))}
        </dl>
        <p className={estilos.notaCartera}>
          Los totales se llenan cuando registres el primer crédito.
        </p>
      </section>

      <div className={estilos.rejilla}>
        <Billete etiqueta="Ejemplo de préstamo" className={estilos.ejemplo}>
          <p className={estilos.etiqueta}>
            Ejemplo: {formatearPesos(EJEMPLO.capital)} a 3 meses, pago semanal
          </p>
          <p className={estilos.total}>
            <span className="cifra">{formatearPesos(EJEMPLO.total)}</span>
            <small>total a pagar</small>
          </p>
          <Composicion capital={EJEMPLO.capital} interes={EJEMPLO.interes} />
          <p className={estilos.cuotas}>
            <b className="cifra">
              {EJEMPLO.numeroCuotas} cuotas de {formatearPesos(EJEMPLO.valorCuota)}
            </b>
            <span>la última de {formatearPesos(EJEMPLO.ultimaCuota)}</span>
          </p>
        </Billete>

        <div className={estilos.lateral}>
          <Suspense fallback={<p className="panel">Calculando la caja…</p>}>
            <TarjetaCaja />
          </Suspense>
          <section className="panel" aria-labelledby="titulo-condiciones">
            <h2 id="titulo-condiciones">Tarifario</h2>
            <dl className={estilos.condiciones}>
              {CONDICIONES.map(([nombre, valor]) => (
                <div key={nombre}>
                  <dt>{nombre}</dt>
                  <dd>{valor}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </main>
  );
}
