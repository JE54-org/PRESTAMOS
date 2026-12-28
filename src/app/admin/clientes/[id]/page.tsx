import Link from "next/link";
import { Suspense } from "react";
import { BotonWhatsApp } from "@/components/boton-whatsapp";
import { Volver } from "@/components/encabezado-modulo";
import { enlaceTelefono, formatearTelefono } from "@/lib/cliente";
import {
  saldoDelCliente,
  textoEstado,
  textoTrabajadorInactivo,
  type PrestamoDeFicha,
} from "@/lib/ficha-cliente";
import { formatearCedula } from "@/lib/ingreso";
import { formatearPesos, textoPlazo } from "@/lib/prestamo";
import { fechaLarga, NOMBRE_FRECUENCIA, textoTasa } from "@/lib/resumen";
import type { ParaEliminar } from "@/lib/eliminar-prestamo";
import { leerFichaCliente } from "@/lib/servidor/clientes";
import { leerParaEliminar } from "@/lib/servidor/eliminar-prestamo";
import { opcionesTrabajadores } from "@/lib/servidor/trabajadores";
import { CambiarDueno } from "./cambiar-dueno";
import { CreditosEliminables, EliminarCredito } from "./eliminar-credito";
import estilos from "./ficha.module.css";

export const metadata = { title: "Ficha del cliente" };

/** Color de la etiqueta de estado: pagado o anulado, en mora o al día. */
function tonoDe(p: PrestamoDeFicha): string | undefined {
  if (p.estado !== "activo") return estilos.cerrado;
  return p.vencido > 0 ? estilos.mora : estilos.alDia;
}

/** Un préstamo del cliente: su ciclo vigente, estado, próxima cuota y los atajos que aplican. */
function TarjetaPrestamo({
  p,
  nombre,
  eliminar,
}: {
  p: PrestamoDeFicha;
  nombre: string;
  eliminar: ParaEliminar | null;
}) {
  const titulo = `prestamo-${p.id}`;
  return (
    <li className={estilos.prestamo} aria-labelledby={titulo}>
      <div className={estilos.cabezaPrestamo}>
        <h3 id={titulo}>
          Préstamo de <span className="cifra">{formatearPesos(p.capital)}</span>
        </h3>
        <span className={`${estilos.estado} ${tonoDe(p) ?? ""}`}>{textoEstado(p)}</span>
      </div>
      <p className={estilos.condiciones}>
        {textoPlazo(p.meses)}, {NOMBRE_FRECUENCIA[p.frecuencia].toLowerCase()}, {textoTasa(p.tasa)}
        {p.ciclo > 1 && ` · renovado (ciclo ${p.ciclo})`}
        {p.trabajador && ` · de ${p.trabajador}`}
      </p>
      <dl className={estilos.cifras}>
        <div>
          <dt>{p.ciclo > 1 ? "Última renovación" : "Desembolso"}</dt>
          <dd>{fechaLarga(p.desembolso)}</dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd className="cifra">{formatearPesos(p.total)}</dd>
        </div>
        {p.estado !== "anulado" && (
          <div>
            <dt>Debe</dt>
            <dd className="cifra">{formatearPesos(p.saldo)}</dd>
          </div>
        )}
        {p.estado === "activo" && p.proxima && (
          <div>
            <dt>{p.vencido > 0 ? "Cuota vencida" : "Próxima cuota"}</dt>
            <dd>
              <span className="cifra">{formatearPesos(p.proxima.falta)}</span>
              <small>{fechaLarga(p.proxima.vence)}</small>
            </dd>
          </div>
        )}
        {p.vencido > 0 && (
          <div>
            <dt>Vencido</dt>
            <dd className={`cifra ${estilos.textoMora}`}>{formatearPesos(p.vencido)}</dd>
          </div>
        )}
      </dl>
      {(p.puedeAbonar || p.puedeRenovar) && (
        <div className={estilos.botones}>
          {p.puedeAbonar && (
            <Link
              href={`/admin/abonar?prestamo=${p.id}`}
              className="boton"
              aria-label={`Abonar al préstamo de ${formatearPesos(p.capital)} de ${nombre}`}
            >
              Abonar
            </Link>
          )}
          {p.puedeRenovar && (
            <Link
              href={`/admin/renovar?prestamo=${p.id}`}
              className="boton boton-secundario"
              aria-label={`Renovar el préstamo de ${formatearPesos(p.capital)} de ${nombre}`}
            >
              Renovar
            </Link>
          )}
        </div>
      )}
      <EliminarCredito
        prestamoId={p.id}
        capital={p.capital}
        cliente={nombre}
        trabajador={p.trabajador}
        datos={eliminar}
      />
    </li>
  );
}

