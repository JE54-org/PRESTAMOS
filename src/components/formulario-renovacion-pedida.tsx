"use client";
// Formulario de una renovación con solicitud (R-16, R-06; T-32). Dos usos: el trabajador la pide (con
// una nota y sin tasa del dueño) y el dueño la aprueba en su tarjeta (puede ajustar todo y pone su
// tasa). Las reglas y las cuentas son las de renovar (src/lib/renovacion.ts), con revisar y confirmar.
import { useActionState, useState } from "react";
import estilos from "@/app/admin/renovar/renovar.module.css";
import campos from "@/components/campos.module.css";
import type { AccionCambio, EstadoCambio } from "@/lib/cambio-trabajador";
import { avisarFaltaDeCaja, type CajaParaPrestar } from "@/lib/caja";
import { leerNota } from "@/lib/cambio-trabajador";
import { montoAlSalir, type PrestamoNuevo } from "@/lib/nuevo-prestamo";
import {
  avisoPlazo,
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  opcionesPlazo,
} from "@/lib/prestamo";
import {
  avisoFechaCaja,
  AVISO_REVISAR_OTRA_VEZ,
  cambioDesdeLaRevision,
  CAMPOS_RENOVACION,
  errorFechaRenovacion,
  validarRenovacion,
  type BaseDeRenovacion,
  type CampoRenovacion,
  type FormularioRenovacion,
  type PrestamoParaRenovar,
} from "@/lib/renovacion";
import { fechaLarga, NOMBRE_FRECUENCIA, textoCuotas } from "@/lib/resumen";
import { TEXTO_MAXIMO } from "@/lib/solicitud";

const INICIAL: EstadoCambio = { estado: "inicial" };

type Errores = Extract<EstadoCambio, { estado: "error" }>["errores"];

/** Lo que se confirma, con el préstamo como estaba al revisarlo. */
interface Revisado {
  prestamo: PrestamoNuevo;
  base: BaseDeRenovacion;
}

