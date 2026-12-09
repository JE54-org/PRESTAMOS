import { Suspense } from "react";
import { enlaceTelefono, formatearTelefono } from "@/lib/cliente";
import { formatearPesos } from "@/lib/prestamo";
import { listarTrabajadoresConResumen } from "@/lib/servidor/trabajadores";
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

async function Trabajadores() {
  const trabajadores = await listarTrabajadoresConResumen();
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
          </li>
        );
      })}
    </ul>
  );
}

export default function PaginaTrabajadores() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Trabajadores</h1>
        <p>
          Tú les prestas a tu interés y ellos les cobran a sus clientes al suyo. Aquí ves lo que
          lleva cada uno y lo que te deja.
        </p>
      </header>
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
