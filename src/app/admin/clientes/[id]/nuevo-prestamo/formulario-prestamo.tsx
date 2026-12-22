"use client";
// Préstamo nuevo para un cliente que ya existe (R-02, R-03; T-07d): los mismos campos y el mismo
// resumen del alta (T-07b), con un paso de revisar y confirmar como la renovación (T-04).
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import type { CajaParaPrestar } from "@/lib/caja";
import {
  CAMPOS_PRESTAMO,
  validarPrestamo,
  type CampoPrestamo,
  type ErroresPrestamo,
  type FormularioPrestamo,
  type PrestamoNuevo,
} from "@/lib/nuevo-prestamo";
import { fechaEnColombia, formatearPesos, TASA_POR_DEFECTO } from "@/lib/prestamo";
import { TASA_CLIENTE_TRABAJADOR_POR_DEFECTO, TASA_DUENO_POR_DEFECTO } from "@/lib/reparto";
import { fechaLarga, textoCuotas } from "@/lib/resumen";
import type { ClienteParaPrestamo } from "@/lib/servidor/clientes";
import { CamposPrestamo, idCampoPrestamo, ResumenPrestamo } from "../../campos-prestamo";
import estilos from "../../clientes.module.css";
import { crearPrestamoAccion, type EstadoNuevoPrestamo } from "./acciones";

const INICIAL: EstadoNuevoPrestamo = { estado: "inicial" };

function enfocarPrimero(errores: ErroresPrestamo) {
  const primero = CAMPOS_PRESTAMO.find((c) => errores[c]);
  if (primero) document.getElementById(idCampoPrestamo(primero))?.focus();
}

/** Lo que viaja al confirmar: el trabajador no, porque el servidor lo lee del cliente. */
const CAMPOS_ENVIADOS = CAMPOS_PRESTAMO.filter((c) => c !== "trabajador");

/**
 * Valores iniciales: del dueño, al 10 %; de un trabajador, el cliente al 20 % y tú al 10 % (R-15),
 * como en el alta. El desembolso toma la fecha de hoy en el navegador (ver el efecto).
 */
function valoresIniciales(trabajadorId: string | null): Required<FormularioPrestamo> {
  return {
    monto: "",
    meses: "3",
    frecuencia: "semanal",
    tasa: String((trabajadorId ? TASA_CLIENTE_TRABAJADOR_POR_DEFECTO : TASA_POR_DEFECTO) / 100),
    desembolso: "",
    trabajador: trabajadorId ?? "",
    tasaDueno: trabajadorId ? String(TASA_DUENO_POR_DEFECTO / 100) : "",
  };
}

