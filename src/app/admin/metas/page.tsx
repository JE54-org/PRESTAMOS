import { connection } from "next/server";
import { Suspense } from "react";
import { AvanceDeMeta } from "@/components/avance-meta";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { avanceMeta, metaVigente } from "@/lib/meta";
import { fechaEnColombia } from "@/lib/prestamo";
import { leerResumenCaja } from "@/lib/servidor/caja";
import { listarMetas } from "@/lib/servidor/metas";
import { FormularioMeta } from "./formulario-meta";
import { MetaEditable } from "./meta-editable";
import estilos from "./metas.module.css";

export const metadata = { title: "Metas" };

async function Metas() {
  const [metas, caja] = await Promise.all([listarMetas(), leerResumenCaja()]);
  if (metas.length === 0) {
    return (
      <p className={`panel ${estilos.vacio}`}>
        Todavía no tienes metas. Crea la primera con el capital que quieres reunir y la fecha.
      </p>
    );
  }
  // La fecha de hoy depende de la petición, no del prerender
  // (node_modules/next/dist/docs/app/api-reference/functions/connection.md).
  await connection();
  const hoy = fechaEnColombia(new Date());
  const vigente = metaVigente(metas, hoy);
  return (
    <ul className={estilos.lista}>
      {metas.map((m) => {
        const esVigente = m.id === vigente?.id;
        return (
          <li
            key={m.id}
            className={`panel ${estilos.tarjeta}`}
            data-vigente={esVigente || undefined}
          >
            <MetaEditable meta={m}>
              <AvanceDeMeta
                avance={avanceMeta(m, caja, hoy)}
                titulo={esVigente ? "La del panel" : undefined}
              />
            </MetaEditable>
          </li>
        );
      })}
    </ul>
  );
}

export default function PaginaMetas() {
  return (
    <main className="contenido">
      <EncabezadoModulo titulo="Metas">
        Cuánto capital quieres reunir y prestar, y para cuándo. El panel muestra la meta que vence
        primero; una meta no mueve dinero de la caja.
      </EncabezadoModulo>
      <div className={estilos.rejilla}>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Cargando metas…</p>}>
            <Metas />
          </Suspense>
        </div>
        <div className={estilos.columna}>
          <FormularioMeta />
        </div>
      </div>
    </main>
  );
}
