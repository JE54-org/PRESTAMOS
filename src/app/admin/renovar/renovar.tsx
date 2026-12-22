"use client";
// Pantalla de renovar (R-06, T-04): cuánto dinero nuevo se entrega, plazo, frecuencia y tasa;
// muestra la cuenta (debe + entregas = préstamo nuevo) y el cálculo del motor, pide confirmar y
// guarda. Debajo, deshacer la renovación del ciclo vigente mientras no tenga abonos.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import { MOTIVO_MAXIMO } from "@/lib/abono";
import {
  CAMPOS_RENOVACION,
  formularioInicial,
  validarRenovacion,
  type CampoRenovacion,
  type ErroresRenovacion,
  type FormularioRenovacion,
  type PrestamoParaRenovar,
} from "@/lib/renovacion";
import {
  avisoPlazo,
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  opcionesPlazo,
  textoPlazo,
} from "@/lib/prestamo";
import type { PrestamoNuevo } from "@/lib/nuevo-prestamo";
import { fechaLarga, NOMBRE_FRECUENCIA, textoCuotas, textoTasa } from "@/lib/resumen";
import {
  deshacerRenovacionAccion,
  renovarAccion,
  type EstadoDeshacer,
  type EstadoRenovacion,
} from "./acciones";
import estilos from "./renovar.module.css";

const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const INICIAL: EstadoRenovacion = { estado: "inicial" };
const INICIAL_DESHACER: EstadoDeshacer = { estado: "inicial" };

const idCampo = (campo: CampoRenovacion) => `renovar-${campo}`;

function Mensaje({
  campo,
  ayuda,
  error,
}: {
  campo: CampoRenovacion;
  ayuda?: string;
  error?: string;
}) {
  if (error) {
    return (
      <small id={`${idCampo(campo)}-error`} className={campos.error}>
        {error}
      </small>
    );
  }
  return ayuda ? (
    <small id={`${idCampo(campo)}-ayuda`} className={campos.ayuda}>
      {ayuda}
    </small>
  ) : null;
}

function describir(campo: CampoRenovacion, ayuda: string | undefined, error: string | undefined) {
  if (error) return `${idCampo(campo)}-error`;
  return ayuda ? `${idCampo(campo)}-ayuda` : undefined;
}

