"use client";
// Cambiar el dueño del cliente desde su ficha (R-15; T-25): elegir a quién (tú o un trabajador
// activo), confirmar con el aviso de que los préstamos que ya tiene no cambian, y guardar.
import { useActionState, useId, useState } from "react";
import campos from "@/components/campos.module.css";
import { textoConfirmarCambioDueno } from "@/lib/ficha-cliente";
import type { OpcionTrabajador } from "@/lib/servidor/trabajadores";
import { cambiarDuenoAccion, type EstadoCambioDueno } from "./acciones";
import estilos from "./ficha.module.css";

const INICIAL: EstadoCambioDueno = { estado: "inicial" };

/** Valor de la opción "Tú" en el selector (el dueño, sin trabajador). */
const TU = "";

export function CambiarDueno({
  clienteId,
  cliente,
  dueno,
  trabajadores,
}: {
  clienteId: string;
  cliente: string;
  /** El dueño que ve la ficha: un trabajador, o null si es tuyo. */
  dueno: { id: string; nombre: string } | null;
  /** Los trabajadores activos; null si no se pudieron leer. */
  trabajadores: OpcionTrabajador[] | null;
}) {
  // El cliente y el dueño que se ve aquí van atados a la acción (guía de Next, Forms: `bind`); si
  // el dueño cambió mientras tanto, la base no guarda.
  const [estado, accion, enviando] = useActionState(
    cambiarDuenoAccion.bind(null, clienteId, dueno?.id ?? null),
    INICIAL,
  );
  const [elegido, setElegido] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const idSelector = useId();

  // Si el servidor rechaza, se vuelve a elegir.
  const [estadoVisto, setEstadoVisto] = useState(estado);
  if (estado !== estadoVisto) {
    setEstadoVisto(estado);
    if (estado.estado === "error") setConfirmando(false);
  }

  const opciones = [
    ...(dueno ? [{ id: TU, nombre: "Tú (el dueño)" }] : []),
    ...(trabajadores ?? []).filter((t) => t.id !== dueno?.id),
  ];
  const nombreDe = (id: string) =>
    id === TU ? null : (opciones.find((o) => o.id === id)?.nombre ?? null);

  return (
    <section className={`panel ${estilos.cambiarDueno}`} aria-labelledby="cambiar-dueno">
      <h2 id="cambiar-dueno">Cambiar dueño</h2>
      {opciones.length === 0 ? (
        <p className={estilos.nota}>
          {trabajadores === null
            ? "No se pudo leer la lista de trabajadores. Recarga la página."
            : "No hay trabajadores activos a quien pasarlo."}
        </p>
      ) : (
        <form action={accion} className={estilos.formDueno}>
          {!confirmando || elegido === null ? (
            <>
              <div className="campo">
                <label htmlFor={idSelector}>Pasar el cliente a</label>
                <select
                  id={idSelector}
                  className={campos.selector}
                  value={elegido ?? "elige"}
                  onChange={(e) => setElegido(e.target.value)}
                >
                  <option value="elige" disabled>
                    Elige el dueño nuevo…
                  </option>
                  {opciones.map((o) => (
                    <option key={o.id || "tu"} value={o.id}>
                      {o.nombre}
                    </option>
                  ))}
                </select>
                {trabajadores === null && (
                  <p className={campos.ayuda}>No se pudo leer la lista de trabajadores.</p>
                )}
              </div>
              {estado.estado === "error" && (
                <p className="aviso-error" role="alert">
                  {estado.mensaje}
                </p>
              )}
              <div className={estilos.botones}>
                <button
                  type="button"
                  className="boton boton-secundario"
                  disabled={elegido === null}
                  onClick={() => setConfirmando(true)}
                >
                  Revisar cambio
                </button>
              </div>
            </>
          ) : (
            <Confirmar
              cliente={cliente}
              antes={dueno?.nombre ?? null}
              despues={nombreDe(elegido)}
              elegido={elegido}
              enviando={enviando}
              alVolver={() => setConfirmando(false)}
            />
          )}
        </form>
      )}
    </section>
  );
}

function Confirmar({
  cliente,
  antes,
  despues,
  elegido,
  enviando,
  alVolver,
}: {
  cliente: string;
  antes: string | null;
  despues: string | null;
  elegido: string;
  enviando: boolean;
  alVolver: () => void;
}) {
  const { cambio, aviso } = textoConfirmarCambioDueno(cliente, antes, despues);
  return (
    <>
      <input type="hidden" name="dueno" value={elegido} />
      <p className={estilos.confirmarDueno}>
        <b>{cambio}</b> {aviso}
      </p>
      <div className={estilos.botones}>
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Guardando…" : "Confirmar cambio"}
        </button>
        <button
          type="button"
          className="boton boton-secundario"
          disabled={enviando}
          onClick={alVolver}
        >
          Volver
        </button>
      </div>
    </>
  );
}
