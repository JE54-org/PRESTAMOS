"use client";

import { useActionState, useOptimistic, useState } from "react";
import campos from "@/components/campos.module.css";
import { FormularioRenovacionPedida } from "@/components/formulario-renovacion-pedida";
import type { CajaParaPrestar } from "@/lib/caja";
import {
  NOMBRE_DATO,
  textoAnularEnCaja,
  type AccionCambio,
  type EstadoCambio,
  type TipoCambio,
} from "@/lib/cambio-trabajador";
import { avisoPinNuevo } from "@/lib/cliente";
import { formatearPesos, textoPlazo } from "@/lib/prestamo";
import { fechaLarga, NOMBRE_FRECUENCIA, textoTasa } from "@/lib/resumen";
import type { CambioPendiente } from "@/lib/servidor/solicitudes-cambio";
import { TEXTO_MAXIMO } from "@/lib/solicitud";
import estilos from "../trabajadores/trabajadores.module.css";
import {
  aprobarAnulacionAccion,
  aprobarCorreccionAccion,
  aprobarRenovacionAccion,
  rechazarCambioAccion,
} from "./acciones-cambios";
import propios from "./tarjeta-cambio.module.css";

const INICIAL: EstadoCambio = { estado: "inicial" };

const ETIQUETA: Record<TipoCambio, string> = {
  renovacion: "Renovación",
  datos_cliente: "Corregir datos",
  anular_abono: "Anular un pago",
};

