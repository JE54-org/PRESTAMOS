import { Suspense } from "react";
import { listarPrestamosParaAbonar } from "@/lib/servidor/abonos";
import { Abonar } from "./abonar";

export const metadata = { title: "Abonar" };

async function Contenido() {
  const { hoy, prestamos } = await listarPrestamosParaAbonar();
  return <Abonar prestamos={prestamos} hoy={hoy} />;
}

export default function PaginaAbonar() {
  return (
    <main className="contenido">
      <div className="encabezado-pagina">
        <h1>Abonar</h1>
        <p>Busca al cliente, escribe cuánto pagó y confirma.</p>
      </div>
      <Suspense fallback={<p className="panel">Cargando préstamos…</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}
