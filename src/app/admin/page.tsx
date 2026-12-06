import Link from "next/link";
import { Composicion } from "@/components/composicion";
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
      <header className="encabezado-pagina">
        <h1>Panel de la cartera</h1>
        <p>
          Simula un préstamo antes de prestar. Clientes, créditos y abonos se activan cuando
          conectemos la base de datos.
        </p>
      </header>

      <div className={estilos.rejilla}>
        <section className={`bloque-verde ${estilos.ejemplo}`} aria-labelledby="titulo-ejemplo">
          <p className={estilos.etiqueta} id="titulo-ejemplo">
            Ejemplo · {formatearPesos(EJEMPLO.capital)} a 3 meses, pago semanal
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
          <Link href="/admin/simulador" className="boton">
            Simular un préstamo
          </Link>
        </section>

        <section className="panel" aria-labelledby="titulo-condiciones">
          <h2 id="titulo-condiciones">Condiciones</h2>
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
    </main>
  );
}
