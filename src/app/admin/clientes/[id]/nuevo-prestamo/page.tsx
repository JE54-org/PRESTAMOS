import Link from "next/link";
import { Suspense } from "react";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { textoTrabajadorInactivo } from "@/lib/ficha-cliente";
import { cajaParaPrestar } from "@/lib/servidor/caja";
import { leerClienteParaPrestamo } from "@/lib/servidor/clientes";
import { FormularioPrestamo } from "./formulario-prestamo";
import estilos from "../ficha.module.css";

export const metadata = { title: "Nuevo préstamo" };

async function Contenido({
  parametros,
}: {
  parametros: PageProps<"/admin/clientes/[id]/nuevo-prestamo">["params"];
}) {
  const { id } = await parametros;
  const cliente = await leerClienteParaPrestamo(id);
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
  const fichaHref = `/admin/clientes/${cliente.id}`;
  return (
    <>
      <p className={estilos.para}>
        <span>
          Para <b>{cliente.nombre}</b> · {cliente.barrio}
        </span>
        {cliente.trabajador && (
          <span className={estilos.dueno}>De {cliente.trabajador.nombre}</span>
        )}
      </p>
      {cliente.trabajador && !cliente.trabajador.activo ? (
        <div className={`panel ${estilos.vacio}`}>
          <p>{textoTrabajadorInactivo(cliente.trabajador.nombre)}</p>
          <Link href={fichaHref} className="boton">
            Volver a la ficha
          </Link>
        </div>
      ) : (
        // Sin await: el formulario se muestra ya; el aviso de caja llega después (use + Suspense).
        <FormularioPrestamo cliente={cliente} caja={cajaParaPrestar()} />
      )}
    </>
  );
}

export default function PaginaNuevoPrestamo({
  params,
}: PageProps<"/admin/clientes/[id]/nuevo-prestamo">) {
  return (
    <main className="contenido">
      <EncabezadoModulo
        titulo="Nuevo préstamo"
        pasos={[{ href: "/admin/clientes", nombre: "Clientes" }]}
      >
        Un préstamo más para un cliente que ya tienes. Si ya se lo habías entregado, pon la fecha en
        que lo hiciste.
      </EncabezadoModulo>
      <Suspense fallback={<p className="panel">Cargando el cliente…</p>}>
        <Contenido parametros={params} />
      </Suspense>
    </main>
  );
}
