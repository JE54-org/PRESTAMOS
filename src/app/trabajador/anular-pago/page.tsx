import Link from "next/link";
import { Suspense } from "react";
import { listarPrestamosConPagos } from "@/lib/servidor/solicitudes-cambio";
import estilos from "../trabajador.module.css";
import { PagoConAnular } from "./pedir-anulacion";

export const metadata = { title: "Anular un pago" };

/** Con ?prestamo=, los pagos de ese préstamo; sin él, la lista de préstamos para elegir. */
async function Contenido({
  parametros,
}: {
  parametros: PageProps<"/trabajador/anular-pago">["searchParams"];
}) {
  const sp = await parametros;
  const id = typeof sp.prestamo === "string" ? sp.prestamo : undefined;
  const prestamos = await listarPrestamosConPagos(id);
  if (prestamos.length === 0) {
    return (
      <p className={`panel ${estilos.vacio}`}>
        {id === undefined
          ? "Ninguno de tus préstamos tiene pagos para anular."
          : "Este préstamo no tiene pagos para anular."}{" "}
        Un pago que el dueño no ha aprobado se cancela en{" "}
        <Link href="/trabajador/pagos">Pagos</Link>.
      </p>
    );
  }
  if (id === undefined) {
    return (
      <ul className={estilos.lista} aria-label="Tus préstamos con pagos">
        {prestamos.map((p) => (
          <li key={p.id} className={`panel ${estilos.fila}`}>
            <div className={estilos.persona}>
              <h3>{p.cliente}</h3>
              <span>
                {p.barrio}
                {p.pagado && " · préstamo pagado"} ·{" "}
                {p.pagos.length === 1 ? "1 pago" : `${p.pagos.length} pagos`}
              </span>
            </div>
            <Link
              href={`/trabajador/anular-pago?prestamo=${p.id}`}
              className="boton boton-secundario"
              aria-label={`Ver los pagos de ${p.cliente}`}
            >
              Ver pagos
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  const [prestamo] = prestamos;
  return (
    <section className={estilos.columna} aria-labelledby="anular-cliente">
      <h2 id="anular-cliente">Pagos de {prestamo.cliente}</h2>
      <ul className={`${estilos.lista} ${estilos.unaColumna}`}>
        {prestamo.pagos.map((p) => (
          <PagoConAnular key={p.id} pago={p} />
        ))}
      </ul>
    </section>
  );
}

export default function PaginaAnularPago({ searchParams }: PageProps<"/trabajador/anular-pago">) {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Anular un pago</h1>
        <p>
          Para un pago mal registrado que ya se aprobó. Si el dueño acepta, el saldo del cliente
          vuelve a subir.
        </p>
      </header>
      <Suspense fallback={<p className="panel">Cargando los pagos…</p>}>
        <Contenido parametros={searchParams} />
      </Suspense>
    </main>
  );
}
