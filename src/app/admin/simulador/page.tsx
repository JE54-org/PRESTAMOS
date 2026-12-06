import type { Metadata } from "next";
import Simulador from "./simulador";

export const metadata: Metadata = {
  title: "Simulador",
};

export default function PaginaSimulador() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Simulador de préstamo</h1>
        <p>Calcula el total, las cuotas y el calendario antes de prestar.</p>
      </header>
      <Simulador />
    </main>
  );
}
