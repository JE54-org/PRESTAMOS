"use client";

import { useActionState, useState } from "react";
import type { EstadoCambio, OrigenSolicitud } from "@/lib/cambio-trabajador";
import { cancelarSolicitudAccion } from "./acciones-cambios";
import estilos from "./trabajador.module.css";

const INICIAL: EstadoCambio = { estado: "inicial" };

/** Cancelar algo propio que sigue pendiente (R-16, T-32), con una confirmación. */
export function BotonCancelar({
  origen,
  id,
  de,
}: {
  origen: OrigenSolicitud;
  id: string;
  /** De quién es, para el lector de pantalla. */
  de: string;
}) {
  const [estado, accion, enviando] = useActionState(cancelarSolicitudAccion, INICIAL);
  const [confirmando, setConfirmando] = useState(false);
  const que = origen === "pago" ? "este pago" : "esta solicitud";
  return (
    <form action={accion} className={estilos.cancelar}>
      <input type="hidden" name="origen" value={origen} />
      <input type="hidden" name="id" value={id} />
      {estado.estado === "error" && (
        <p className="aviso-error" role="alert">
          {estado.mensaje}
        </p>
      )}
      {confirmando ? (
        <>
          <p>
            ¿Cancelar {que}? El dueño ya no podrá aprobar{origen === "pago" ? "lo" : "la"}.
          </p>
          <div className={estilos.atajos}>
            <button type="submit" className="boton" disabled={enviando} autoFocus>
              {enviando ? "Cancelando…" : "Sí, cancelar"}
            </button>
            <button
              type="button"
              className="boton boton-secundario"
              disabled={enviando}
              onClick={() => setConfirmando(false)}
            >
              No
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="boton boton-secundario"
          aria-label={`Cancelar ${que} de ${de}`}
          onClick={() => setConfirmando(true)}
        >
          Cancelar
        </button>
      )}
    </form>
  );
}
