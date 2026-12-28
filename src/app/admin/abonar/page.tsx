import { Suspense } from "react";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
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
      <EncabezadoModulo titulo="Abonar">
        Busca al cliente, escribe cuánto pagó y confirma.
      </EncabezadoModulo>
      <Suspense fallback={<p className="panel">Cargando préstamos…</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}
