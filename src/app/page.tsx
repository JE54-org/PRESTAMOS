import { Monograma } from "@/components/marca";
import Ingreso from "./ingreso";
import estilos from "./ingreso.module.css";

export default function PaginaIngreso() {
  return (
    <main className={estilos.pagina}>
      <section className={estilos.marca}>
        <Monograma tamano={64} />
        <h1>
          Préstamos <b>JE</b>
        </h1>
        <p>Consulta el estado de tu crédito o administra la cartera.</p>
      </section>
      <section className={estilos.lado}>
        <Ingreso />
      </section>
    </main>
  );
}
