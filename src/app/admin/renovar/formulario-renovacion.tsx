"use client";
// Formulario de una renovación (R-06, T-04, T-31): lo entregado, la fecha, el plazo, la frecuencia y
// las tasas, con la cuenta (debe + entregas = préstamo nuevo), el cálculo del motor y un paso de
// revisar y confirmar. Sirve para renovar y para corregir la última renovación (`ultima`).
import { Suspense, use, useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import type { CajaParaPrestar } from "@/lib/caja";
import type { PrestamoNuevo } from "@/lib/nuevo-prestamo";
import {
  avisoPlazo,
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  opcionesPlazo,
} from "@/lib/prestamo";
import {
  CAMPOS_RENOVACION,
  efectoEnCaja,
  errorFechaRenovacion,
  formularioCorreccion,
  formularioInicial,
  validarRenovacion,
  type CampoRenovacion,
  type ErroresRenovacion,
  type FormularioRenovacion,
  type PrestamoParaRenovar,
  type UltimaRenovacion,
} from "@/lib/renovacion";
import { fechaLarga, NOMBRE_FRECUENCIA, textoCuotas } from "@/lib/resumen";
import { corregirRenovacionAccion, renovarAccion, type EstadoRenovacion } from "./acciones";
import estilos from "./renovar.module.css";

const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

/** Una renovación recién guardada (nueva o corregida). */
export type RenovacionGuardada = Extract<EstadoRenovacion, { ciclo: number }>;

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

/**
 * Aviso (sin bloquear) de lo que una fecha pasada le hace a la caja. Si la caja no se pudo leer
 * (`null`) no se sabe si ya estaba abierta ese día, y el texto lo dice así.
 */
function AvisoCaja({
  caja,
  fecha,
  guardada,
  hoy,
}: {
  caja: Promise<Pick<CajaParaPrestar, "inicio"> | null>;
  fecha: string;
  guardada?: string;
  hoy: string;
}) {
  const leida = use(caja);
  // Sin leer la caja se toma como abierta desde siempre ("") y se avisa con "si ya estaba abierta".
  const inicio = leida ? leida.inicio : "";
  const { cambiaDesde, fueraDeCaja } = efectoEnCaja({ fecha, guardada, hoy, inicio });
  if (cambiaDesde === null && !fueraDeCaja) return null;
  return (
    <p role="status" className={estilos.avisoCaja}>
      {fueraDeCaja &&
        (inicio === null
          ? "La caja todavía no tiene ingresos: este dinero no sale de ella."
          : `La caja empezó el ${fechaLarga(inicio)}, después de esta fecha: este dinero no sale de ella.`)}
      {fueraDeCaja && cambiaDesde && " "}
      {cambiaDesde &&
        `${leida ? "Pueden" : "Si la caja ya estaba abierta, pueden"} cambiar los cierres de caja que ya viste desde el ${fechaLarga(cambiaDesde)}.`}
    </p>
  );
}

export function FormularioRenovar({
  prestamo,
  hoy: hoyPagina,
  caja,
  ultima = null,
  alGuardar,
  alCancelar,
}: {
  prestamo: PrestamoParaRenovar;
  hoy: string;
  /** Cuándo abrió la caja, para el aviso; null si no se pudo leer. */
  caja: Promise<Pick<CajaParaPrestar, "inicio"> | null>;
  /** La renovación que se corrige; null para renovar. */
  ultima?: UltimaRenovacion | null;
  alGuardar: (guardada: RenovacionGuardada) => void;
  alCancelar?: () => void;
}) {
  // Al corregir, las cuentas y los límites son los del ciclo anterior.
  const saldo = ultima ? ultima.saldoAnterior : prestamo.saldo;
  const limite = ultima ? ultima.limite : prestamo.limite;
  const trabajadorId = prestamo.trabajador?.id ?? null;

  const [valores, setValores] = useState<FormularioRenovacion>(() =>
    ultima ? formularioCorreccion(prestamo, ultima) : formularioInicial(prestamo, hoyPagina),
  );
  // Se actualiza al revisar: la página pudo quedar abierta de un día a otro.
  const [hoy, setHoy] = useState(hoyPagina);
  const [revisado, setRevisado] = useState<PrestamoNuevo | null>(null);
  const revisando = revisado !== null;
  const [errores, setErrores] = useState<ErroresRenovacion>({});
  const [mensaje, setMensaje] = useState<string | undefined>();
  const titulo = useRef<HTMLHeadingElement>(null);

  const [, accion, enviando] = useActionState(async (_anterior: null, formulario: FormData) => {
    const r = await (ultima ? corregirRenovacionAccion : renovarAccion)(
      { estado: "inicial" },
      formulario,
    );
    if (r.estado === "error") {
      // Vuelve a los campos para que se vea qué corregir.
      setRevisado(null);
      setErrores(r.errores);
      setMensaje(r.mensaje);
    } else if (r.estado !== "inicial") {
      alGuardar(r);
    }
    return null;
  }, null);

  // El formulario de corregir aparece al tocar un botón que está más abajo: el foco sube a su título.
  useEffect(() => {
    titulo.current?.focus();
  }, []);

  const vista = validarRenovacion(valores, { saldo, hoy, limite, trabajadorId });
  const calculo = vista.ok ? vista.valor.prestamo : null;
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
    setErrores({});
    setMensaje(undefined);
  }

  function formatearEntregado() {
    const texto = MILES.format(entregado);
    // Sin cambios no se toca: `cambiar` borraría los errores que se están mostrando.
    if (entregado > 0 && texto !== valores.entregado) cambiar("entregado", texto);
  }

  function revisar() {
    const hoyAhora = fechaEnColombia(new Date());
    setHoy(hoyAhora);
    setMensaje(undefined);
    const r = validarRenovacion(valores, { saldo, hoy: hoyAhora, limite, trabajadorId });
    if (!r.ok) {
      setErrores(r.errores);
      setMensaje(r.errores.prestamo);
      const primero = CAMPOS_RENOVACION.find((k) => r.errores[k]);
      if (primero) document.getElementById(idCampo(primero))?.focus();
      return;
    }
    setErrores({});
    setRevisado(r.valor.prestamo);
  }

  // Con la fecha vacía mientras se escribe, los textos siguen hablando de hoy.
  const esHoy = valores.fecha === "" || valores.fecha === hoy;
  const ayudaEntregado = esHoy
    ? "El dinero que le das hoy. Se suma a lo que debe."
    : "El dinero que le diste ese día. Se suma a lo que debía.";
  const ayudaFecha = `El día en que le entregas el dinero: desde ${
    limite.motivo === "abono" ? "su último abono" : "el desembolso"
  } (${fechaLarga(limite.desde)}) hasta hoy.`;
  const ayudaTasaDueno = "Lo que te paga el trabajador; el resto del interés es de él.";
  // T-24: el interés del trabajador que el cliente no ha pagado sigue siendo suyo en el préstamo nuevo.
  const pendienteTrabajador = ultima
    ? ultima.interesTrabajadorArrastrado
    : prestamo.interesTrabajadorPendiente;
  const textoArrastre =
    prestamo.trabajador !== null && pendienteTrabajador > 0
      ? `Incluye ${formatearPesos(pendienteTrabajador)} del interés de ${prestamo.trabajador.nombre} que el cliente no ${ultima ? "había" : "ha"} pagado: pasa al préstamo nuevo y sigue siendo suyo.`
      : null;

  const avisoCaja = errorFechaRenovacion(valores.fecha, hoy, limite) === null && (
    <Suspense fallback={null}>
      <AvisoCaja caja={caja} fecha={valores.fecha} guardada={ultima?.fecha} hoy={hoy} />
    </Suspense>
  );

  return (
    <form
      action={accion}
      noValidate
      className={`panel ${estilos.formulario} ${campos.formulario}`}
      aria-labelledby={ultima ? "corregir-titulo" : undefined}
    >
      {ultima && (
        <h2 id="corregir-titulo" ref={titulo} tabIndex={-1}>
          Corregir la renovación del {fechaLarga(ultima.fecha)}
        </h2>
      )}
      <input type="hidden" name="prestamo" value={prestamo.id} />
      <input type="hidden" name="saldo" value={saldo} />
      {ultima && <input type="hidden" name="evento" value={ultima.eventoId} />}
      {CAMPOS_RENOVACION.map((campo) => (
        <input key={campo} type="hidden" name={campo} value={valores[campo]} />
      ))}

      {!revisando ? (
        <>
          <div className="campo">
            <label htmlFor={idCampo("entregado")}>
              {esHoy ? "¿Cuánto dinero nuevo le entregas?" : "¿Cuánto dinero nuevo le entregaste?"}
            </label>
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
              <small>{ultima ? "Debía" : "Debe"}</small>
              <span className="cifra">{formatearPesos(saldo)}</span>
            </p>
            <p>
              <small>{esHoy ? "+ Le entregas" : "+ Le entregaste"}</small>
              <span className="cifra">{formatearPesos(entregado)}</span>
            </p>
            <p className={estilos.resultado}>
              <small>= Préstamo nuevo</small>
              <b className="cifra">{formatearPesos(saldo + entregado)}</b>
            </p>
          </div>

          <div className="campo">
            <label htmlFor={idCampo("fecha")}>Fecha de la renovación</label>
            <input
              id={idCampo("fecha")}
              type="date"
              min={limite.desde}
              max={hoy}
              value={valores.fecha}
              onChange={(e) => cambiar("fecha", e.target.value)}
              aria-invalid={errores.fecha ? true : undefined}
              aria-describedby={describir("fecha", ayudaFecha, errores.fecha)}
            />
            <Mensaje campo="fecha" ayuda={ayudaFecha} error={errores.fecha} />
          </div>
          {avisoCaja}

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
                Completa los datos para ver el total y el valor de las cuotas.
              </p>
            )}
          </div>

          {mensaje && (
            <p className="aviso-error" role="alert">
              {mensaje}
            </p>
          )}
          <button type="button" className="boton" onClick={revisar}>
            {ultima ? "Revisar corrección" : "Revisar renovación"}
          </button>
          {alCancelar && (
            <button type="button" className="boton boton-secundario" onClick={alCancelar}>
              Dejarla como está
            </button>
          )}
        </>
      ) : (
        revisado && (
          <>
            <p className={estilos.confirmar}>
              {ultima && "La renovación queda así. "}
              {esHoy ? "Hoy le entregas " : `El ${fechaLarga(valores.fecha)} le entregaste `}
              <b className="cifra">{formatearPesos(entregado)}</b> a {prestamo.cliente.nombre}. Con
              lo que {ultima ? "debía" : "debe"}, queda un préstamo de{" "}
              <b className="cifra">{formatearPesos(revisado.calculo.capital)}</b> y paga{" "}
              <b className="cifra">{formatearPesos(revisado.calculo.total)}</b> en{" "}
              {textoCuotas(revisado.calculo.numeroCuotas, revisado.datos.frecuencia)}{" "}
              <b className="cifra">{formatearPesos(revisado.calculo.valorCuota)}</b>, desde el{" "}
              {fechaLarga(revisado.cuotas[0].vence)}.{textoArrastre && ` ${textoArrastre}`}
            </p>
            {avisoCaja}
            <div className={estilos.botones}>
              <button type="submit" className="boton" disabled={enviando}>
                {enviando ? "Guardando…" : ultima ? "Confirmar corrección" : "Confirmar renovación"}
              </button>
              <button
                type="button"
                className="boton boton-secundario"
                disabled={enviando}
                onClick={() => setRevisado(null)}
              >
                Cambiar algo
              </button>
            </div>
          </>
        )
      )}
    </form>
  );
}
