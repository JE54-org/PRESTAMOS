import type { Metadata } from "next";
import Link from "next/link";
import Simulador from "@/app/admin/simulador/simulador";
import { TASA_CLIENTE_TRABAJADOR_POR_DEFECTO } from "@/lib/reparto";

export const metadata: Metadata = { title: "Simulador" };

export default function SimuladorTrabajador() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Simulador de crédito</h1>
        <p>
          Calcula el total y las cuotas antes de ofrecerlo. Para prestarlo, envía la{" "}
          <Link href="/trabajador/solicitudes">solicitud</Link>: las cuotas empiezan a contar desde
          el día en que se aprueba y se transfiere.
        </p>
      </header>
      <Simulador tasaInicial={TASA_CLIENTE_TRABAJADOR_POR_DEFECTO} />
    </main>
  );
}