export function FormularioRenovacionPedida({
  modo,
  prefijo,
  prestamo,
  hoy: hoyPagina,
  valoresIniciales,
  accion,
  solicitudId,
  caja = null,
  bloqueado = false,
  alListo,
}: {
  modo: "pedir" | "aprobar";
  /** Para que los campos de varias tarjetas en la misma pantalla no repitan id. */
  prefijo: string;
  /** Al pedir llega sin trabajador ni tasa del dueño: el trabajador no los ve. */
  prestamo: PrestamoParaRenovar;
  hoy: string;
  valoresIniciales: FormularioRenovacion;
  accion: AccionCambio;
  /** La solicitud que se aprueba. */
  solicitudId?: string;
  /** Al aprobar: lo disponible y cuándo abrió la caja, o null si no se pudo leer. */
  caja?: CajaParaPrestar | null;
  /** Mientras se guarda otra cosa de la misma tarjeta. */
  bloqueado?: boolean;
  alListo?: () => void;
}) {
  const pedir = modo === "pedir";
  const { saldo, limite } = prestamo;
  const trabajadorId = prestamo.trabajador?.id ?? null;
  const [valores, setValores] = useState(valoresIniciales);
  const [nota, setNota] = useState("");
  // Se actualiza al revisar: la página pudo quedar abierta de un día a otro.
  const [hoy, setHoy] = useState(hoyPagina);
  const [revisado, setRevisado] = useState<Revisado | null>(null);
  const [errores, setErrores] = useState<Errores>({});
  const [mensaje, setMensaje] = useState<string | undefined>();

  const [, enviar, enviando] = useActionState(async (_anterior: null, formulario: FormData) => {
    const r = await accion(INICIAL, formulario);
    if (r.estado === "error") {
      // Vuelve a los campos para que se vea qué corregir.
      setRevisado(null);
      setErrores(r.errores);
      setMensaje(r.mensaje);
    } else if (r.estado === "listo") {
      alListo?.();
    }
    return null;
  }, null);

  // Si la página se volvió a leer y el préstamo ya no es el que se revisó, se vuelve a los campos.
  const base: BaseDeRenovacion = { saldo, ciclo: prestamo.ciclo, limite };
  if (revisado && !enviando && cambioDesdeLaRevision(revisado.base, base)) {
    setRevisado(null);
    setMensaje(AVISO_REVISAR_OTRA_VEZ);
  }

  const vista = validarRenovacion(valores, { saldo, hoy, limite, trabajadorId });
  const calculo = vista.ok ? vista.valor.prestamo : null;
  const errorMeses = errores.meses ?? avisoPlazo(valores.meses, valores.frecuencia);
  let entregado = 0;
  try {
    entregado = leerPesos(valores.entregado);
  } catch {
    // Mal escrito: la cuenta muestra 0 mientras tanto (el error lo da validarRenovacion).
  }

  const id = (campo: CampoRenovacion | "nota") => `${prefijo}-${campo}`;
  const cambiar = (campo: CampoRenovacion, v: string) => {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    setErrores({});
    setMensaje(undefined);
  };
  const describir = (campo: CampoRenovacion | "nota", ayuda: boolean, error?: string) =>
    error ? `${id(campo)}-error` : ayuda ? `${id(campo)}-ayuda` : undefined;
  const mensajeDe = (campo: CampoRenovacion | "nota", ayuda?: string, error?: string) =>
    error ? (
      <small id={`${id(campo)}-error`} className={campos.error}>
        {error}
      </small>
    ) : ayuda ? (
      <small id={`${id(campo)}-ayuda`} className={campos.ayuda}>
        {ayuda}
      </small>
    ) : null;

  function revisar() {
    const hoyAhora = fechaEnColombia(new Date());
    setHoy(hoyAhora);
    const r = validarRenovacion(valores, { saldo, hoy: hoyAhora, limite, trabajadorId });
    const n = leerNota(nota);
    if (!r.ok || !n.ok) {
      const encontrados: Errores = {
        ...(r.ok ? {} : r.errores),
        ...(n.ok ? {} : { nota: n.error }),
      };
      setErrores(encontrados);
      setMensaje(encontrados.prestamo);
      const primero = ([...CAMPOS_RENOVACION, "nota"] as const).find((c) => encontrados[c]);
      if (primero) document.getElementById(id(primero))?.focus();
      return;
    }
    setErrores({});
    setMensaje(undefined);
    setRevisado({ prestamo: r.valor.prestamo, base });
  }

  // T-24: el interés del trabajador que el cliente no ha pagado pasa al préstamo nuevo.
  const pendienteTrabajador = prestamo.interesTrabajadorPendiente;
  const textoArrastre =
    prestamo.trabajador !== null && pendienteTrabajador > 0
      ? `Incluye ${formatearPesos(pendienteTrabajador)} del interés de ${prestamo.trabajador.nombre} que el cliente no ha pagado: pasa al préstamo nuevo y sigue siendo suyo.`
      : null;
  const avisoCaja =
    !pedir && errorFechaRenovacion(valores.fecha, hoy, limite) === null
      ? avisoFechaCaja({ caja, fecha: valores.fecha, hoy })
      : null;
  const avisos = (
    <>
      {avisoCaja && (
        <p role="status" className={estilos.avisoCaja}>
          {avisoCaja}
        </p>
      )}
      {!pedir && caja !== null && avisarFaltaDeCaja(caja, entregado, valores.fecha) && (
        <p role="status" className={estilos.avisoCaja}>
          En la caja hay <b className="cifra">{formatearPesos(caja.disponible)}</b> disponibles y
          entregas <b className="cifra">{formatearPesos(entregado)}</b>. Puedes aprobarla igual;
          recuerda registrar en la caja el dinero que pongas.
        </p>
      )}
    </>
  );

  const porcentaje = (campo: "tasa" | "tasaDueno", etiqueta: string, ayuda?: string) => (
    <div className="campo">
      <label htmlFor={id(campo)}>{etiqueta}</label>
      <div className={campos.conSufijo}>
        <input
          id={id(campo)}
          inputMode="decimal"
          autoComplete="off"
          value={valores[campo]}
          onChange={(e) => cambiar(campo, e.target.value)}
          aria-invalid={errores[campo] ? true : undefined}
          aria-describedby={describir(campo, ayuda !== undefined, errores[campo])}
        />
        <span aria-hidden="true">%</span>
      </div>
      {mensajeDe(campo, ayuda, errores[campo])}
    </div>
  );

  return (
    <form
      action={enviar}
      noValidate
      className={`${pedir ? "panel " : ""}${estilos.formulario} ${campos.formulario}`}
    >
      {solicitudId && <input type="hidden" name="solicitud" value={solicitudId} />}
      <input type="hidden" name="prestamo" value={prestamo.id} />
      <input type="hidden" name="saldo" value={revisado?.base.saldo ?? saldo} />
      {pedir && <input type="hidden" name="nota" value={nota} />}
      {CAMPOS_RENOVACION.filter((c) => !pedir || c !== "tasaDueno").map((campo) => (
        <input key={campo} type="hidden" name={campo} value={valores[campo]} />
      ))}

      {!revisado ? (
        <>
          <div className="campo">
            <label htmlFor={id("entregado")}>Dinero nuevo para el cliente</label>
            <div className={campos.conPrefijo}>
              <span aria-hidden="true">$</span>
              <input
                id={id("entregado")}
                inputMode="numeric"
                autoComplete="off"
                value={valores.entregado}
                onChange={(e) => cambiar("entregado", e.target.value)}
                onBlur={() => {
                  const texto = montoAlSalir(valores.entregado);
                  if (texto) setValores((v) => ({ ...v, entregado: texto }));
                }}
                aria-invalid={errores.entregado ? true : undefined}
                aria-describedby={describir("entregado", true, errores.entregado)}
              />
            </div>
            {mensajeDe("entregado", "Se suma a lo que debe.", errores.entregado)}
          </div>

          <div className={estilos.cuenta} aria-live="polite">
            <p>
              <small>Debe</small>
              <span className="cifra">{formatearPesos(saldo)}</span>
            </p>
            <p>
              <small>+ Dinero nuevo</small>
              <span className="cifra">{formatearPesos(entregado)}</span>
            </p>
            <p className={estilos.resultado}>
              <small>= Préstamo nuevo</small>
              <b className="cifra">{formatearPesos(saldo + entregado)}</b>
            </p>
          </div>

          <div className="campo">
            <label htmlFor={id("fecha")}>Fecha de la renovación</label>
            <input
              id={id("fecha")}
              type="date"
              min={limite.desde}
              max={hoy}
              value={valores.fecha}
              onChange={(e) => cambiar("fecha", e.target.value)}
              aria-invalid={errores.fecha ? true : undefined}
              aria-describedby={describir("fecha", true, errores.fecha)}
            />
            {mensajeDe(
              "fecha",
              `El día en que recibe el dinero: desde ${
                limite.motivo === "abono" ? "su último pago" : "el desembolso"
              } (${fechaLarga(limite.desde)}) hasta hoy.`,
              errores.fecha,
            )}
          </div>

          <div className="campo">
            <label htmlFor={id("meses")}>Plazo</label>
            <select
              id={id("meses")}
              className={campos.selector}
              value={valores.meses}
              onChange={(e) => cambiar("meses", e.target.value)}
              aria-invalid={errorMeses ? true : undefined}
              aria-describedby={describir("meses", false, errorMeses)}
            >
              {opcionesPlazo(valores.frecuencia, valores.meses).map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.texto}
                </option>
              ))}
            </select>
            {mensajeDe("meses", undefined, errorMeses)}
          </div>

          <fieldset
            className="campo"
            aria-describedby={describir("frecuencia", false, errores.frecuencia)}
          >
            <legend>Frecuencia de pago</legend>
            <div className={campos.segmentos}>
              {FRECUENCIAS.map((f, i) => (
                <label
                  key={f}
                  className={f === valores.frecuencia ? campos.segmentoActivo : undefined}
                >
                  <input
                    id={i === 0 ? id("frecuencia") : undefined}
                    type="radio"
                    name={`${prefijo}-frecuencia-elegida`}
                    value={f}
                    checked={f === valores.frecuencia}
                    onChange={() => cambiar("frecuencia", f)}
                  />
                  {NOMBRE_FRECUENCIA[f]}
                </label>
              ))}
            </div>
            {mensajeDe("frecuencia", undefined, errores.frecuencia)}
          </fieldset>

          {porcentaje("tasa", "Interés mensual del cliente")}
          {trabajadorId &&
            porcentaje(
              "tasaDueno",
              "Tu interés mensual",
              "Lo que te paga el trabajador; el resto del interés es de él.",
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
                {trabajadorId && (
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

          {pedir && (
            <div className="campo">
              <label htmlFor={id("nota")}>Nota para el dueño</label>
              <input
                id={id("nota")}
                autoComplete="off"
                maxLength={TEXTO_MAXIMO}
                value={nota}
                onChange={(e) => {
                  setNota(e.target.value);
                  setErrores({});
                }}
                aria-invalid={errores.nota ? true : undefined}
                aria-describedby={describir("nota", true, errores.nota)}
              />
              {mensajeDe("nota", "Opcional.", errores.nota)}
            </div>
          )}
          {avisos}
          {mensaje && (
            <p className="aviso-error" role="alert">
              {mensaje}
            </p>
          )}
          <button type="button" className="boton" onClick={revisar} disabled={bloqueado}>
            {pedir ? "Revisar solicitud" : "Revisar y aprobar"}
          </button>
        </>
      ) : (
        <>
          <p className={estilos.confirmar}>
            {prestamo.cliente.nombre} recibe <b className="cifra">{formatearPesos(entregado)}</b> el{" "}
            {fechaLarga(valores.fecha)}. Con lo que debe, queda un préstamo de{" "}
            <b className="cifra">{formatearPesos(revisado.prestamo.calculo.capital)}</b> y paga{" "}
            <b className="cifra">{formatearPesos(revisado.prestamo.calculo.total)}</b> en{" "}
            {textoCuotas(
              revisado.prestamo.calculo.numeroCuotas,
              revisado.prestamo.datos.frecuencia,
            )}{" "}
            <b className="cifra">{formatearPesos(revisado.prestamo.calculo.valorCuota)}</b>, desde
            el {fechaLarga(revisado.prestamo.cuotas[0].vence)}.
            {textoArrastre && ` ${textoArrastre}`}
            {pedir && " Nada cambia hasta que el dueño la apruebe."}
          </p>
          {avisos}
          <div className={estilos.botones}>
            <button type="submit" className="boton" disabled={enviando || bloqueado}>
              {enviando ? "Enviando…" : pedir ? "Enviar solicitud" : "Aprobar la renovación"}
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
      )}
    </form>
  );
}
