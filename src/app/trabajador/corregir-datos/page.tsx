import Link from "next/link";
import { Suspense } from "react";
import { formatearCedula } from "@/lib/ingreso";
import { listarMisClientes } from "@/lib/servidor/area-trabajador";
import { leerMiCliente } from "@/lib/servidor/solicitudes-cambio";
import estilos from "../trabajador.module.css";
import { PedirCorreccion } from "./pedir-correccion";

export const metadata = { title: "Corregir datos" };

/** Con ?cliente=, el formulario; sin él, la lista de sus clientes (también los que no deben nada). */
async function Contenido({
  parametros,
}: {
  parametros: PageProps<"/trabajador/corregir-datos">["searchParams"];
}) {
  const sp = await parametros;
  if (typeof sp.cliente === "string") {
    const cliente = await leerMiCliente(sp.cliente);
    if (cliente) return <PedirCorreccion key={cliente.id} cliente={cliente} />;
    return (
      <div className={`panel ${estilos.formulario}`}>
        <p className={estilos.detalle}>Ese cliente no está entre los tuyos.</p>
        <Link href="/trabajador/corregir-datos" className="boton">
          Elegir otro cliente
        </Link>
      </div>
    );
  }
  const clientes = await listarMisClientes();
  if (clientes.length === 0) {
    return <p className={`panel ${estilos.vacio}`}>Todavía no tienes clientes.</p>;
  }
  return (
    <ul className={estilos.lista} aria-label="Tus clientes">
      {clientes.map((c) => (
        <li key={c.id} className={`panel ${estilos.fila}`}>
          <div className={estilos.persona}>
            <h3>{c.nombre}</h3>
            <span>
              C.C. <span className="cifra">{formatearCedula(c.cedula)}</span>
            </span>
          </div>
          <Link
            href={`/trabajador/corregir-datos?cliente=${c.id}`}
            className="boton boton-secundario"
            aria-label={`Corregir los datos de ${c.nombre}`}
          >
            Corregir
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function PaginaCorregirDatos({
  searchParams,
}: PageProps<"/trabajador/corregir-datos">) {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Corregir datos de un cliente</h1>
        <p>Cambia lo que esté mal y envíalo. Los datos cambian cuando el dueño lo apruebe.</p>
      </header>
      <Suspense fallback={<p className="panel">Cargando…</p>}>
        <Contenido parametros={searchParams} />
      </Suspense>
    </main>
  );
}
