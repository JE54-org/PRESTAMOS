import Link from "next/link";
import { Suspense } from "react";
import { formatearPesos, textoPlazo } from "@/lib/prestamo";
import { NOMBRE_FRECUENCIA, textoTasa } from "@/lib/resumen";
import { leerMiPrestamoParaRenovar } from "@/lib/servidor/solicitudes-cambio";
import estilos from "../trabajador.module.css";
import { PedirRenovacion } from "./pedir-renovacion";

export const metadata = { title: "Pedir una renovación" };

async function Contenido({
  parametros,
}: {
  parametros: PageProps<"/trabajador/renovar">["searchParams"];
}) {
  const sp = await parametros;
  const { hoy, prestamo } = await leerMiPrestamoParaRenovar(
    typeof sp.prestamo === "string" ? sp.prestamo : "",
  );
  if (!prestamo || prestamo.saldo <= 0) {
    return (
      <div className={`panel ${estilos.formulario}`}>
        <p className={estilos.detalle}>
          Elige en Mis clientes el préstamo que quieres renovar. Uno ya pagado no se renueva: pide
          un crédito nuevo.
        </p>
        <Link href="/trabajador" className="boton">
          Ir a Mis clientes
        </Link>
      </div>
    );
  }
  return (
    <div className={estilos.columna}>
      <section className={`panel ${estilos.solicitud}`} aria-labelledby="renovar-cliente">
        <h2 id="renovar-cliente">{prestamo.cliente.nombre}</h2>
        <p className={estilos.detalle}>
          Debe <b className="cifra">{formatearPesos(prestamo.saldo)}</b>. Préstamo de ahora:{" "}
          {textoPlazo(prestamo.meses)}, {NOMBRE_FRECUENCIA[prestamo.frecuencia].toLowerCase()}, al{" "}
          {textoTasa(prestamo.tasa)}.
        </p>
      </section>
      <PedirRenovacion key={prestamo.id} prestamo={prestamo} hoy={hoy} />
    </div>
  );
}

export default function PaginaPedirRenovacion({ searchParams }: PageProps<"/trabajador/renovar">) {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Pedir una renovación</h1>
        <p>El cliente recibe dinero nuevo y se suma a lo que debe. El dueño la aprueba.</p>
      </header>
      <Suspense fallback={<p className="panel">Cargando el préstamo…</p>}>
        <Contenido parametros={searchParams} />
      </Suspense>
    </main>
  );
}
