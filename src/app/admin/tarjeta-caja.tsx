import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { formatearPesos } from "@/lib/prestamo";
import { leerResumenCaja } from "@/lib/servidor/caja";
import estilos from "./inicio.module.css";

/** Tarjeta del panel con lo disponible y el total con ganancia (R-14); el detalle está en /admin/caja. */
export async function TarjetaCaja() {
  let cifras: { disponible: number; totalConGanancia: number } | null = null;
  try {
    cifras = await leerResumenCaja();
  } catch (e) {
    unstable_rethrow(e);
    console.error("Panel: no se pudo leer la caja", e instanceof Error ? e.message : e);
  }
  return (
    <section className={`panel ${estilos.caja}`} aria-labelledby="titulo-caja">
      <h2 id="titulo-caja">Caja</h2>
      {cifras ? (
        <dl>
          <div>
            <dt>Disponible para prestar</dt>
            <dd className="cifra">{formatearPesos(cifras.disponible)}</dd>
          </div>
          <div>
            <dt>Total con ganancia</dt>
            <dd className="cifra">{formatearPesos(cifras.totalConGanancia)}</dd>
          </div>
        </dl>
      ) : (
        <p>No se pudo calcular la caja en este momento.</p>
      )}
      <Link href="/admin/caja" className="boton boton-secundario">
        Ver caja e ingresar dinero
      </Link>
    </section>
  );
}