export function Renovar({ prestamo, hoy }: { prestamo: PrestamoParaRenovar; hoy: string }) {
  const [estado, accion, enviando] = useActionState(renovarAccion, INICIAL);
  const [valores, setValores] = useState<FormularioRenovacion>(() => formularioInicial(prestamo));
  // Lo revisado con la fecha del momento de revisar (la página pudo quedar abierta de un día a otro).
  const [revisado, setRevisado] = useState<PrestamoNuevo | null>(null);
  const revisando = revisado !== null;
  const [erroresLocales, setErroresLocales] = useState<ErroresRenovacion | null>(null);
  const aviso = useRef<HTMLHeadingElement>(null);

  // Si el préstamo cambia de ciclo (renovado o deshecho), el formulario vuelve a empezar con los
  // datos nuevos. El aviso de "renovado" sigue mientras el préstamo esté en ese ciclo.
  const [cicloVisto, setCicloVisto] = useState(prestamo.ciclo);
  const [deshecha, setDeshecha] = useState(false);
  if (prestamo.ciclo !== cicloVisto) {
    setDeshecha(prestamo.ciclo < cicloVisto);
    setCicloVisto(prestamo.ciclo);
    setValores(formularioInicial(prestamo));
    setRevisado(null);
    setErroresLocales(null);
  }
  const renovado = estado.estado === "renovado" && estado.ciclo === prestamo.ciclo ? estado : null;

  useEffect(() => {
    if (renovado) aviso.current?.focus();
  }, [renovado]);

  const c = prestamo.cliente;
  const trabajadorId = prestamo.trabajador?.id ?? null;
  const vista = validarRenovacion(valores, { saldo: prestamo.saldo, hoy, trabajadorId });
  const calculo = vista.ok ? vista.valor.prestamo : null;
  const errores: ErroresRenovacion =
    erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  // Con cuota mensual no hay medios meses (T-29): se avisa apenas se elige.
  const errorMeses = errores.meses ?? avisoPlazo(valores.meses, valores.frecuencia);

  let entregado = 0;
  try {
    entregado = leerPesos(valores.entregado);
  } catch {
    // Mal escrito: la cuenta muestra 0 mientras tanto (el error lo da validarRenovacion).
  }

  function cambiar(campo: CampoRenovacion, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    setErroresLocales(null);
  }

  function formatearEntregado() {
    if (entregado > 0) cambiar("entregado", MILES.format(entregado));
  }

  function revisar() {
    const r = validarRenovacion(valores, {
      saldo: prestamo.saldo,
      hoy: fechaEnColombia(new Date()),
      trabajadorId,
    });
    if (!r.ok) {
      setErroresLocales(r.errores);
      const primero = CAMPOS_RENOVACION.find((k) => r.errores[k]);
      if (primero) document.getElementById(idCampo(primero))?.focus();
      return;
    }
    setErroresLocales(null);
    setRevisado(r.valor.prestamo);
  }

  const ayudaEntregado = "El dinero que le das hoy. Se suma a lo que debe.";
  const ayudaTasaDueno = "Lo que te paga el trabajador; el resto del interés es de él.";
  const inactivo = prestamo.trabajador !== null && !prestamo.trabajador.activo;
  // T-24: el interés del trabajador que el cliente no ha pagado sigue siendo suyo en el préstamo nuevo.
  const pendienteTrabajador = prestamo.interesTrabajadorPendiente;
  const textoArrastre =
    prestamo.trabajador !== null && pendienteTrabajador > 0
      ? `Incluye ${formatearPesos(pendienteTrabajador)} del interés de ${prestamo.trabajador.nombre} que el cliente no ha pagado: pasa al préstamo nuevo y sigue siendo suyo.`
      : null;

  return (
    <>
      <Link
        href={`/admin/abonar?prestamo=${prestamo.id}`}
        className={`boton boton-secundario ${estilos.volver}`}
      >
        ← Volver a abonar
      </Link>

      {deshecha && (
        <p role="status" className={estilos.aviso}>
          Renovación deshecha: el préstamo volvió a como estaba.
        </p>
      )}

      <section className={`panel ${estilos.ficha}`} aria-labelledby="renovar-cliente">
        <h2 id="renovar-cliente">{c.nombre}</h2>
        <p className={estilos.dato}>
          {c.barrio} · C.C. <span className="cifra">{c.cedula}</span>
          {prestamo.trabajador && ` · De ${prestamo.trabajador.nombre}`}
        </p>
        <dl className={estilos.cifras}>
          <div>
            <dt>Debe hoy</dt>
            <dd className="cifra">{formatearPesos(prestamo.saldo)}</dd>
          </div>
          <div>
            <dt>Préstamo de ahora</dt>
            <dd>
              {textoPlazo(prestamo.meses)}, {NOMBRE_FRECUENCIA[prestamo.frecuencia].toLowerCase()},{" "}
              {textoTasa(prestamo.tasa)}
            </dd>
          </div>
          <div>
            <dt>Desde</dt>
            <dd>{fechaLarga(prestamo.desembolso)}</dd>
          </div>
        </dl>
      </section>

      {renovado ? (
        <section className={`panel ${estilos.listo}`} aria-labelledby="renovado-titulo">
          <h2 id="renovado-titulo" ref={aviso} tabIndex={-1}>
            Préstamo renovado
          </h2>
          <p>
            Desde hoy {c.nombre} tiene un préstamo de{" "}
            <b className="cifra">{formatearPesos(renovado.capital)}</b> y debe{" "}
            <b className="cifra">{formatearPesos(renovado.total)}</b>.
          </p>
          <div className={estilos.botones}>
            <Link href={`/admin/abonar?prestamo=${prestamo.id}`} className="boton">
              Ver el préstamo
            </Link>
            <Link href="/admin" className="boton boton-secundario">
              Ir al inicio
            </Link>
          </div>
        </section>
      ) : inactivo ? (
        <p className="panel">
          {prestamo.trabajador?.nombre} no está activo: sus préstamos no se renuevan.
        </p>
      ) : (
        <form
          action={accion}
          noValidate
          className={`panel ${estilos.formulario} ${campos.formulario}`}
        >
          <input type="hidden" name="prestamo" value={prestamo.id} />
          <input type="hidden" name="saldo" value={prestamo.saldo} />
          {CAMPOS_RENOVACION.map((campo) => (
            <input key={campo} type="hidden" name={campo} value={valores[campo]} />
          ))}

          {!revisando ? (
            <>
              <div className="campo">
                <label htmlFor={idCampo("entregado")}>¿Cuánto dinero nuevo le entregas?</label>
                <div className={campos.conPrefijo}>
                  <span aria-hidden="true">$</span>
                  <input
                    id={idCampo("entregado")}
                    inputMode="numeric"
                    autoComplete="off"
                    value={valores.entregado}
                    onChange={(e) => cambiar("entregado", e.target.value)}
                    onBlur={formatearEntregado}
                    aria-invalid={errores.entregado ? true : undefined}
                    aria-describedby={describir("entregado", ayudaEntregado, errores.entregado)}
                  />
                </div>
                <Mensaje campo="entregado" ayuda={ayudaEntregado} error={errores.entregado} />
              </div>

              <div className={estilos.cuenta} aria-live="polite">
                <p>
                  <small>Debe</small>
                  <span className="cifra">{formatearPesos(prestamo.saldo)}</span>
                </p>
                <p>
                  <small>+ Le entregas</small>
                  <span className="cifra">{formatearPesos(entregado)}</span>
                </p>
                <p className={estilos.resultado}>
                  <small>= Préstamo nuevo</small>
                  <b className="cifra">{formatearPesos(prestamo.saldo + entregado)}</b>
                </p>
              </div>

              <div className="campo">
                <label htmlFor={idCampo("meses")}>Plazo</label>
                <select
                  id={idCampo("meses")}
                  className={campos.selector}
                  value={valores.meses}
                  onChange={(e) => cambiar("meses", e.target.value)}
                  aria-invalid={errorMeses ? true : undefined}
                  aria-describedby={describir("meses", undefined, errorMeses)}
                >
                  {opcionesPlazo(valores.frecuencia, valores.meses).map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.texto}
                    </option>
                  ))}
                </select>
                <Mensaje campo="meses" error={errorMeses} />
              </div>

              <fieldset
                className="campo"
                aria-describedby={describir("frecuencia", undefined, errores.frecuencia)}
              >
                <legend>Frecuencia de pago</legend>
                <div className={campos.segmentos}>
                  {FRECUENCIAS.map((f, i) => (
                    <label
                      key={f}
                      className={f === valores.frecuencia ? campos.segmentoActivo : undefined}
                    >
                      <input
                        id={i === 0 ? idCampo("frecuencia") : undefined}
                        type="radio"
                        name="frecuencia-elegida"
                        value={f}
                        checked={f === valores.frecuencia}
                        onChange={() => cambiar("frecuencia", f)}
                      />
                      {NOMBRE_FRECUENCIA[f]}
                    </label>
                  ))}
                </div>
                <Mensaje campo="frecuencia" error={errores.frecuencia} />
              </fieldset>

              <div className="campo">
                <label htmlFor={idCampo("tasa")}>
                  {trabajadorId ? "Interés mensual del cliente" : "Interés mensual"}
                </label>
                <div className={campos.conSufijo}>
                  <input
                    id={idCampo("tasa")}
                    inputMode="decimal"
                    autoComplete="off"
                    value={valores.tasa}
                    onChange={(e) => cambiar("tasa", e.target.value)}
                    aria-invalid={errores.tasa ? true : undefined}
                    aria-describedby={describir("tasa", undefined, errores.tasa)}
                  />
                  <span aria-hidden="true">%</span>
                </div>
                <Mensaje campo="tasa" error={errores.tasa} />
              </div>

              {trabajadorId && (
                <div className="campo">
                  <label htmlFor={idCampo("tasaDueno")}>Tu interés mensual</label>
                  <div className={campos.conSufijo}>
                    <input
                      id={idCampo("tasaDueno")}
                      inputMode="decimal"
                      autoComplete="off"
                      value={valores.tasaDueno}
                      onChange={(e) => cambiar("tasaDueno", e.target.value)}
                      aria-invalid={errores.tasaDueno ? true : undefined}
                      aria-describedby={describir("tasaDueno", ayudaTasaDueno, errores.tasaDueno)}
                    />
                    <span aria-hidden="true">%</span>
                  </div>
                  <Mensaje campo="tasaDueno" ayuda={ayudaTasaDueno} error={errores.tasaDueno} />
                </div>
              )}

              <div className={estilos.vistaPrevia} aria-live="polite">
                {calculo ? (
                  <>
                    <p>
                      <small>Total a pagar</small>
                      <b className="cifra">{formatearPesos(calculo.calculo.total)}</b>
                    </p>
                    <p>
                      <small>
                        {textoCuotas(calculo.calculo.numeroCuotas, calculo.datos.frecuencia)}
                      </small>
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
                          {formatearPesos(
                            calculo.calculo.interes - calculo.interesDueno + pendienteTrabajador,
                          )}
                        </b>
                      </p>
                    )}
                    {textoArrastre && <p className={estilos.nota}>{textoArrastre}</p>}
                  </>
                ) : (
                  <p className={campos.ayuda}>
                    Escribe cuánto le entregas para ver el total y el valor de las cuotas.
                  </p>
                )}
              </div>

              {mensaje && (
                <p className="aviso-error" role="alert">
                  {mensaje}
                </p>
              )}
              <button type="button" className="boton" onClick={revisar}>
                Revisar renovación
              </button>
            </>
          ) : (
            revisado && (
              <>
                <p className={estilos.confirmar}>
                  Hoy le entregas <b className="cifra">{formatearPesos(entregado)}</b> a {c.nombre}.
                  Con lo que debe, queda un préstamo de{" "}
                  <b className="cifra">{formatearPesos(revisado.calculo.capital)}</b> y paga{" "}
                  <b className="cifra">{formatearPesos(revisado.calculo.total)}</b> en{" "}
                  {textoCuotas(revisado.calculo.numeroCuotas, revisado.datos.frecuencia)}{" "}
                  <b className="cifra">{formatearPesos(revisado.calculo.valorCuota)}</b>, desde el{" "}
                  {fechaLarga(revisado.cuotas[0].vence)}.{textoArrastre && ` ${textoArrastre}`}
                </p>
                <div className={estilos.botones}>
                  <button type="submit" className="boton" disabled={enviando}>
                    {enviando ? "Guardando…" : "Confirmar renovación"}
                  </button>
                  <button
                    type="button"
                    className="boton boton-secundario"
                    disabled={enviando}
                    onClick={() => setRevisado(null)}
                  >
                    Corregir
                  </button>
                </div>
              </>
            )
          )}
        </form>
      )}

      {prestamo.deshacer && <Deshacer prestamoId={prestamo.id} {...prestamo.deshacer} />}
    </>
  );
}