async function Ficha({ parametros }: { parametros: PageProps<"/admin/clientes/[id]">["params"] }) {
  const { id } = await parametros;
  const [{ ficha }, trabajadores] = await Promise.all([
    leerFichaCliente(id),
    opcionesTrabajadores(),
  ]);
  if (!ficha) {
    return (
      <div className={`panel ${estilos.vacio}`}>
        <h1>Cliente no encontrado</h1>
        <p>No se encontró ese cliente. Búscalo en la lista.</p>
        <Link href="/admin/clientes" className="boton">
          Ver clientes
        </Link>
      </div>
    );
  }

  const eliminables = await leerParaEliminar(ficha.prestamos.map((p) => p.id));
  const { trabajador } = ficha;
  const debe = saldoDelCliente(ficha.prestamos);
  const activos = ficha.prestamos.filter((p) => p.estado === "activo").length;
  const bloqueado = trabajador !== null && !trabajador.activo;

  return (
    <div className={estilos.ficha}>
      <section className={`panel ${estilos.datos}`} aria-labelledby="ficha-nombre">
        <h1 id="ficha-nombre">{ficha.nombre}</h1>
        <span className={estilos.dueno}>
          {trabajador
            ? `De ${trabajador.nombre}${trabajador.activo ? "" : " (inactivo)"}`
            : "Cliente tuyo"}
        </span>
        <dl className={estilos.listaDatos}>
          <div>
            <dt>Cédula</dt>
            <dd className="cifra">{formatearCedula(ficha.cedula)}</dd>
          </div>
          <div>
            <dt>Teléfono</dt>
            <dd className="cifra">{formatearTelefono(ficha.telefono)}</dd>
          </div>
          <div>
            <dt>Dirección</dt>
            <dd>{ficha.direccion}</dd>
          </div>
          <div>
            <dt>Barrio</dt>
            <dd>{ficha.barrio}</dd>
          </div>
          <div>
            <dt>Debe en total</dt>
            <dd className={`cifra ${estilos.debe}`}>{formatearPesos(debe)}</dd>
          </div>
        </dl>
        <div className={estilos.botones}>
          <a
            href={enlaceTelefono(ficha.telefono)}
            className="boton boton-secundario"
            aria-label={`Llamar a ${ficha.nombre}, ${formatearTelefono(ficha.telefono)}`}
          >
            Llamar
          </a>
          <BotonWhatsApp
            telefono={ficha.telefono}
            nombre={ficha.nombre}
            className="boton boton-secundario"
            conTexto
          />
          <Link
            href={`/admin/clientes/${ficha.id}/editar`}
            className="boton boton-secundario"
            aria-label={`Editar los datos de ${ficha.nombre}`}
          >
            Editar datos
          </Link>
          {!bloqueado && (
            <Link href={`/admin/clientes/${ficha.id}/nuevo-prestamo`} className="boton">
              Nuevo préstamo
            </Link>
          )}
        </div>
        {bloqueado && (
          <p className={estilos.nota}>
            {textoTrabajadorInactivo(trabajador.nombre)} <a href="#cambiar-dueno">Cambiar dueño</a>
          </p>
        )}
      </section>

      <section className={estilos.prestamos} aria-labelledby="ficha-prestamos">
        <CreditosEliminables>
          <h2 id="ficha-prestamos">
            Préstamos{" "}
            <small>
              {ficha.prestamos.length === 0
                ? ""
                : `${activos} ${activos === 1 ? "activo" : "activos"} de ${ficha.prestamos.length}`}
            </small>
          </h2>
          {ficha.prestamos.length === 0 ? (
            <p className="panel">Todavía no tiene préstamos.</p>
          ) : (
            <ul className={estilos.listaPrestamos}>
              {ficha.prestamos.map((p) => (
                <TarjetaPrestamo
                  key={p.id}
                  p={p}
                  nombre={ficha.nombre}
                  eliminar={eliminables?.[p.id] ?? null}
                />
              ))}
            </ul>
          )}
        </CreditosEliminables>
      </section>
      {/* La llave cambia con el dueño: tras guardar, el formulario vuelve a empezar. */}
      <CambiarDueno
        key={trabajador?.id ?? "dueno"}
        clienteId={ficha.id}
        cliente={ficha.nombre}
        dueno={trabajador}
        trabajadores={trabajadores}
      />
    </div>
  );
}

export default function PaginaFicha({ params }: PageProps<"/admin/clientes/[id]">) {
  return (
    <main className="contenido">
      <Volver pasos={[{ href: "/admin/clientes", nombre: "Clientes" }]} />
      <Suspense fallback={<p className="panel">Cargando el cliente…</p>}>
        <Ficha parametros={params} />
      </Suspense>
    </main>
  );
}
