"use client";
// Campos del préstamo y su resumen en vivo con el motor (R-02, R-03). Los usan el alta de cliente
// con préstamo (T-07b) y el préstamo nuevo de un cliente que ya existe (T-07d).

import { Suspense, use } from "react";
import campos from "@/components/campos.module.css";
import {
  desembolsoMasAntiguo,
  montoAlSalir,
  type CampoPrestamo,
  type ErroresPrestamo,
  type FormularioPrestamo,
  type ResultadoPrestamo,
  type ResumenPrestamoCreado,
} from "@/lib/nuevo-prestamo";
import { avisarFaltaDeCaja, type CajaParaPrestar } from "@/lib/caja";
import { avisoPlazo, formatearPesos, FRECUENCIAS, opcionesPlazo } from "@/lib/prestamo";
import { fechaLarga, NOMBRE_FRECUENCIA, textoCuotas } from "@/lib/resumen";
import estilos from "./clientes.module.css";

/** Id de cada campo del préstamo (el foco va al primero con error). */
export const idCampoPrestamo = (campo: CampoPrestamo) => `prestamo-${campo}`;

/** Ayuda y error de un campo, enlazados con aria-describedby. */
export function Mensajes({ id, ayuda, error }: { id: string; ayuda?: string; error?: string }) {
  return (
    <>
      {ayuda && (
        <small id={`${id}-ayuda`} className={campos.ayuda}>
          {ayuda}
        </small>
      )}
      {error && (
        <small id={`${id}-error`} className={campos.error}>
          {error}
        </small>
      )}
    </>
  );
}

