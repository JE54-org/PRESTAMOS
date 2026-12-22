import { Billete } from "@/components/billete";
import { Composicion } from "@/components/composicion";
import {
  calcularPrestamo,
  formatearPesos,
  MONTO_MAXIMO,
  PLAZO_MAXIMO,
  TASA_POR_DEFECTO,
} from "@/lib/prestamo";
import { cuotasPorMesTexto, textoTasa } from "@/lib/resumen";
import estilos from "./referencia.module.css";

const EJEMPLO = calcularPrestamo({
  capital: 1_000_000,
  meses: 3,
  frecuencia: "semanal",
  tasa: TASA_POR_DEFECTO,
});

const CONDICIONES = [
  ["Interés", `${textoTasa(TASA_POR_DEFECTO)} mensual, simple sobre el capital`],
  ["Monto", `Hasta ${formatearPesos(MONTO_MAXIMO)}`],
  ["Plazo", `De 1 a ${PLAZO_MAXIMO} meses, con medios meses (1,5); mensual, solo enteros`],
  ["Semanal", cuotasPorMesTexto("semanal")],
  ["Quincenal", `Cada 15 días, ${cuotasPorMesTexto("quincenal")}`],
  ["Mensual", "El mismo día de cada mes"],
  ["Cuota", "Redondeada a la centena; la última ajusta"],
];

/** Ejemplo de préstamo y tarifario (antes en el panel; desde T-15 viven junto al simulador). */
export function Referencia() {
  return (
    <div className={estilos.referencia}>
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
  );
}
