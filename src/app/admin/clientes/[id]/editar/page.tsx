import Link from "next/link";
import { Suspense } from "react";
import { leerDatosCliente } from "@/lib/servidor/clientes";
import estilos from "../ficha.module.css";
import { FormularioEditar } from "./formulario-editar";

export const metadata = { title: "Editar cliente" };

async function Contenido({
  parametros,
}: {
  parametros: PageProps<"/admin/clientes/[id]/editar">["params"];
}) {
  const { id } = await parametros;
  const cliente = await leerDatosCliente(id);
  if (!cliente) {
    return (
      <div className={`panel ${estilos.vacio}`}>
        <p>No se encontró ese cliente.</p>
        <Link href="/admin/clientes" className="boton">
          Ver clientes
        </Link>
      </div>
    );
  }
  return <FormularioEditar cliente={cliente} />;
}

export default function PaginaEditarCliente({ params }: PageProps<"/admin/clientes/[id]/editar">) {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Editar datos del cliente</h1>
        <p>Corrige lo que quedó mal escrito. Sus préstamos y su dueño no cambian.</p>
      </header>
      <Suspense fallback={<p className="panel">Cargando el cliente…</p>}>
        <Contenido parametros={params} />
      </Suspense>
    </main>
  );
}
