import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { CifrasCuadre } from "@/components/cuadre-cobros";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { enlaceTelefono, formatearTelefono } from "@/lib/cliente";
import { formatearPesos } from "@/lib/prestamo";
import { listarAccesos } from "@/lib/servidor/accesos";
import { leerCuadres } from "@/lib/servidor/cobros-trabajador";
import { listarTrabajadoresConResumen } from "@/lib/servidor/trabajadores";
import { FormularioAcceso } from "./formulario-acceso";
import { FormularioTrabajador } from "./formulario-trabajador";
import estilos from "./trabajadores.module.css";

export const metadata = { title: "Trabajadores" };

function Cifra({ nombre, valor, ayuda }: { nombre: string; valor: number; ayuda?: string }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>
        <span className="cifra">{formatearPesos(valor)}</span>
        {ayuda && <small>{ayuda}</small>}
      </dd>
    </div>
  );
}

/** Lee algo que no es indispensable; si falla, devuelve null y la pantalla sigue (queda en el registro). */
async function opcional<T>(leer: () => Promise<T>, que: string): Promise<T | null> {
  try {
    return await leer();
  } catch (e) {
    unstable_rethrow(e);
    console.error(`Trabajadores: no se pudo leer ${que}`, e instanceof Error ? e.message : e);
    return null;
  }
}

async function Trabajadores() {
  const [trabajadores, accesos, cuadres] = await Promise.all([
    listarTrabajadoresConResumen(),
    opcional(listarAccesos, "los accesos"),
    opcional(leerCuadres, "el cuadre de los pagos"),
  ]);
  if (trabajadores.length === 0) {
    return (
      <p className={`panel ${estilos.vacio}`}>
        Todavía no tienes trabajadores. Crea el primero con su nombre y teléfono.
      </p>
    );
  }
  return (
    <ul className={estilos.lista}>
      {trabajadores.map((t) => {
        const r = t.resumen;
        const cuadre = cuadres?.get(t.id);
        return (
          <li key={t.id} className={`panel ${estilos.tarjeta}`}>
            <div className={estilos.cabezaTarjeta}>
              <div className={estilos.persona}>
                <h2>{t.nombre}</h2>
                <span>
                  {r.prestamosActivos === 1
                    ? "1 préstamo activo"
                    : `${r.prestamosActivos} préstamos activos`}
                  {!t.activo && " · inactivo"}
                </span>
              </div>
              <a
                href={enlaceTelefono(t.telefono)}
                className={`boton boton-secundario ${estilos.llamar}`}
                aria-label={`Llamar a ${t.nombre}, ${formatearTelefono(t.telefono)}`}
              >
                <span className="cifra">{formatearTelefono(t.telefono)}</span>
              </a>
            </div>
            <dl className={estilos.cifras}>
              <Cifra
                nombre="Le deben sus clientes"
                valor={r.porCobrarClientes}
                ayuda="Cuotas completas, con el interés de los dos"
              />
              <Cifra
                nombre="Tu capital en la calle"
                valor={r.capitalEnCalle}
                ayuda="Lo que le prestaste y no ha vuelto"
              />
              <Cifra
                nombre="Tu ganancia"
                valor={r.gananciaDueno}
                ayuda={`${formatearPesos(r.gananciaDuenoCobrada)} ya cobrados`}
              />
              <Cifra
                nombre="Ganancia del trabajador"
                valor={r.gananciaTrabajador}
                ayuda={`${formatearPesos(r.gananciaTrabajadorCobrada)} ya cobrados`}
              />
            </dl>
            {cuadres === null ? (
              <p className={estilos.vacio}>No se pudo leer el cuadre de sus pagos.</p>
            ) : (
              cuadre && (
                <section className={estilos.cuadre} aria-label={`Pagos que registró ${t.nombre}`}>
                  <h3>Pagos que registró</h3>
                  <CifrasCuadre cuadre={cuadre} vista="dueno" />
                </section>
              )
            )}
            {accesos === null ? (
              <p className={estilos.vacio}>No se pudo leer su acceso. Recarga la página.</p>
            ) : (
              (t.activo || accesos.has(t.id)) && (
                <FormularioAcceso
                  trabajadorId={t.id}
                  nombre={t.nombre}
                  correo={accesos.get(t.id) ?? null}
                />
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function PaginaTrabajadores() {
  return (
    <main className="contenido">
      <EncabezadoModulo titulo="Trabajadores">
        Lo que lleva cada uno, lo que te deja y su acceso a la app.
      </EncabezadoModulo>
      <div className={estilos.rejilla}>
        <div className={estilos.columna}>
          <Suspense fallback={<p className="panel">Cargando trabajadores…</p>}>
            <Trabajadores />
          </Suspense>
        </div>
        <div className={estilos.columna}>
          <FormularioTrabajador />
        </div>
      </div>
    </main>
  );
}