export function describir(id: string, ayuda: string | undefined, error: string | undefined) {
  return [ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

/**
 * Aviso (sin bloquear) si el préstamo es mayor que lo disponible en la caja (R-14). Si la caja no
 * se pudo leer (`null`), todavía no tiene ingresos o el desembolso es de antes de que abriera (un
 * préstamo del cuaderno: capital previo, T-27), no se muestra nada (`avisarFaltaDeCaja`).
 */
function AvisoCaja({
  caja,
  capital,
  desembolso,
}: {
  caja: Promise<CajaParaPrestar | null>;
  capital: number;
  desembolso: string;
}) {
  const leida = use(caja);
  if (leida === null || !avisarFaltaDeCaja(leida, capital, desembolso)) return null;
  const enCaja = leida.disponible;
  return (
    <p className={`${estilos.avisoCaja} ${estilos.ancho}`} role="status">
      {enCaja < 0 ? (
        <>
          La caja está en negativo (<b className="cifra">{formatearPesos(enCaja)}</b>): ya se prestó
          más de lo registrado.
        </>
      ) : (
        <>
          En la caja hay <b className="cifra">{formatearPesos(enCaja)}</b> disponibles y este
          préstamo es de <b className="cifra">{formatearPesos(capital)}</b>.
        </>
      )}{" "}
      Puedes guardarlo igual; recuerda registrar en la caja el dinero que pusiste.
    </p>
  );
}

/**
 * El bloque "Préstamo": monto, plazo, frecuencia, tasa (y la tuya si es de un trabajador),
 * desembolso (hoy o antes, nunca después) y el resumen del motor. `vista` es la validación de los
 * valores de ahora (null mientras no se conoce la fecha de hoy).
 */
export function CamposPrestamo({
  valores,
  errores,
  hoy,
  vista,
  caja,
  alCambiar,
  alFormatear,
}: {
  valores: Required<FormularioPrestamo>;
  errores: ErroresPrestamo;
  hoy: string;
  vista: ResultadoPrestamo | null;
  caja: Promise<CajaParaPrestar | null>;
  /** Lo que escribe la persona: cuenta como corrección del campo. */
  alCambiar: (campo: CampoPrestamo, valor: string) => void;
  /** El monto formateado al salir del campo: solo cambia el valor, no borra su error. */
  alFormatear: (monto: string) => void;
}) {
  const calculo = vista?.ok ? vista.valor : null;
  const deTrabajador = valores.trabajador !== "";
  const idMonto = idCampoPrestamo("monto");
  const idMeses = idCampoPrestamo("meses");
  const idFrecuencia = idCampoPrestamo("frecuencia");
  const idTasa = idCampoPrestamo("tasa");
  const idTasaDueno = idCampoPrestamo("tasaDueno");
  const idDesembolso = idCampoPrestamo("desembolso");
  const ayudaTasaDueno = "Lo que te paga el trabajador; el resto del interés es de él.";
  const ayudaDesembolso = "Hoy o un día anterior, si el préstamo ya se había entregado.";
  // Con cuota mensual no hay medios meses (T-29): se avisa apenas se elige, sin esperar a guardar.
  const errorMeses = errores.meses ?? avisoPlazo(valores.meses, valores.frecuencia);

  // Al salir se ponen los puntos de miles con `alFormatear`, que no cuenta como corrección: el
  // error de un monto inválido sigue a la vista hasta que se cambie de verdad.
  function formatearMonto() {
    const formateado = montoAlSalir(valores.monto);
    if (formateado !== null) alFormatear(formateado);
  }

  return (
    <fieldset className={estilos.grupo}>
      <legend>Préstamo</legend>

      <div className="campo">
        <label htmlFor={idMonto}>Monto a prestar</label>
        <div className={campos.conPrefijo}>
          <span aria-hidden="true">$</span>
          <input
            id={idMonto}
            name="monto"
            inputMode="numeric"
            autoComplete="off"
            value={valores.monto}
            onChange={(e) => alCambiar("monto", e.target.value)}
            onBlur={formatearMonto}
            aria-invalid={errores.monto ? true : undefined}
            aria-describedby={describir(idMonto, undefined, errores.monto)}
          />
        </div>
        <Mensajes id={idMonto} error={errores.monto} />
      </div>

      <div className="campo">
        <label htmlFor={idMeses}>Plazo</label>
        <select
          id={idMeses}
          name="meses"
          className={campos.selector}
          value={valores.meses}
          onChange={(e) => alCambiar("meses", e.target.value)}
          aria-invalid={errorMeses ? true : undefined}
          aria-describedby={describir(idMeses, undefined, errorMeses)}
        >
          {opcionesPlazo(valores.frecuencia, valores.meses).map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.texto}
            </option>
          ))}
        </select>
        <Mensajes id={idMeses} error={errorMeses} />
      </div>

      <fieldset
        className={`campo ${estilos.ancho}`}
        aria-describedby={describir(idFrecuencia, undefined, errores.frecuencia)}
      >
        <legend>Frecuencia de pago</legend>
        <div className={campos.segmentos}>
          {FRECUENCIAS.map((f, i) => (
            <label key={f} className={f === valores.frecuencia ? campos.segmentoActivo : undefined}>
              <input
                id={i === 0 ? idFrecuencia : undefined}
                type="radio"
                name="frecuencia"
                value={f}
                checked={f === valores.frecuencia}
                onChange={() => alCambiar("frecuencia", f)}
              />
              {NOMBRE_FRECUENCIA[f]}
            </label>
          ))}
        </div>
        <Mensajes id={idFrecuencia} error={errores.frecuencia} />
      </fieldset>

      <div className="campo">
        <label htmlFor={idTasa}>
          {deTrabajador ? "Interés mensual del cliente" : "Interés mensual"}
        </label>
        <div className={campos.conSufijo}>
          <input
            id={idTasa}
            name="tasa"
            inputMode="decimal"
            autoComplete="off"
            value={valores.tasa}
            onChange={(e) => alCambiar("tasa", e.target.value)}
            aria-invalid={errores.tasa ? true : undefined}
            aria-describedby={describir(idTasa, undefined, errores.tasa)}
          />
          <span aria-hidden="true">%</span>
        </div>
        <Mensajes id={idTasa} error={errores.tasa} />
      </div>

      {deTrabajador && (
        <div className="campo">
          <label htmlFor={idTasaDueno}>Tu interés mensual</label>
          <div className={campos.conSufijo}>
            <input
              id={idTasaDueno}
              name="tasaDueno"
              inputMode="decimal"
              autoComplete="off"
              value={valores.tasaDueno}
              onChange={(e) => alCambiar("tasaDueno", e.target.value)}
              aria-invalid={errores.tasaDueno ? true : undefined}
              aria-describedby={describir(idTasaDueno, ayudaTasaDueno, errores.tasaDueno)}
            />
            <span aria-hidden="true">%</span>
          </div>
          <Mensajes id={idTasaDueno} ayuda={ayudaTasaDueno} error={errores.tasaDueno} />
        </div>
      )}

      <div className="campo">
        <label htmlFor={idDesembolso}>Desembolso</label>
        <input
          id={idDesembolso}
          name="desembolso"
          type="date"
          min={hoy ? desembolsoMasAntiguo(hoy) : undefined}
          max={hoy || undefined}
          value={valores.desembolso}
          onChange={(e) => alCambiar("desembolso", e.target.value)}
          aria-invalid={errores.desembolso ? true : undefined}
          aria-describedby={describir(idDesembolso, ayudaDesembolso, errores.desembolso)}
        />
        <Mensajes id={idDesembolso} ayuda={ayudaDesembolso} error={errores.desembolso} />
      </div>

      {calculo && (
        <Suspense fallback={null}>
          <AvisoCaja
            caja={caja}
            capital={calculo.calculo.capital}
            desembolso={calculo.desembolso}
          />
        </Suspense>
      )}

      <div className={`${estilos.vistaPrevia} ${estilos.ancho}`} aria-live="polite">
        {calculo ? (
          <>
            <p>
              <small>Total a pagar</small>
              <b className="cifra">{formatearPesos(calculo.calculo.total)}</b>
            </p>
            <p>
              <small>{textoCuotas(calculo.calculo.numeroCuotas, calculo.datos.frecuencia)}</small>
              <b className="cifra">{formatearPesos(calculo.calculo.valorCuota)}</b>
            </p>
            <p>
              <small>Primera cuota</small>
              <b>{fechaLarga(calculo.cuotas[0].vence)}</b>
            </p>
            {calculo.trabajadorId !== null && (
              <p>
                <small>Tu ganancia · del trabajador</small>
                <b className="cifra">
                  {formatearPesos(calculo.interesDueno)} ·{" "}
                  {formatearPesos(calculo.calculo.interes - calculo.interesDueno)}
                </b>
              </p>
            )}
          </>
        ) : (
          <p className={campos.ayuda}>
            {valores.monto.trim() === "" || !vista || vista.ok
              ? "Escribe el monto para ver el total y el valor de las cuotas."
              : `Revisa los datos del préstamo: ${Object.values(vista.errores)[0]}`}
          </p>
        )}
      </div>
    </fieldset>
  );
}

/** El resumen del préstamo recién registrado (alta de cliente y préstamo de un cliente). */
export function ResumenPrestamo({ resumen: r }: { resumen: ResumenPrestamoCreado }) {
  return (
    <dl className={estilos.resumen}>
      <div>
        <dt>Total a pagar</dt>
        <dd className="cifra">{formatearPesos(r.total)}</dd>
      </div>
      <div>
        <dt>{textoCuotas(r.numeroCuotas, r.frecuencia)}</dt>
        <dd>
          <span className="cifra">{formatearPesos(r.valorCuota)}</span>
          {r.ultimaCuota !== r.valorCuota && (
            <small>la última de {formatearPesos(r.ultimaCuota)}</small>
          )}
        </dd>
      </div>
      <div>
        <dt>Primera cuota</dt>
        <dd>{fechaLarga(r.primeraCuota)}</dd>
      </div>
      {r.reparto && (
        <div>
          <dt>Tu ganancia</dt>
          <dd>
            <span className="cifra">{formatearPesos(r.reparto.interesDueno)}</span>
            <small>y {formatearPesos(r.reparto.interesTrabajador)} para el trabajador</small>
          </dd>
        </div>
      )}
    </dl>
  );
}
