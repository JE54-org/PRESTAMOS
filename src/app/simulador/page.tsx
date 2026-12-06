import type { Metadata } from "next";
import Link from "next/link";
import Simulador from "./simulador";

export const metadata: Metadata = {
  title: "Simulador de préstamo · Préstamos",
};

export default function PaginaSimulador() {
  return (
    <main className="contenedor">
      <p>
        <Link href="/">← Inicio</Link>
      </p>
      <h1>Simulador de préstamo</h1>
      <p>Calcula el total, las cuotas y el calendario antes de crear un préstamo.</p>
      <Simulador />
    </main>
  );
}
