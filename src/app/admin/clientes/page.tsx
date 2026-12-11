import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { estadoDeClientes, leerFiltroEstado, type EstadoCliente } from "@/lib/estado-clientes";
import { listarClientes } from "@/lib/servidor/clientes";
import { leerPrestamosActivos } from "@/lib/servidor/panel";
import { ListaClientes } from "./lista-clientes";
import estilos from "./clientes.module.css";

export const metadata = { title: "Clientes" };

/** Saldo y mora de cada cliente; si no se pueden leer, la lista sigue sin ellos (con aviso). */
async function leerEstados(): Promise<Record<string, EstadoCliente> | null> {
  try {
    const { hoy, prestamos } = await leerPrestamosActivos();
    return estadoDeClientes(prestamos, hoy);
  } catch (e) {
    unstable_rethrow(e);
    console.error("Clientes: no se pudo leer los saldos", e instanceof Error ? e.message : e);
    return null;
  }
}

async function Clientes({
  parametros,
}: {
  parametros: PageProps<"/admin/clientes">["searchParams"];
}) {
  const [sp, clientes, estados] = await Promise.all([parametros, listarClientes(), leerEstados()]);
  // `?estado=` llega desde las cifras de "Quién te debe" del panel (T-20). La `key` reinicia la
  // lista si la dirección cambia sin desmontarla (por ejemplo, "Clientes" en el menú).
  const filtro = leerFiltroEstado(sp.estado);
  return (
    <ListaClientes key={filtro} clientes={clientes} estados={estados} filtroInicial={filtro} />
  );
}

export default function PaginaClientes({ searchParams }: PageProps<"/admin/clientes">) {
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
        <Clientes parametros={searchParams} />
      </Suspense>
    </main>
  );
}
