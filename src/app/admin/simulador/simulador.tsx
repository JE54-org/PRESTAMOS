"use client";

import { useEffect, useState } from "react";
import { Billete } from "@/components/billete";
import { Composicion } from "@/components/composicion";
import {
  calcularPrestamo,
  calendarioCuotas,
  ErrorPrestamo,
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  leerTasa,
  PASO_PLAZO,
  PLAZO_MAXIMO,
  plazoSirve,
  TASA_POR_DEFECTO,
  textoPlazo,
  type Frecuencia,
} from "@/lib/prestamo";
import { conSaldo, cuotasPorMesTexto, formatearFecha, resumenTexto } from "@/lib/resumen";
import estilos from "./simulador.module.css";

const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "Semanal",
  quincenal: "Quincenal",
  mensual: "Mensual",
};

const MONTOS_RAPIDOS = [300_000, 500_000, 1_000_000, 2_000_000];

const INICIAL = {
  monto: "1.000.000",
  meses: 3,
  frecuencia: "semanal" as Frecuencia,
};

const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

const FECHA_CORTA = new Intl.DateTimeFormat("es-CO", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const FECHA_CON_ANIO = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function calcular(
  monto: string,
  meses: number,
  frecuencia: Frecuencia,
  tasa: string,
  desde: string,
) {
  try {
    const datos = { capital: leerPesos(monto), meses, frecuencia, tasa: leerTasa(tasa) };
    const calculo = calcularPrestamo(datos);
    const cuotas = desde ? conSaldo(calendarioCuotas(datos, desde)) : [];
    return { datos, calculo, cuotas, error: null };
  } catch (e) {
    if (e instanceof ErrorPrestamo) {
      return { datos: null, calculo: null, cuotas: [], error: e.message };
    }
    throw e;
  }
}

/**
 * `tasaInicial`: la tasa mensual con la que arranca (centésimas de punto); por defecto el 10 % del
 * dueño. El área del trabajador lo abre con la tasa de sus clientes (20 %).
 */
export default function Simulador({ tasaInicial = TASA_POR_DEFECTO }: { tasaInicial?: number }) {
  const tasaDeInicio = String(tasaInicial / 100);
  const [monto, setMonto] = useState(INICIAL.monto);
  const [meses, setMeses] = useState(INICIAL.meses);
  const [frecuencia, setFrecuencia] = useState<Frecuencia>(INICIAL.frecuencia);
  const [tasa, setTasa] = useState(tasaDeInicio);
  const [desde, setDesde] = useState("");
  const [copiado, setCopiado] = useState<"" | "ok" | "error">("");

  // La fecha de hoy se toma en el navegador: con cacheComponents, leer la hora durante el
  // prerender no está permitido (node_modules/next/dist/docs/messages/next-prerender-current-time-client.md).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setDesde((actual) => actual || fechaEnColombia(new Date()));
  }, []);

  const { datos, calculo, cuotas, error } = calcular(monto, meses, frecuencia, tasa, desde);
  const textoResumen =
    calculo && datos
      ? resumenTexto(calculo, datos.meses, datos.frecuencia, datos.tasa, cuotas)
      : "";
  const [copiadoDe, setCopiadoDe] = useState("");
  const avisoCopiado = copiado !== "" && copiadoDe === textoResumen ? copiado : "";
  const primera = cuotas[0];
  const ultima = cuotas[cuotas.length - 1];

  function formatearMonto() {
    try {
      setMonto(MILES.format(leerPesos(monto)));
    } catch {
      // Se deja como está: el aviso de error ya explica qué corregir.
    }
  }

  // Con cuota mensual no hay medios meses (T-29): 1,5 pasa a 2 (aquí nada se guarda; el plazo
  // nuevo queda a la vista en la etiqueta).
  function elegirFrecuencia(f: Frecuencia) {
    setFrecuencia(f);
    if (!plazoSirve(meses, f)) setMeses(Math.ceil(meses));
  }

  function restablecer() {
    setMonto(INICIAL.monto);
    setMeses(INICIAL.meses);
    setFrecuencia(INICIAL.frecuencia);
    setTasa(tasaDeInicio);
    setDesde(fechaEnColombia(new Date()));
    setCopiado("");
  }

  async function copiar() {
    if (!calculo || !datos) return;
    try {
      await navigator.clipboard.writeText(textoResumen);
      setCopiadoDe(textoResumen);
      setCopiado("ok");
    } catch {
      setCopiadoDe(textoResumen);
      setCopiado("error");
    }
  }

  return (
    <div className={estilos.simulador}>
      <Billete etiqueta="Resultado" className={estilos.resultado}>
        <p className={estilos.etiqueta}>Total a pagar</p>
        {calculo ? (
          <>
            <p className={`cifra ${estilos.total}`} aria-live="polite">
              <span key={calculo.total} className="cifra-cambia">
                {formatearPesos(calculo.total)}
              </span>
            </p>
            <Composicion capital={calculo.capital} interes={calculo.interes} />
            <dl className={estilos.cifras}>
              <div>
                <dt>Cuota {NOMBRE_FRECUENCIA[frecuencia].toLowerCase()}</dt>
                <dd className="cifra">
                  <span key={calculo.valorCuota} className="cifra-cambia">
                    {formatearPesos(calculo.valorCuota)}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Número de cuotas</dt>
                <dd className="cifra">{calculo.numeroCuotas}</dd>
              </div>
              <div>
                <dt>Primera cuota</dt>
                <dd className="cifra">
                  {primera ? formatearFecha(primera.vence, FECHA_CON_ANIO) : "—"}
                </dd>
              </div>
              <div>
                <dt>Última cuota</dt>
                <dd className="cifra">
                  {formatearPesos(calculo.ultimaCuota)}
                  {ultima && <small>{formatearFecha(ultima.vence, FECHA_CON_ANIO)}</small>}
                </dd>
              </div>
            </dl>
            <p className={estilos.nota}>
              {cuotasPorMesTexto(frecuencia)} · interés simple sobre el capital · cuota redondeada a
              la centena
            </p>
            <div className={estilos.acciones}>
              <button type="button" className="boton" onClick={copiar}>
                Copiar resumen
              </button>
              <button type="button" className="boton boton-secundario" onClick={restablecer}>
                Restablecer
              </button>
              {avisoCopiado === "ok" && (
                <span role="status">Copiado. Ya puedes pegarlo en un mensaje.</span>
              )}
              {avisoCopiado === "error" && (
                <span role="status">No se pudo copiar desde este navegador.</span>
              )}
            </div>
          </>
        ) : (
          <>
            <p className={`cifra ${estilos.total} ${estilos.vacio}`}>—</p>
            <p className="aviso-error" role="alert">
              {error}
            </p>
          </>
        )}
      </Billete>

      <div className={estilos.columnaFormulario}>
        <div className={estilos.barraFija} aria-hidden="true">
          {calculo ? (
            <>
              <span>
                <small>Total</small>
                <b className="cifra">{formatearPesos(calculo.total)}</b>
              </span>
              <span>
                <small>{calculo.numeroCuotas} cuotas de</small>
                <b className="cifra">{formatearPesos(calculo.valorCuota)}</b>
              </span>
            </>
          ) : (
            <span>Revisa los datos</span>
          )}
        </div>

        <form className={`panel ${estilos.formulario}`} onSubmit={(e) => e.preventDefault()}>
          <div className="campo">
            <label htmlFor="monto">Monto a prestar</label>
            <div className={estilos.conPrefijo}>
              <span aria-hidden="true">$</span>
              <input
                id="monto"
                inputMode="numeric"
                autoComplete="off"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                onBlur={formatearMonto}
              />
            </div>
            <div className={estilos.rapidos} role="group" aria-label="Montos rápidos">
              {MONTOS_RAPIDOS.map((m) => (
                <button key={m} type="button" onClick={() => setMonto(MILES.format(m))}>
                  {m >= 1_000_000 ? `${m / 1_000_000} M` : `${m / 1000} mil`}
                </button>
              ))}
            </div>
          </div>

          <div className="campo">
            <label htmlFor="meses" className={estilos.etiquetaValor}>
              Plazo
              <b className="cifra">{textoPlazo(meses)}</b>
            </label>
            <input
              id="meses"
              type="range"
              className={estilos.rango}
              min={1}
              max={PLAZO_MAXIMO}
              step={frecuencia === "mensual" ? 1 : PASO_PLAZO}
              value={meses}
              onChange={(e) => setMeses(Number(e.target.value))}
              style={
                {
                  "--avance": `${((meses - 1) / (PLAZO_MAXIMO - 1)) * 100}%`,
                } as React.CSSProperties
              }
            />
            <div className={estilos.marcas} aria-hidden="true">
              <span>1</span>
              <span>{PLAZO_MAXIMO / 2}</span>
              <span>{PLAZO_MAXIMO}</span>
            </div>
          </div>

          <fieldset className="campo">
            <legend>Frecuencia de pago</legend>
            <div className={estilos.segmentos}>
              {FRECUENCIAS.map((f) => (
                <label key={f} className={f === frecuencia ? estilos.segmentoActivo : undefined}>
                  <input
                    type="radio"
                    name="frecuencia"
                    value={f}
                    checked={f === frecuencia}
                    onChange={() => elegirFrecuencia(f)}
                  />
                  {NOMBRE_FRECUENCIA[f]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className={estilos.dosCampos}>
            <div className="campo">
              <label htmlFor="tasa">Interés mensual</label>
              <div className={estilos.conSufijo}>
                <input
                  id="tasa"
                  inputMode="decimal"
                  autoComplete="off"
                  value={tasa}
                  onChange={(e) => setTasa(e.target.value)}
                />
                <span aria-hidden="true">%</span>
              </div>
            </div>
            <div className="campo">
              <label htmlFor="desde">Desembolso</label>
              <input
                id="desde"
                type="date"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
              />
            </div>
          </div>
        </form>
      </div>

      {calculo && cuotas.length > 0 && (
        <section className={`libreta ${estilos.calendario}`} aria-labelledby="titulo-calendario">
          <h2 id="titulo-calendario">Calendario de pagos</h2>
          <div className="desplazable">
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Vence</th>
                  <th scope="col">Cuota</th>
                  <th scope="col">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {cuotas.map((c) => (
                  <tr key={c.numero}>
                    <td>{c.numero}</td>
                    <td>{formatearFecha(c.vence, FECHA_CORTA)}</td>
                    <td>{formatearPesos(c.valor)}</td>
                    <td>
                      <span className={estilos.saldo}>
                        {c.saldo === 0 ? "Pagado" : formatearPesos(c.saldo)}
                        <i
                          aria-hidden="true"
                          style={
                            {
                              "--saldo": `${(c.saldo / calculo.total) * 100}%`,
                            } as React.CSSProperties
                          }
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
