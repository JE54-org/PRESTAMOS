import { formatearPesos } from "@/lib/prestamo";
import estilos from "./composicion.module.css";

/** Barra del total a pagar dividida en capital e interés, con sus valores. */
export function Composicion({ capital, interes }: { capital: number; interes: number }) {
  const total = capital + interes;
  const pctCapital = total > 0 ? (capital / total) * 100 : 100;

  return (
    <figure className={estilos.figura}>
      <div
        className={estilos.barra}
        role="img"
        aria-label={`Capital ${formatearPesos(capital)} e interés ${formatearPesos(interes)}`}
      >
        <span className={estilos.capital} style={{ width: `${pctCapital}%` }} />
        <span className={estilos.interes} />
      </div>
      <figcaption className={estilos.leyenda}>
        <span>
          <i className={estilos.puntoCapital} />
          Capital <b className="cifra">{formatearPesos(capital)}</b>
        </span>
        <span>
          <i className={estilos.puntoInteres} />
          Interés <b className="cifra">{formatearPesos(interes)}</b>
        </span>
      </figcaption>
    </figure>
  );
}
