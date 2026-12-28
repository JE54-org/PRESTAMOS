"use client";
// Pantalla de renovar (R-06, T-04, T-31): los datos del préstamo, el formulario para renovarlo y,
// debajo, la renovación del ciclo vigente para corregirla o deshacerla mientras no tenga abonos.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import { MOTIVO_MAXIMO } from "@/lib/abono";
import type { CajaParaPrestar } from "@/lib/caja";
import type { PrestamoParaRenovar, UltimaRenovacion } from "@/lib/renovacion";
import { formatearPesos, textoPlazo } from "@/lib/prestamo";
import { fechaLarga, NOMBRE_FRECUENCIA, textoTasa } from "@/lib/resumen";
import { deshacerRenovacionAccion, type EstadoDeshacer } from "./acciones";
import { FormularioRenovar, type RenovacionGuardada } from "./formulario-renovacion";
import estilos from "./renovar.module.css";

const INICIAL_DESHACER: EstadoDeshacer = { estado: "inicial" };

export function Renovar({
  prestamo,
  hoy,
  pagosPorAprobar,
  caja,
}: {
  prestamo: PrestamoParaRenovar;
  hoy: string;
  /** Pagos que registró el trabajador en este préstamo y siguen por aprobar. */
  pagosPorAprobar: number;
  caja: Promise<CajaParaPrestar | null>;
}) {
  const [guardada, setGuardada] = useState<RenovacionGuardada | null>(null);
  const [corrigiendo, setCorrigiendo] = useState(false);
  // Al dejar la corrección, el foco vuelve al botón que la abrió.
  const [cancelada, setCancelada] = useState(false);
  const aviso = useRef<HTMLHeadingElement>(null);

  // Si el préstamo cambia de ciclo (renovado o deshecho), se deja de corregir y el formulario vuelve
  // a empezar (su `key` lleva el ciclo). El aviso de "renovado" o "corregida" sigue mientras el
  // préstamo esté en ese ciclo.
  const [cicloVisto, setCicloVisto] = useState(prestamo.ciclo);
  const [deshecha, setDeshecha] = useState(false);
  if (prestamo.ciclo !== cicloVisto) {
    setDeshecha(prestamo.ciclo < cicloVisto);
    setCicloVisto(prestamo.ciclo);
    setCorrigiendo(false);
  }
  const lista = guardada?.ciclo === prestamo.ciclo ? guardada : null;

  useEffect(() => {
    if (lista) aviso.current?.focus();
  }, [lista]);

  function alGuardar(r: RenovacionGuardada) {
    setGuardada(r);
    setCorrigiendo(false);
  }

  const c = prestamo.cliente;
  const inactivo = prestamo.trabajador !== null && !prestamo.trabajador.activo;
  const { deshacer } = prestamo;

  return (
    <>
      <Link
        href={`/admin/abonar?prestamo=${prestamo.id}`}
        className={`boton boton-secundario ${estilos.volver}`}
      >
        ← Volver a abonar
      </Link>

      {deshecha && !corrigiendo && (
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

      {inactivo ? (
        <p className="panel">
          {prestamo.trabajador?.nombre} no está activo: sus préstamos no se renuevan.
        </p>
      ) : corrigiendo && deshacer ? (
        <FormularioRenovar
          key={`corregir-${deshacer.eventoId}`}
          prestamo={prestamo}
          hoy={hoy}
          caja={caja}
          ultima={deshacer}
          alGuardar={alGuardar}
          alCancelar={() => {
            setCorrigiendo(false);
            setCancelada(true);
          }}
        />
      ) : lista ? (
        <section className={`panel ${estilos.listo}`} aria-labelledby="renovado-titulo">
          <h2 id="renovado-titulo" ref={aviso} tabIndex={-1}>
            {lista.estado === "corregido" ? "Renovación corregida" : "Préstamo renovado"}
          </h2>
          <p>
            Desde {lista.fecha === hoy ? "hoy" : `el ${fechaLarga(lista.fecha)}`} {c.nombre} tiene
            un préstamo de <b className="cifra">{formatearPesos(lista.capital)}</b> y debe{" "}
            <b className="cifra">{formatearPesos(lista.total)}</b>.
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
      ) : (
        <>
          {pagosPorAprobar > 0 && (
            <div role="status" className={estilos.avisoCaja}>
              <p>
                {pagosPorAprobar === 1 ? "Hay un pago" : `Hay ${pagosPorAprobar} pagos`} de{" "}
                {prestamo.trabajador?.nombre ?? "un trabajador"} por aprobar en este préstamo.
                Conviene responder antes de renovar: después ya no se podrá aprobar.
              </p>
              <Link href="/admin/solicitudes" className="boton boton-secundario">
                Ver solicitudes
              </Link>
            </div>
          )}
          <FormularioRenovar
            key={`renovar-${prestamo.ciclo}`}
            prestamo={prestamo}
            hoy={hoy}
            caja={caja}
            alGuardar={alGuardar}
          />
        </>
      )}

      {deshacer && !corrigiendo && (
        <Ultima
          prestamoId={prestamo.id}
          ultima={deshacer}
          enfocar={cancelada}
          alCorregir={
            inactivo
              ? undefined
              : () => {
                  setCorrigiendo(true);
                  setCancelada(false);
                }
          }
        />
      )}
    </>
  );
}

/** La última renovación, sin abonos: se corrige o se deshace. */
function Ultima({
  prestamoId,
  ultima: { fecha, entregado, saldoAnterior },
  enfocar,
  alCorregir,
}: {
  prestamoId: string;
  ultima: UltimaRenovacion;
  /** Pone el foco en "Corregir la renovación" al aparecer. */
  enfocar: boolean;
  /** Sin él no se ofrece corregir (el trabajador del préstamo no está activo). */
  alCorregir?: () => void;
}) {
  const [estado, accion, enviando] = useActionState(deshacerRenovacionAccion, INICIAL_DESHACER);
  const botonCorregir = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (enfocar) botonCorregir.current?.focus();
  }, [enfocar]);
  return (
    <section className={estilos.deshacer} aria-labelledby="deshacer-titulo">
      <h2 id="deshacer-titulo">Última renovación</h2>
      <p className={estilos.dato}>
        El {fechaLarga(fecha)} le entregaste{" "}
        <span className="cifra">{formatearPesos(entregado)}</span> cuando debía{" "}
        <span className="cifra">{formatearPesos(saldoAnterior)}</span>.
      </p>
      {alCorregir && (
        <>
          <p className={estilos.dato}>
            Si quedó mal lo entregado, la fecha, el plazo o el interés, corrígela aquí. Solo se
            puede mientras no tenga abonos.
          </p>
          <button
            ref={botonCorregir}
            type="button"
            className={`boton boton-secundario ${estilos.corregir}`}
            onClick={alCorregir}
          >
            Corregir la renovación
          </button>
        </>
      )}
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