function Pedido({ cambio: c, caja }: { cambio: CambioPendiente; caja: CajaParaPrestar | null }) {
  if (c.tipo === "renovacion") {
    const r = c.resumen;
    return (
      <p className={estilos.pedido}>
        Pide <b className="cifra">{formatearPesos(r.entregado)}</b> nuevos el {fechaLarga(r.fecha)},
        a {textoPlazo(r.meses)}, {NOMBRE_FRECUENCIA[r.frecuencia].toLowerCase()}, al{" "}
        {textoTasa(r.tasa)}.
        {c.prestamo && (
          <>
            {" "}
            Hoy debe <span className="cifra">{formatearPesos(c.prestamo.saldo)}</span>.
          </>
        )}
      </p>
    );
  }
  if (c.tipo === "anular_abono") {
    return (
      <>
        <p className={estilos.pedido}>
          Pide anular el pago de <b className="cifra">{formatearPesos(c.valor)}</b> del{" "}
          {fechaLarga(c.fecha)}. Motivo: “{c.motivo}”.
        </p>
        {c.aviso === null && (
          <p className={estilos.pedido}>
            El saldo pasa de <span className="cifra">{formatearPesos(c.saldo)}</span> a{" "}
            <b className="cifra">{formatearPesos(c.saldo + c.valor)}</b>.{" "}
            {textoAnularEnCaja(caja, c.fecha)}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      <dl className={propios.cambios}>
        {c.cambios.map((d) => (
          <div key={d.campo}>
            <dt>{NOMBRE_DATO[d.campo]}</dt>
            <dd className={propios.antes}>
              <span className="solo-lector">Antes: </span>
              {d.antes}
            </dd>
            <dd className={propios.despues}>
              <span className="solo-lector">Después: </span>
              {d.despues}
            </dd>
          </div>
        ))}
      </dl>
      {c.pinNuevo && c.aviso === null && (
        <p className={estilos.pedido}>{avisoPinNuevo(c.pinNuevo)}.</p>
      )}
    </>
  );
}

/**
 * Un cambio que pidió un trabajador y espera tu respuesta (R-16, T-32). Si ya no se puede aprobar, dice
 * por qué y solo deja rechazar. La renovación trae su formulario: se puede ajustar y lleva tu interés.
 */
export function TarjetaCambio({
  cambio: c,
  hoy,
  caja,
}: {
  cambio: CambioPendiente;
  hoy: string;
  /** Lo disponible y cuándo abrió la caja, o null si no se pudo leer. */
  caja: CajaParaPrestar | null;
}) {
  const [estadoAprobar, aprobar, aprobando] = useActionState(
    c.tipo === "anular_abono" ? aprobarAnulacionAccion : aprobarCorreccionAccion,
    INICIAL,
  );
  const [estadoRechazar, rechazar, rechazando] = useActionState(rechazarCambioAccion, INICIAL);
  // Mientras se aprueba la renovación (la envía su formulario) no se puede rechazar.
  const [renovando, marcarRenovando] = useOptimistic(false);
  const aprobarRenovacion: AccionCambio = (anterior, formulario) => {
    marcarRenovando(true);
    return aprobarRenovacionAccion(anterior, formulario);
  };
  const [pidioRechazar, setPidioRechazar] = useState(false);
  const soloRechazar = c.aviso?.rechazar === true;
  const mostrarRechazo = pidioRechazar || soloRechazar;
  const p = `cambio-${c.id}`;
  const errorMotivo = estadoRechazar.estado === "error" ? estadoRechazar.errores.motivo : undefined;
  const mensaje =
    (estadoRechazar.estado === "error" && estadoRechazar.mensaje) ||
    (estadoAprobar.estado === "error" && estadoAprobar.mensaje) ||
    undefined;
  const botonRechazar = !mostrarRechazo && (
    <button type="button" className="boton boton-secundario" onClick={() => setPidioRechazar(true)}>
      Rechazar
    </button>
  );

  return (
    <li className={`panel ${estilos.tarjeta} ${estilos.solicitud}`}>
      <div className={estilos.cabezaTarjeta}>
        <div className={estilos.persona}>
          <h3>
            {c.cliente.nombre}
            <span className={estilos.etiqueta}>{ETIQUETA[c.tipo]}</span>
          </h3>
          <span>
            Pide {c.trabajador} · {fechaLarga(c.pedido)}
          </span>
        </div>
      </div>

      <Pedido cambio={c} caja={caja} />
      {c.nota && <p className={estilos.nota}>“{c.nota}”</p>}
      {c.aviso && (
        <p className={estilos.avisoCaja} role="status">
          {c.aviso.texto}
        </p>
      )}
      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}

      {c.aviso !== null ? (
        botonRechazar && <div className={estilos.botones}>{botonRechazar}</div>
      ) : c.tipo === "renovacion" ? (
        c.prestamo &&
        c.valores && (
          <>
            <FormularioRenovacionPedida
              modo="aprobar"
              prefijo={p}
              prestamo={c.prestamo}
              hoy={hoy}
              valoresIniciales={c.valores}
              accion={aprobarRenovacion}
              solicitudId={c.id}
              caja={caja}
              bloqueado={rechazando}
            />
            {botonRechazar && <div className={estilos.botones}>{botonRechazar}</div>}
          </>
        )
      ) : (
        <form action={aprobar} className={estilos.botones}>
          <input type="hidden" name="solicitud" value={c.id} />
          <button type="submit" className="boton" disabled={aprobando || rechazando}>
            {aprobando
              ? "Aprobando…"
              : c.tipo === "anular_abono"
                ? "Aprobar: anular el pago"
                : "Aprobar: cambiar los datos"}
          </button>
          {botonRechazar}
        </form>
      )}

      {mostrarRechazo && (
        <form action={rechazar} noValidate className={estilos.rechazo}>
          <input type="hidden" name="solicitud" value={c.id} />
          <div className="campo">
            <label htmlFor={`${p}-motivo`}>¿Por qué la rechazas?</label>
            <textarea
              id={`${p}-motivo`}
              name="motivo"
              rows={2}
              maxLength={TEXTO_MAXIMO}
              className={estilos.texto}
              aria-invalid={errorMotivo ? true : undefined}
              aria-describedby={`${p}-motivo-ayuda${errorMotivo ? ` ${p}-motivo-error` : ""}`}
            />
            <small id={`${p}-motivo-ayuda`} className={campos.ayuda}>
              El trabajador ve este motivo.
            </small>
            {errorMotivo && (
              <small id={`${p}-motivo-error`} className={campos.error}>
                {errorMotivo}
              </small>
            )}
          </div>
          <div className={estilos.botones}>
            <button type="submit" className="boton" disabled={rechazando || aprobando || renovando}>
              {rechazando ? "Rechazando…" : "Confirmar el rechazo"}
            </button>
            {!soloRechazar && (
              <button
                type="button"
                className="boton boton-secundario"
                onClick={() => setPidioRechazar(false)}
              >
                Volver
              </button>
            )}
          </div>
        </form>
      )}
    </li>
  );
}
