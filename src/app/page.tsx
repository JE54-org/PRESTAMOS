import Link from "next/link";

export default function Inicio() {
  return (
    <main className="contenedor">
      <h1>Préstamos</h1>
      <p>Administración de la cartera. En construcción.</p>
      <p>
        <Link href="/simulador">Simulador de préstamo →</Link>
      </p>
    </main>
  );
}
