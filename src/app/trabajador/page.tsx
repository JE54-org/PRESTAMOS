import Link from "next/link";
import { Suspense } from "react";
import { enlaceTelefono, formatearTelefono } from "@/lib/cliente";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import { leerCarteraDelTrabajador } from "@/lib/servidor/area-trabajador";
import estilos from "./trabajador.module.css";

export const metadata = { title: "Mis clientes" };

function Cifra({
  nombre,
  valor,
  ayuda,
  tono,
}: {
  nombre: string;
  valor: number;
  ayuda: string;
  tono?: "mora";
}) {
  return (
    <div data-tono={tono}>
      <dt>{nombre}</dt>
      <dd>
        <span className="cifra">{formatearPesos(valor)}</span>
        <small>{ayuda}</small>
      </dd>
    </div>
  );
}

async function Cartera() {
  const { hoy, cartera } = await leerCarteraDelTrabajador();
  const n = cartera.filas.length;
  return (
    <>
      <section className={estilos.franja} aria-labelledby="titulo-resumen">
        <h2 id="titulo-resumen" className="solo-lector">
          Resumen
        </h2>
        <dl className={estilos.cifras}>
          <Cifra
            nombre="Te deben"
            valor={cartera.porCobrar}
            ayuda={n === 1 ? "1 préstamo activo" : `${n} préstamos activos`}
          />
          <Cifra
            nombre="Vencido"
            valor={cartera.vencido}
            ayuda="Cuotas atrasadas sin pagar"
            tono={cartera.vencido > 0 ? "mora" : undefined}
          />
          <Cifra
            nombre="Tu ganancia"
            valor={cartera.ganancia}
            ayuda={`${formatearPesos(cartera.gananciaCobrada)} ya cobrados`}
          />
        </dl>
      </section>

      {n === 0 ? (
        <p className={`panel ${estilos.vacio}`}>
          Todavía no tienes préstamos activos. Cuando el dueño apruebe una{" "}
          <Link href="/trabajador/solicitudes">solicitud</Link>, el cliente aparece aquí.
        </p>
      ) : (
        <ul className={estilos.lista} aria-label="Tus préstamos">
          {cartera.filas.map((f) => (
            <li key={f.prestamoId} className={`panel ${estilos.fila}`}>
              <div className={estilos.persona}>
                <h3>{f.cliente.nombre}</h3>
                <span>{f.cliente.barrio}</span>
              </div>
              <dl className={estilos.datos}>
                <div>
                  <dt>Saldo</dt>
                  <dd className="cifra">{formatearPesos(f.saldo)}</dd>
                </div>
                <div>
                  <dt>{f.diasAtraso > 0 ? "En mora" : "Próxima cuota"}</dt>
                  <dd data-tono={f.diasAtraso > 0 ? "mora" : undefined}>
                    {f.diasAtraso > 0 ? (
                      <>
                        <span className="cifra">{formatearPesos(f.vencido)}</span>{" "}
                        <small>
                          {f.diasAtraso === 1 ? "1 día" : `${f.diasAtraso} días`} de atraso
                        </small>
                      </>
                    ) : f.proximaCuota ? (
                      <>
                        <span className="cifra">{formatearPesos(f.proximaCuota.pendiente)}</span>{" "}
                        <small>
                          {f.proximaCuota.vence === hoy ? "hoy" : fechaLarga(f.proximaCuota.vence)}
                        </small>
                      </>
                    ) : (
                      "Pagado"
                    )}
                  </dd>
                </div>
              </dl>
              <div className={estilos.acciones}>
                <a
                  href={enlaceTelefono(f.cliente.telefono)}
                  className="boton boton-secundario"
                  aria-label={`Llamar a ${f.cliente.nombre}, ${formatearTelefono(f.cliente.telefono)}`}
                >
                  Llamar
                </a>
                <Link
                  href={`/trabajador/renovar?prestamo=${f.prestamoId}`}
                  className="boton boton-secundario"
                  aria-label={`Pedir renovar el préstamo de ${f.cliente.nombre}`}
                >
                  Renovar
                </Link>
                <Link
                  href={`/trabajador/anular-pago?prestamo=${f.prestamoId}`}
                  className="boton boton-secundario"
                  aria-label={`Pedir anular un pago de ${f.cliente.nombre}`}
                >
                  Anular un pago
                </Link>
                {f.clienteId && (
                  <Link
                    href={`/trabajador/corregir-datos?cliente=${f.clienteId}`}
                    className="boton boton-secundario"
                    aria-label={`Pedir corregir los datos de ${f.cliente.nombre}`}
                  >
                    Corregir datos
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function PaginaTrabajador() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Mis clientes</h1>
        <p>Lo que te deben tus clientes, quién está atrasado y cuándo cobra cada uno.</p>
      </header>
      <Suspense fallback={<p className="panel">Cargando tus clientes…</p>}>
        <Cartera />
      </Suspense>
      <p className={`${estilos.atajo} ${estilos.atajos}`}>
        <Link href="/trabajador/pagos" className="boton">
          Registrar un pago
        </Link>
        <Link href="/trabajador/solicitudes" className="boton boton-secundario">
          Pedir un crédito
        </Link>
        <Link href="/trabajador/corregir-datos" className="boton boton-secundario">
          Corregir datos de un cliente
        </Link>
      </p>
    </main>
  );
}