export function FormularioPrestamo({
  cliente,
  caja,
}: {
  cliente: ClienteParaPrestamo;
  caja: Promise<CajaParaPrestar | null>;
}) {
  // El cliente y el dueño que se ve aquí van atados a la acción (guía de Next, Forms: `bind`); el
  // servidor valida los dos, lee de la base el cliente y su dueño, y no guarda si el dueño cambió.
  const [estado, accion, enviando] = useActionState(
    crearPrestamoAccion.bind(null, cliente.id, cliente.trabajador?.id ?? null),
    INICIAL,
  );
  const [valores, setValores] = useState(() => valoresIniciales(cliente.trabajador?.id ?? null));
  const [hoy, setHoy] = useState("");
  // Lo revisado con la fecha del momento de revisar (la página pudo quedar abierta de un día a otro).
  const [revisado, setRevisado] = useState<PrestamoNuevo | null>(null);
  const [erroresLocales, setErroresLocales] = useState<ErroresPrestamo | null>(null);
  const aviso = useRef<HTMLHeadingElement>(null);

  // La fecha de hoy se toma en el navegador, como en el alta: con cacheComponents, leer la hora
  // durante el prerender no está permitido.
  useEffect(() => {
    const fecha = fechaEnColombia(new Date());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setHoy(fecha);
    setValores((v) => (v.desembolso ? v : { ...v, desembolso: fecha }));
  }, []);

  // Si el servidor rechaza, se vuelve a los campos para corregir.
  const [estadoVisto, setEstadoVisto] = useState(estado);
  if (estado !== estadoVisto) {
    setEstadoVisto(estado);
    if (estado.estado === "error") setRevisado(null);
  }

  useEffect(() => {
    if (estado.estado === "creado") aviso.current?.focus();
    if (estado.estado === "error") enfocarPrimero(estado.errores);
  }, [estado]);

  const fichaHref = `/admin/clientes/${cliente.id}`;

  if (estado.estado === "creado") {
    return (
      <section className={`panel ${estilos.creado}`} aria-labelledby="prestamo-creado">
        <h2 id="prestamo-creado" ref={aviso} tabIndex={-1}>
          Préstamo registrado
        </h2>
        <p>
          <b>{cliente.nombre}</b> tiene un préstamo nuevo.
        </p>
        <ResumenPrestamo resumen={estado.resumen} />
        <div className={estilos.acciones}>
          <Link href={fichaHref} className="boton">
            Ver la ficha
          </Link>
          <Link
            href={`/admin/abonar?prestamo=${estado.prestamoId}`}
            className="boton boton-secundario"
          >
            Registrar un abono
          </Link>
        </div>
      </section>
    );
  }

  const errores: ErroresPrestamo =
    erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const vista = hoy ? validarPrestamo(valores, hoy) : null;

  function cambiar(campo: CampoPrestamo, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    setErroresLocales(null);
  }

  /** Los puntos de miles al salir del monto: no es una corrección, los errores se quedan. */
  function formatearMonto(monto: string) {
    setValores((anterior) => ({ ...anterior, monto }));
  }

  function revisar() {
    const r = validarPrestamo(valores, fechaEnColombia(new Date()));
    if (!r.ok) {
      setErroresLocales(r.errores);
      enfocarPrimero(r.errores);
      return;
    }
    setErroresLocales(null);
    setRevisado(r.valor);
  }

  return (
    <form action={accion} noValidate className={`panel ${estilos.formulario} ${campos.formulario}`}>
      {!revisado ? (
        <>
          <CamposPrestamo
            valores={valores}
            errores={errores}
            hoy={hoy}
            vista={vista}
            caja={caja}
            alCambiar={cambiar}
            alFormatear={formatearMonto}
          />
          {mensaje && (
            <p className="aviso-error" role="alert">
              {mensaje}
            </p>
          )}
          <div className={estilos.acciones}>
            <button type="button" className="boton" onClick={revisar} disabled={!hoy}>
              Revisar préstamo
            </button>
            <Link href={fichaHref} className="boton boton-secundario">
              Cancelar
            </Link>
          </div>
        </>
      ) : (
        <>
          {CAMPOS_ENVIADOS.map((c) => (
            <input key={c} type="hidden" name={c} value={valores[c]} />
          ))}
          <p className={estilos.confirmar}>
            Le prestas <b className="cifra">{formatearPesos(revisado.calculo.capital)}</b> a{" "}
            {cliente.nombre} el {fechaLarga(revisado.desembolso)}. Paga{" "}
            <b className="cifra">{formatearPesos(revisado.calculo.total)}</b> en{" "}
            {textoCuotas(revisado.calculo.numeroCuotas, revisado.datos.frecuencia)}{" "}
            <b className="cifra">{formatearPesos(revisado.calculo.valorCuota)}</b>
            {revisado.calculo.ultimaCuota !== revisado.calculo.valorCuota && (
              <> (la última de {formatearPesos(revisado.calculo.ultimaCuota)})</>
            )}
            , desde el {fechaLarga(revisado.cuotas[0].vence)}.
            {revisado.trabajadorId !== null && cliente.trabajador && (
              <>
                {" "}
                Es de {cliente.trabajador.nombre}: tu ganancia es{" "}
                <b className="cifra">{formatearPesos(revisado.interesDueno)}</b> y la de él{" "}
                <b className="cifra">
                  {formatearPesos(revisado.calculo.interes - revisado.interesDueno)}
                </b>
                .
              </>
            )}
          </p>
          <div className={estilos.acciones}>
            <button type="submit" className="boton" disabled={enviando}>
              {enviando ? "Guardando…" : "Confirmar préstamo"}
            </button>
            <button
              type="button"
              className="boton boton-secundario"
              disabled={enviando}
              onClick={() => setRevisado(null)}
            >
              Corregir
            </button>
          </div>
        </>
      )}
    </form>
  );
}
