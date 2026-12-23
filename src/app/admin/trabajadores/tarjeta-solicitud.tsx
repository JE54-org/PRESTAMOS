"use client";

import { useActionState, useEffect, useState } from "react";
import campos from "@/components/campos.module.css";
import { formatearTelefono } from "@/lib/cliente";
import { desembolsoMasAntiguo } from "@/lib/nuevo-prestamo";
import {
  avisoPlazo,
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  opcionesPlazo,
  textoPlazo,
  type Frecuencia,
} from "@/lib/prestamo";
import { TASA_DUENO_POR_DEFECTO } from "@/lib/reparto";
import { fechaLarga } from "@/lib/resumen";
import { TEXTO_MAXIMO, validarAprobacion } from "@/lib/solicitud";
import {
  aprobarSolicitudAccion,
  rechazarSolicitudAccion,
  type EstadoResolver,
} from "./acciones-solicitudes";
import estilos from "./trabajadores.module.css";

const INICIAL: EstadoResolver = { estado: "inicial" };

const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "Semanal",
  quincenal: "Quincenal",
  mensual: "Mensual",
};

/** Lo que se muestra de la solicitud (viene del servidor). */
export interface DatosTarjetaSolicitud {
  id: string;
  trabajadorId: string;
  trabajador: string;
  clienteNuevo: boolean;
  cliente: { nombre: string; cedula: string; telefono: string | null; barrio: string | null };
  capital: number;
  meses: number;
  frecuencia: Frecuencia;
  tasa: number;
  nota: string | null;
  /** Día de la solicitud, AAAA-MM-DD (la transferencia no puede ser de antes). */
  fecha: string;
}

type Campo = "monto" | "meses" | "frecuencia" | "tasa" | "tasaDueno" | "desembolso";

function MensajeError({ id, texto }: { id: string; texto?: string }) {
  return texto ? (
    <small id={`${id}-error`} className={campos.error}>
      {texto}
    </small>
  ) : null;
}

/**
 * Una solicitud pendiente con lo necesario para aprobarla (con la fecha de la transferencia, hoy por
 * defecto) o rechazarla con un motivo (R-16). `disponible`: lo que hay en caja, o null si no se pudo
 * leer; si el préstamo pasa de ahí se avisa, pero se puede aprobar igual.
 */
