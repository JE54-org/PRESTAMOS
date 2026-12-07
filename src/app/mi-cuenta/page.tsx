// Cuenta del cliente (R-07): solo lectura. Versión mínima de T-06; la vista completa llega en T-10.
import type { Metadata } from "next";
import { Suspense } from "react";
import { salir } from "@/app/acciones-ingreso";
import { Marca } from "@/components/marca";
import { resumirPrestamo } from "@/lib/cuenta-cliente";
import { formatearPesos, type Frecuencia } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import { cuentaDelCliente } from "@/lib/servidor/sesion";
import estilos from "./mi-cuenta.module.css";

export const metadata: Metadata = {
  title: "Mi cuenta",
};

const FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "Semanal",
  quincenal: "Quincenal",
  mensual: "Mensual",
};

async function Cuenta() {
  const cuenta = await cuentaDelCliente();
  return (
    <>
      <header className="encabezado-pagina">
        <h1>Hola, {cuenta.nombre}</h1>
        <p>Este es el estado de tus créditos. Si ves algo raro, comunícate con nosotros.</p>
      </header>

      {cuenta.prestamos.length === 0 ? (
        <p className="panel">No tienes créditos registrados.</p>
      ) : (
        <ul className={estilos.lista}>
          {cuenta.prestamos.map((p) => {
            const r = resumirPrestamo(p);
            return (
              <li key={p.id} className={`panel ${estilos.prestamo}`}>
                <div className={estilos.saldo}>
                  <span>Te falta pagar</span>
                  <strong className="cifra">{formatearPesos(r.saldo)}</strong>
                </div>
                <dl className={estilos.datos}>
                  <div>
                    <dt>Crédito</dt>
                    <dd className="cifra">{formatearPesos(p.total)}</dd>
                  </div>
                  <div>
                    <dt>Has pagado</dt>
                    <dd className="cifra">{formatearPesos(p.abonado)}</dd>
                  </div>
                  <div>
                    <dt>Cuotas</dt>
                    <dd>
                      {r.cuotasCubiertas} de {p.numeroCuotas} · {FRECUENCIA[p.frecuencia]}
                    </dd>
                  </div>
                  <div>
                    <dt>Próxima cuota</dt>
                    <dd>
                      {r.proxima ? (
                        <>
                          <span className="cifra">{formatearPesos(r.proxima.falta)}</span> el{" "}
                          {fechaLarga(r.proxima.vence)}
                        </>
                      ) : (
                        "Crédito pagado"
                      )}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function PaginaMiCuenta() {
  return (
    <>
      <header className={estilos.barra}>
        <div className={estilos.interior}>
          <Marca />
          <form action={salir}>
            <button type="submit" className={estilos.salir}>
              Salir
            </button>
          </form>
        </div>
      </header>
      <main className="contenido">
        <Suspense fallback={<p className="panel">Cargando tu cuenta…</p>}>
          <Cuenta />
        </Suspense>
      </main>
    </>
  );
}
