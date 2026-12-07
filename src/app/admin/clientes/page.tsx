import Link from "next/link";
import { Suspense } from "react";
import { listarClientes } from "@/lib/servidor/clientes";
import { ListaClientes } from "./lista-clientes";
import estilos from "./clientes.module.css";

export const metadata = { title: "Clientes" };

async function Clientes() {
  const clientes = await listarClientes();
  return <ListaClientes clientes={clientes} />;
}

export default function PaginaClientes() {
  return (
    <main className="contenido">
      <header className={estilos.cabeza}>
        <div className="encabezado-pagina">
          <h1>Clientes</h1>
          <p>Las personas de tu cartera. Busca por nombre, barrio o cédula.</p>
        </div>
        <Link href="/admin/clientes/nuevo" className={`boton ${estilos.nuevo}`}>
          Nuevo cliente
        </Link>
      </header>
      <Suspense fallback={<p className="panel">Cargando clientes…</p>}>
        <Clientes />
      </Suspense>
    </main>
  );
}