export function TarjetaSolicitud({
  solicitud: s,
  disponible,
}: {
  solicitud: DatosTarjetaSolicitud;
  disponible: number | null;
}) {
  const [estadoAprobar, aprobar, aprobando] = useActionState(aprobarSolicitudAccion, INICIAL);
  const [estadoRechazar, rechazar, rechazando] = useActionState(rechazarSolicitudAccion, INICIAL);
  const [hoy, setHoy] = useState("");
  const [valores, setValores] = useState<Record<Campo, string>>({
    monto: s.capital.toLocaleString("es-CO"),
    meses: String(s.meses),
    frecuencia: s.frecuencia,
    tasa: String(s.tasa / 100).replace(".", ","),
    tasaDueno: String(TASA_DUENO_POR_DEFECTO / 100),
    desembolso: "",
  });
  const [mostrarRechazo, setMostrarRechazo] = useState(false);

  // La fecha de hoy (Colombia) solo en el navegador; es la fecha de la transferencia por defecto.
  useEffect(() => {
    const h = fechaEnColombia(new Date());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setHoy(h);
    setValores((v) => (v.desembolso === "" ? { ...v, desembolso: h } : v));
  }, []);

  const p = `solicitud-${s.id}`;
  // La transferencia no es antes de la solicitud ni de hace más de 12 meses (T-27).
  const masAntiguo = hoy ? desembolsoMasAntiguo(hoy) : "";
  const vista = hoy
    ? validarAprobacion({ ...valores, trabajador: s.trabajadorId }, hoy, s.fecha)
    : null;
  const errores =
    estadoAprobar.estado === "error"
      ? estadoAprobar.errores
      : vista && !vista.ok && valores.monto.trim() !== ""
        ? vista.errores
        : {};
  const calculo = vista?.ok ? vista.valor : null;
  // Con cuota mensual no hay medios meses (T-29): se avisa apenas se elige.
  const errorMeses = errores.meses ?? avisoPlazo(valores.meses, valores.frecuencia);
  const mensaje =
    estadoAprobar.estado === "error"
      ? estadoAprobar.mensaje
      : estadoRechazar.estado === "error"
        ? estadoRechazar.mensaje
        : undefined;

  function cambiar(campo: Campo, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
  }

  function formatearMonto() {
    try {
      const pesos = leerPesos(valores.monto);
      if (pesos > 0) cambiar("monto", pesos.toLocaleString("es-CO"));
    } catch {
      // Se deja como está: el error se muestra en la vista previa.
    }
  }

  const ajustado =
    calculo !== null &&
    (calculo.datos.capital !== s.capital ||
      calculo.datos.meses !== s.meses ||
      calculo.datos.frecuencia !== s.frecuencia ||
      calculo.datos.tasa !== s.tasa);

  return (
    <li className={`panel ${estilos.tarjeta} ${estilos.solicitud}`}>
      <div className={estilos.cabezaTarjeta}>
        <div className={estilos.persona}>
          <h3>
            {s.cliente.nombre}
            {s.clienteNuevo && <span className={estilos.etiqueta}>Cliente nuevo</span>}
          </h3>
          <span>
            Pide {s.trabajador} · {fechaLarga(s.fecha)}
          </span>
        </div>
      </div>

      <p className={estilos.pedido}>
        Pide <b className="cifra">{formatearPesos(s.capital)}</b> a {textoPlazo(s.meses)},{" "}
        {NOMBRE_FRECUENCIA[s.frecuencia].toLowerCase()}, al {String(s.tasa / 100).replace(".", ",")}{" "}
        %.
        {s.clienteNuevo && (
          <>
            {" "}
            Cédula <span className="cifra">{s.cliente.cedula}</span>
            {s.cliente.telefono && <> · {formatearTelefono(s.cliente.telefono)}</>}
            {s.cliente.barrio && <> · {s.cliente.barrio}</>}
          </>
        )}
      </p>
      {s.nota && <p className={estilos.nota}>“{s.nota}”</p>}

      <form action={aprobar} noValidate className={`${estilos.aprobacion} ${campos.formulario}`}>
        <input type="hidden" name="solicitud" value={s.id} />
        <input type="hidden" name="trabajador" value={s.trabajadorId} />

        <div className="campo">
          <label htmlFor={`${p}-monto`}>Monto</label>
          <div className={campos.conPrefijo}>
            <span aria-hidden="true">$</span>
            <input
              id={`${p}-monto`}
              name="monto"
              inputMode="numeric"
              autoComplete="off"
              value={valores.monto}
              onChange={(e) => cambiar("monto", e.target.value)}
              onBlur={formatearMonto}
              aria-invalid={errores.monto ? true : undefined}
              aria-describedby={errores.monto ? `${p}-monto-error` : undefined}
            />
          </div>
          <MensajeError id={`${p}-monto`} texto={errores.monto} />
        </div>

        <div className="campo">
          <label htmlFor={`${p}-meses`}>Plazo</label>
          <select
            id={`${p}-meses`}
            name="meses"
            className={campos.selector}
            value={valores.meses}
            onChange={(e) => cambiar("meses", e.target.value)}
            aria-invalid={errorMeses ? true : undefined}
            aria-describedby={errorMeses ? `${p}-meses-error` : undefined}
          >
            {opcionesPlazo(valores.frecuencia, valores.meses).map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.texto}
              </option>
            ))}
          </select>
          <MensajeError id={`${p}-meses`} texto={errorMeses} />
        </div>

        <fieldset className={`campo ${estilos.ancho}`}>
          <legend>Frecuencia de pago</legend>
          <div className={campos.segmentos}>
            {FRECUENCIAS.map((f) => (
              <label
                key={f}
                className={f === valores.frecuencia ? campos.segmentoActivo : undefined}
              >
                <input
                  type="radio"
                  name="frecuencia"
                  value={f}
                  checked={f === valores.frecuencia}
                  onChange={() => cambiar("frecuencia", f)}
                />
                {NOMBRE_FRECUENCIA[f]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="campo">
          <label htmlFor={`${p}-tasa`}>Interés del cliente</label>
          <div className={campos.conSufijo}>
            <input
              id={`${p}-tasa`}
              name="tasa"
              inputMode="decimal"
              autoComplete="off"
              value={valores.tasa}
              onChange={(e) => cambiar("tasa", e.target.value)}
              aria-invalid={errores.tasa ? true : undefined}
              aria-describedby={errores.tasa ? `${p}-tasa-error` : undefined}
            />
            <span aria-hidden="true">%</span>
          </div>
          <MensajeError id={`${p}-tasa`} texto={errores.tasa} />
        </div>

        <div className="campo">
          <label htmlFor={`${p}-tasaDueno`}>Tu interés</label>
          <div className={campos.conSufijo}>
            <input
              id={`${p}-tasaDueno`}
              name="tasaDueno"
              inputMode="decimal"
              autoComplete="off"
              value={valores.tasaDueno}
              onChange={(e) => cambiar("tasaDueno", e.target.value)}
              aria-invalid={errores.tasaDueno ? true : undefined}
              aria-describedby={errores.tasaDueno ? `${p}-tasaDueno-error` : undefined}
            />
            <span aria-hidden="true">%</span>
          </div>
          <MensajeError id={`${p}-tasaDueno`} texto={errores.tasaDueno} />
        </div>

        <div className="campo">
          <label htmlFor={`${p}-desembolso`}>Fecha de la transferencia</label>
          <input
            id={`${p}-desembolso`}
            name="desembolso"
            type="date"
            min={masAntiguo > s.fecha ? masAntiguo : s.fecha}
            max={hoy || undefined}
            value={valores.desembolso}
            onChange={(e) => cambiar("desembolso", e.target.value)}
            aria-invalid={errores.desembolso ? true : undefined}
            aria-describedby={`${p}-desembolso-ayuda${errores.desembolso ? ` ${p}-desembolso-error` : ""}`}
          />
          <small id={`${p}-desembolso-ayuda`} className={campos.ayuda}>
            Desde este día se cuentan las cuotas.
          </small>
          <MensajeError id={`${p}-desembolso`} texto={errores.desembolso} />
        </div>

        <div className={`${estilos.vistaPrevia} ${estilos.ancho}`} aria-live="polite">
          {calculo ? (
            <>
              <p>
                <small>Total del cliente</small>
                <b className="cifra">{formatearPesos(calculo.calculo.total)}</b>
              </p>
              <p>
                <small>
                  {calculo.calculo.numeroCuotas === 1
                    ? "1 cuota de"
                    : `${calculo.calculo.numeroCuotas} cuotas de`}
                </small>
                <b className="cifra">{formatearPesos(calculo.calculo.valorCuota)}</b>
              </p>
              <p>
                <small>Primera cuota</small>
                <b>{fechaLarga(calculo.cuotas[0].vence)}</b>
              </p>
              <p>
                <small>Tu ganancia · del trabajador</small>
                <b className="cifra">
                  {formatearPesos(calculo.interesDueno)} ·{" "}
                  {formatearPesos(calculo.calculo.interes - calculo.interesDueno)}
                </b>
              </p>
            </>
          ) : (
            <p className={campos.ayuda}>Revisa los datos para ver las cuotas.</p>
          )}
        </div>

        {calculo && disponible !== null && calculo.datos.capital > disponible && (
          <p className={`${estilos.avisoCaja} ${estilos.ancho}`} role="status">
            En la caja hay <b className="cifra">{formatearPesos(disponible)}</b> disponibles y este
            préstamo es de <b className="cifra">{formatearPesos(calculo.datos.capital)}</b>. Puedes
            aprobarlo igual; recuerda registrar en la caja el dinero que pongas.
          </p>
        )}
        {ajustado && (
          <p className={`${campos.ayuda} ${estilos.ancho}`}>
            Cambiaste lo que pidió el trabajador: se aprueba con estos datos.
          </p>
        )}

        {mensaje && (
          <p className={`aviso-error ${estilos.ancho}`} role="alert">
            {mensaje}
          </p>
        )}

        <div className={`${estilos.botones} ${estilos.ancho}`}>
          <button type="submit" className="boton" disabled={aprobando || rechazando}>
            {aprobando ? "Aprobando…" : "Aprobar y crear el préstamo"}
          </button>
          {!mostrarRechazo && (
            <button
              type="button"
              className="boton boton-secundario"
              onClick={() => setMostrarRechazo(true)}
            >
              Rechazar
            </button>
          )}
        </div>
      </form>

      {mostrarRechazo && (
        <form action={rechazar} noValidate className={estilos.rechazo}>
          <input type="hidden" name="solicitud" value={s.id} />
          <div className="campo">
            <label htmlFor={`${p}-motivo`}>¿Por qué la rechazas?</label>
            <textarea
              id={`${p}-motivo`}
              name="motivo"
              rows={2}
              maxLength={TEXTO_MAXIMO}
              className={estilos.texto}
              autoFocus
              aria-invalid={
                estadoRechazar.estado === "error" && estadoRechazar.errores.motivo
                  ? true
                  : undefined
              }
              aria-describedby={`${p}-motivo-ayuda`}
            />
            <small id={`${p}-motivo-ayuda`} className={campos.ayuda}>
              El trabajador ve este motivo.
            </small>
            {estadoRechazar.estado === "error" && (
              <MensajeError id={`${p}-motivo`} texto={estadoRechazar.errores.motivo} />
            )}
          </div>
          <div className={estilos.botones}>
            <button type="submit" className="boton" disabled={rechazando || aprobando}>
              {rechazando ? "Rechazando…" : "Confirmar el rechazo"}
            </button>
            <button
              type="button"
              className="boton boton-secundario"
              onClick={() => setMostrarRechazo(false)}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </li>
  );
}
