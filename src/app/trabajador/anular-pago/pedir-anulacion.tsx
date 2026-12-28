"use client";

import { useActionState } from "react";
import campos from "@/components/campos.module.css";
import { MOTIVO_MAXIMO } from "@/lib/abono";
import type { EstadoCambio } from "@/lib/cambio-trabajador";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import { pedirAnulacionAccion } from "../acciones-cambios";
import estilos from "../trabajador.module.css";

const INICIAL: EstadoCambio = { estado: "inicial" };

/** Un pago ya aprobado, con el formulario plegado para pedir que lo anulen (R-16, R-04; T-32). */
export function PagoConAnular({ pago }: { pago: { id: string; valor: number; fecha: string } }) {
  const [estado, accion, enviando] = useActionState(pedirAnulacionAccion, INICIAL);
  const id = `anular-${pago.id}`;
  const errorMotivo = estado.estado === "error" ? estado.errores.motivo : undefined;
  return (
    <li className={`panel ${estilos.solicitud}`}>
      <div className={estilos.cabezaSolicitud}>
        <span>{fechaLarga(pago.fecha)}</span>
        <strong className="cifra">{formatearPesos(pago.valor)}</strong>
      </div>
      {estado.estado === "listo" ? (
        <p className={estilos.exito} role="status">
          Solicitud enviada. El pago sigue contando hasta que el dueño la apruebe.
        </p>
      ) : (
        <details className={estilos.plegado}>
          <summary>Pedir que lo anulen</summary>
          <form action={accion} noValidate className={`${estilos.formulario} ${campos.formulario}`}>
            <input type="hidden" name="abono" value={pago.id} />
            <div className="campo">
              <label htmlFor={id}>¿Por qué hay que anularlo?</label>
              <input
                id={id}
                name="motivo"
                autoComplete="off"
                maxLength={MOTIVO_MAXIMO}
                placeholder="Ej.: lo registré dos veces"
                aria-invalid={errorMotivo ? true : undefined}
                aria-describedby={errorMotivo ? `${id}-error` : undefined}
              />
              {errorMotivo && (
                <small id={`${id}-error`} className={campos.error}>
                  {errorMotivo}
                </small>
              )}
            </div>
            {estado.estado === "error" && estado.mensaje && (
              <p className="aviso-error" role="alert">
                {estado.mensaje}
              </p>
            )}
            <button type="submit" className="boton" disabled={enviando}>
              {enviando ? "Enviando…" : "Enviar solicitud"}
            </button>
          </form>
        </details>
      )}
    </li>
  );
}
