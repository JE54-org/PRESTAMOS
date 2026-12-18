import { Microtexto } from "@/components/billete";
import { Fajo } from "@/components/fajo";
import { Monograma } from "@/components/marca";
import { Roseta } from "@/components/roseta";
import Ingreso from "./ingreso";
import InstalarApp from "./instalar-app";
import estilos from "./ingreso.module.css";

const PUNTOS = [
  ["Tu saldo al día", "Cuánto has pagado y cuánto te falta, sin tener que preguntar."],
  ["Tus cuotas con fecha", "Cuál sigue, cuándo vence y si alguna quedó atrasada."],
  ["Solo consulta", "Desde aquí nadie puede cambiar tu crédito."],
];

/** Lo que encuentra el cliente al entrar. Se pinta en el lado verde en pantalla grande y debajo
 *  del formulario en el celular (la otra copia queda con display: none para todos). */
function Puntos({ className }: { className: string }) {
  return (
    <ul className={`${estilos.puntos} ${className}`}>
      {PUNTOS.map(([titulo, texto]) => (
        <li key={titulo}>
          <b>{titulo}</b>
          <span>{texto}</span>
        </li>
      ))}
    </ul>
  );
}

export default function PaginaIngreso() {
  return (
    <main className={estilos.pagina}>
      <section className={estilos.marca}>
        <Roseta className={estilos.roseta} dibujar />
        <Microtexto className={estilos.microtexto} />
        <Fajo className={estilos.fajo} />
        <div className={estilos.marcaTexto}>
          <Monograma tamano={56} />
          <h1>
            Préstamos <b>JE</b>
          </h1>
          <p>
            El crédito que te saca del apuro, con cuentas claras: aquí ves cuánto has pagado y
            cuánto te falta.
          </p>
        </div>
        <Puntos className={estilos.soloGrande} />
      </section>
      <section className={estilos.lado}>
        <Ingreso />
        <p className={estilos.pie}>
          ¿No puedes entrar? Comunícate con Préstamos JE para revisar tus datos.
        </p>
        <InstalarApp />
        <Puntos className={estilos.soloCelular} />
      </section>
    </main>
  );
}
