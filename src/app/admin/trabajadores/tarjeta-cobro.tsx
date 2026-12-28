"use client";

import { useActionState, useState } from "react";
import campos from "@/components/campos.module.css";
import { TEXTO_COBRO_MAXIMO } from "@/lib/cobro-trabajador";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import {
  aprobarCobroAccion,
  rechazarCobroAccion,
  type EstadoResolverCobro,
} from "./acciones-cobros";
import estilos from "./trabajadores.module.css";

const INICIAL: EstadoResolverCobro = { estado: "inicial" };

/** Lo que se muestra del pago pendiente (viene del servidor). */
export interface DatosTarjetaCobro {
  id: string;
  trabajador: string;
  cliente: { nombre: string; cedula: string };
  valor: number;
  fecha: string;
  nota: string | null;
  registrado: string;
  saldo: number;
  aviso: string | null;
}

/**
 * Un pago que registró un trabajador y espera tu aprobación (R-16, T-14b). Aprobarlo lo guarda como
 * abono (cuota más antigua y caja); rechazarlo pide un motivo que el trabajador ve. Si el préstamo
 * cambió desde que se registró, se avisa y no se ofrece aprobar.
 */
export function TarjetaCobro({ cobro: c }: { cobro: DatosTarjetaCobro }) {
  const [estadoAprobar, aprobar, aprobando] = useActionState(aprobarCobroAccion, INICIAL);
  const [estadoRechazar, rechazar, rechazando] = useActionState(rechazarCobroAccion, INICIAL);
  const [pidioRechazar, setPidioRechazar] = useState(false);
  // El aviso puede aparecer después, cuando la pantalla se vuelve a leer.
  const mostrarRechazo = pidioRechazar || c.aviso !== null;
  const p = `cobro-${c.id}`;
  const mensaje =
    estadoAprobar.estado === "error"
      ? estadoAprobar.mensaje
      : estadoRechazar.estado === "error"
        ? estadoRechazar.mensaje
        : undefined;
  const errorMotivo = estadoRechazar.estado === "error" ? estadoRechazar.errorMotivo : undefined;

  return (
    <li className={`panel ${estilos.tarjeta} ${estilos.solicitud}`}>
      <div className={estilos.cabezaTarjeta}>
        <div className={estilos.persona}>
          <h3>
            {c.cliente.nombre}
            <span className={estilos.etiqueta}>Pago</span>
          </h3>
          <span>
            Registró {c.trabajador} · {fechaLarga(c.registrado)}
          </span>
        </div>
      </div>

      <p className={estilos.pedido}>
        Pagó <b className="cifra">{formatearPesos(c.valor)}</b> el {fechaLarga(c.fecha)}. Saldo del
        préstamo hoy: <span className="cifra">{formatearPesos(c.saldo)}</span>.
      </p>
      {c.nota && <p className={estilos.nota}>“{c.nota}”</p>}
      {c.aviso && (
        <p className={estilos.avisoCaja} role="status">
          {c.aviso}
        </p>
      )}

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}

      {c.aviso === null && (
        <form action={aprobar} className={estilos.botones}>
          <input type="hidden" name="cobro" value={c.id} />
          <button type="submit" className="boton" disabled={aprobando || rechazando}>
            {aprobando ? "Aprobando…" : "Aprobar: recibí el dinero"}
          </button>
          {!mostrarRechazo && (
            <button
              type="button"
              className="boton boton-secundario"
              onClick={() => setPidioRechazar(true)}
            >
              Rechazar
            </button>
          )}
        </form>
      )}

      {mostrarRechazo && (
        <form action={rechazar} noValidate className={estilos.rechazo}>
          <input type="hidden" name="cobro" value={c.id} />
          <div className="campo">
            <label htmlFor={`${p}-motivo`}>¿Por qué lo rechazas?</label>
            <textarea
              id={`${p}-motivo`}
              name="motivo"
              rows={2}
              maxLength={TEXTO_COBRO_MAXIMO}
              className={estilos.texto}
              aria-invalid={errorMotivo ? true : undefined}
              aria-describedby={`${p}-motivo-ayuda${errorMotivo ? ` ${p}-motivo-error` : ""}`}
            />
            <small id={`${p}-motivo-ayuda`} className={campos.ayuda}>
              El trabajador ve este motivo y puede registrarlo de nuevo corregido.
            </small>
            {errorMotivo && (
              <small id={`${p}-motivo-error`} className={campos.error}>
                {errorMotivo}
              </small>
            )}
          </div>
          <div className={estilos.botones}>
            <button type="submit" className="boton" disabled={rechazando || aprobando}>
              {rechazando ? "Rechazando…" : "Confirmar el rechazo"}
            </button>
            {c.aviso === null && (
              <button
                type="button"
                className="boton boton-secundario"
                onClick={() => setPidioRechazar(false)}
              >
                Cancelar
              </button>
            )}
          </div>
        </form>
      )}
    </li>
  );
}
