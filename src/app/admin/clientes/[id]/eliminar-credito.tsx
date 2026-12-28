"use client";
// Eliminar un crédito desde la ficha (T-33): muestra lo entregado, lo abonado y cómo queda la caja,
// pide el motivo y luego una confirmación aparte.
import {
  createContext,
  useActionState,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react";
import campos from "@/components/campos.module.css";
import { MOTIVO_MAXIMO } from "@/lib/abono";
import {
  textoCambiosPorResponder,
  textoEfectoCaja,
  textoPorAprobar,
  validarMotivoEliminar,
  type ParaEliminar,
} from "@/lib/eliminar-prestamo";
import { formatearPesos } from "@/lib/prestamo";
import { eliminarPrestamoAccion, type EstadoEliminar } from "./acciones-eliminar";
import estilos from "./ficha.module.css";

interface Contexto {
  estado: EstadoEliminar;
  accion: (formulario: FormData) => void;
  enviando: boolean;
}

const INICIAL: EstadoEliminar = { estado: "inicial" };
const ContextoEliminar = createContext<Contexto>({
  estado: INICIAL,
  accion: () => {},
  enviando: false,
});

/**
 * Envuelve los préstamos de la ficha y guarda el resultado de eliminar: al borrar, la tarjeta del
 * crédito desaparece y el aviso tiene que quedarse.
 */
export function CreditosEliminables({ children }: { children: ReactNode }) {
  const [estado, accion, enviando] = useActionState(eliminarPrestamoAccion, INICIAL);
  const aviso = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (estado.estado === "eliminado") aviso.current?.focus();
  }, [estado]);
  return (
    <ContextoEliminar value={{ estado, accion, enviando }}>
      {estado.estado === "eliminado" && (
        <p role="status" className={estilos.avisoEliminado} ref={aviso} tabIndex={-1}>
          Crédito eliminado. El cliente se conserva y quedó guardada una copia con el motivo.
        </p>
      )}
      {children}
    </ContextoEliminar>
  );
}

export function EliminarCredito({
  prestamoId,
  capital,
  cliente,
  trabajador,
  datos,
}: {
  prestamoId: string;
  capital: number;
  cliente: string;
  /** Nombre del trabajador del crédito, o null si es del dueño. */
  trabajador: string | null;
  /** Lo que se va a borrar; null si no se pudo leer. */
  datos: ParaEliminar | null;
}) {
  const { estado, accion, enviando } = useContext(ContextoEliminar);
  const [motivo, setMotivo] = useState("");
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const campoMotivo = useRef<HTMLInputElement>(null);
  const pregunta = useRef<HTMLParagraphElement>(null);
  const id = useId();

  // El botón "Revisar" desaparece al confirmar: el foco pasa a la pregunta.
  useEffect(() => {
    if (confirmando) pregunta.current?.focus();
  }, [confirmando]);

  // El primer envío (botón o Enter) solo revisa el motivo; el de la confirmación elimina.
  function alEnviar(evento: SubmitEvent<HTMLFormElement>) {
    if (confirmando) return;
    evento.preventDefault();
    const r = validarMotivoEliminar(motivo);
    setErrorMotivo(r.ok ? null : r.error);
    if (r.ok) setConfirmando(true);
    else campoMotivo.current?.focus();
  }

  const pendientes = datos
    ? [textoPorAprobar(datos.porAprobar), textoCambiosPorResponder(datos.cambios)].filter(
        (t) => t !== null,
      )
    : [];
  const mensaje =
    estado.estado === "error" && estado.prestamoId === prestamoId ? estado.mensaje : null;

  return (
    <details className={estilos.eliminar}>
      <summary aria-label={`Eliminar el crédito de ${formatearPesos(capital)} de ${cliente}`}>
        Eliminar crédito
      </summary>
      {datos === null ? (
        <p className={estilos.nota}>
          No se pudieron leer las cifras de este crédito. Recarga la página para eliminarlo.
        </p>
      ) : (
        <form action={accion} onSubmit={alEnviar} noValidate>
          <input type="hidden" name="prestamo" value={prestamoId} />
          <input type="hidden" name="ciclo" value={datos.ciclo} />
          <input type="hidden" name="abonado" value={datos.abonado} />
          <input type="hidden" name="pendiente" value={datos.porAprobar.valor} />
          <input type="hidden" name="evento" value={datos.evento} />
          <dl className={estilos.cifras}>
            <div>
              <dt>Entregado en total</dt>
              <dd className="cifra">
                {datos.entregado === null ? "Sin registro" : formatearPesos(datos.entregado)}
              </dd>
            </div>
            <div>
              <dt>Abonado en total</dt>
              <dd className="cifra">{formatearPesos(datos.abonado)}</dd>
            </div>
          </dl>
          <p>{textoEfectoCaja(datos.caja)}</p>
          {pendientes.map((t) => (
            <p key={t}>
              <b>{t}</b>
            </p>
          ))}
          <ul className={estilos.avisosEliminar}>
            <li>
              Es solo para errores. Si el cliente no te pagó, no lo elimines: la caja mostraría
              dinero que no hay.
            </li>
            <li>Los cierres de fechas pasadas pueden cambiar.</li>
            {trabajador && (
              <li>Lo que ya le pagaste a {trabajador} por este crédito queda como adelanto.</li>
            )}
          </ul>

          {!confirmando ? (
            <>
              <div className="campo">
                <label htmlFor={`${id}-motivo`}>¿Por qué lo eliminas?</label>
                <input
                  id={`${id}-motivo`}
                  ref={campoMotivo}
                  autoComplete="off"
                  maxLength={MOTIVO_MAXIMO}
                  placeholder="Ej.: lo registré dos veces"
                  value={motivo}
                  onChange={(e) => {
                    setMotivo(e.target.value);
                    setErrorMotivo(null);
                  }}
                  aria-invalid={errorMotivo ? true : undefined}
                  aria-describedby={errorMotivo ? `${id}-error` : undefined}
                />
                {errorMotivo && (
                  <small id={`${id}-error`} className={campos.error}>
                    {errorMotivo}
                  </small>
                )}
              </div>
              <div className={estilos.botones}>
                <button key="revisar" type="submit" className="boton boton-secundario">
                  Revisar y eliminar
                </button>
              </div>
            </>
          ) : (
            <>
              <input type="hidden" name="motivo" value={motivo} />
              <input type="hidden" name="confirmar" value="si" />
              <p className={estilos.confirmarDueno} ref={pregunta} tabIndex={-1}>
                <b>
                  ¿Eliminar del todo el crédito de {formatearPesos(capital)} de {cliente}?
                </b>{" "}
                Se borra con sus cuotas, abonos e historial, y no se puede deshacer. Motivo:{" "}
                {motivo.trim()}
              </p>
              {mensaje && (
                <p className="aviso-error" role="alert">
                  {mensaje}
                </p>
              )}
              {/* Primero "No eliminar": un doble toque en "Revisar" no cae en el botón que borra. */}
              <div className={estilos.botones}>
                <button
                  key="volver"
                  type="button"
                  className="boton boton-secundario"
                  disabled={enviando}
                  onClick={() => setConfirmando(false)}
                >
                  No eliminar
                </button>
                <button
                  key="eliminar"
                  type="submit"
                  className={`boton ${estilos.botonEliminar}`}
                  disabled={enviando}
                >
                  {enviando ? "Eliminando…" : "Sí, eliminar"}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </details>
  );
}