function Deshacer({
  prestamoId,
  fecha,
  entregado,
  saldoAnterior,
}: {
  prestamoId: string;
  fecha: string;
  entregado: number;
  saldoAnterior: number;
}) {
  const [estado, accion, enviando] = useActionState(deshacerRenovacionAccion, INICIAL_DESHACER);
  return (
    <section className={estilos.deshacer} aria-labelledby="deshacer-titulo">
      <h2 id="deshacer-titulo">Última renovación</h2>
      <p className={estilos.dato}>
        El {fechaLarga(fecha)} le entregaste{" "}
        <span className="cifra">{formatearPesos(entregado)}</span> cuando debía{" "}
        <span className="cifra">{formatearPesos(saldoAnterior)}</span>.
      </p>
      <details>
        <summary>Deshacer la renovación</summary>
        <form action={accion} className={campos.formulario}>
          <input type="hidden" name="prestamo" value={prestamoId} />
          <p className={estilos.dato}>
            El préstamo vuelve a como estaba y el dinero entregado regresa a la caja. Solo se puede
            mientras la renovación no tenga abonos.
          </p>
          <div className="campo">
            <label htmlFor="deshacer-motivo">¿Por qué la deshaces?</label>
            <input
              id="deshacer-motivo"
              name="motivo"
              autoComplete="off"
              required
              minLength={3}
              maxLength={MOTIVO_MAXIMO}
              placeholder="Ej.: me equivoqué de cliente"
            />
          </div>
          {estado.estado === "error" && (
            <p className="aviso-error" role="alert">
              {estado.mensaje}
            </p>
          )}
          <button type="submit" className="boton boton-secundario" disabled={enviando}>
            {enviando ? "Deshaciendo…" : "Deshacer la renovación"}
          </button>
        </form>
      </details>
    </section>
  );
}
