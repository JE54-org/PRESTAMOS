import Link from "next/link";
import { Suspense } from "react";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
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
      <EncabezadoModulo
        titulo="Editar datos del cliente"
        pasos={[{ href: "/admin/clientes", nombre: "Clientes" }]}
      >
        Corrige lo que quedó mal escrito. Sus préstamos y su dueño no cambian.
      </EncabezadoModulo>
      <Suspense fallback={<p className="panel">Cargando el cliente…</p>}>
        <Contenido parametros={params} />
      </Suspense>
    </main>
  );
}
