"use client";

import { useEffect, useState } from "react";
import {
  calcularPrestamo,
  calendarioCuotas,
  CUOTAS_POR_MES,
  ErrorPrestamo,
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  leerTasa,
  PLAZO_MAXIMO,
  TASA_POR_DEFECTO,
  type Frecuencia,
} from "@/lib/prestamo";
import estilos from "./simulador.module.css";

const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "Semanal",
  quincenal: "Quincenal",
  mensual: "Mensual",
};

const FORMATO_FECHA = new Intl.DateTimeFormat("es-CO", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function mostrarFecha(iso: string): string {
  return FORMATO_FECHA.format(new Date(`${iso}T00:00:00Z`));
}

function calcular(
  monto: string,
  meses: string,
  frecuencia: Frecuencia,
  tasa: string,
  fecha: string,
) {
  try {
    const datos = {
      capital: leerPesos(monto),
      meses: Number(meses),
      frecuencia,
      tasa: leerTasa(tasa),
    };
    const calculo = calcularPrestamo(datos);
    const cuotas = fecha ? calendarioCuotas(datos, fecha) : [];
    return { calculo, cuotas, error: null };
  } catch (e) {
    if (e instanceof ErrorPrestamo) return { calculo: null, cuotas: [], error: e.message };
    throw e;
  }
}

export default function Simulador() {
  const [monto, setMonto] = useState("1.000.000");
  const [meses, setMeses] = useState("3");
  const [frecuencia, setFrecuencia] = useState<Frecuencia>("semanal");
  const [tasa, setTasa] = useState(String(TASA_POR_DEFECTO / 100));
  const [fecha, setFecha] = useState("");

  // La fecha de hoy se toma en el navegador: con cacheComponents, leer la hora durante el
  // prerender no está permitido (node_modules/next/dist/docs/messages/next-prerender-current-time-client.md).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setFecha((actual) => actual || fechaEnColombia(new Date()));
  }, []);

  const { calculo, cuotas, error } = calcular(monto, meses, frecuencia, tasa, fecha);

  return (
    <>
      <form className={estilos.formulario} onSubmit={(e) => e.preventDefault()}>
        <label>
          Monto a prestar
          <input
            inputMode="numeric"
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="1.000.000"
          />
        </label>

        <label>
          Plazo en meses
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={PLAZO_MAXIMO}
            step={1}
            value={meses}
            onChange={(e) => setMeses(e.target.value)}
          />
        </label>

        <fieldset className={estilos.frecuencias}>
          <legend>Frecuencia de pago</legend>
          {FRECUENCIAS.map((f) => (
            <label key={f} className={f === frecuencia ? estilos.activa : undefined}>
              <input
                type="radio"
                name="frecuencia"
                value={f}
                checked={f === frecuencia}
                onChange={() => setFrecuencia(f)}
              />
              {NOMBRE_FRECUENCIA[f]}
            </label>
          ))}
        </fieldset>

        <label>
          Interés mensual (%)
          <input inputMode="decimal" value={tasa} onChange={(e) => setTasa(e.target.value)} />
        </label>

        <label>
          Fecha de desembolso
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
      </form>

      {error && (
        <p className={estilos.error} role="alert">
          {error}
        </p>
      )}

      {calculo && (
        <section className={estilos.resumen} aria-live="polite">
          <div>
            <span>Total a pagar</span>
            <strong>{formatearPesos(calculo.total)}</strong>
          </div>
          <div>
            <span>Interés</span>
            <strong>{formatearPesos(calculo.interes)}</strong>
          </div>
          <div>
            <span>Cuotas</span>
            <strong>
              {calculo.numeroCuotas} × {formatearPesos(calculo.valorCuota)}
            </strong>
          </div>
          {calculo.ultimaCuota !== calculo.valorCuota && (
            <div>
              <span>Última cuota</span>
              <strong>{formatearPesos(calculo.ultimaCuota)}</strong>
            </div>
          )}
          <p className={estilos.nota}>
            {CUOTAS_POR_MES[frecuencia]} cuota(s) por mes · interés simple sobre el capital · cuota
            redondeada a la centena
          </p>
        </section>
      )}

      {cuotas.length > 0 && (
        <table className={estilos.calendario}>
          <caption>Calendario de pagos</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Vence</th>
              <th scope="col">Valor</th>
            </tr>
          </thead>
          <tbody>
            {cuotas.map((c) => (
              <tr key={c.numero}>
                <td>{c.numero}</td>
                <td>{mostrarFecha(c.vence)}</td>
                <td>{formatearPesos(c.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
