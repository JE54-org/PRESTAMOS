"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import { NOTA_MAXIMA } from "@/lib/caja";
import { errorContraDeuda, validarPago, type CampoPago, type ErroresPago } from "@/lib/liquidacion";
import { fechaEnColombia, formatearPesos, leerPesos } from "@/lib/prestamo";
import { registrarPagoAccion, type EstadoPago } from "./acciones";
import estilos from "./caja.module.css";

const INICIAL: EstadoPago = { estado: "inicial" };
const CAMPOS: readonly CampoPago[] = ["monto", "fecha", "nota"];
const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

interface Props {
  trabajadorId: string;
  nombre: string;
  /** Lo que se le debe hoy (lo pone el servidor). */
  deuda: number;
}

/** Pagarle a un trabajador lo que se le debe, o una parte (R-18). */
export function FormularioPago({ trabajadorId, nombre, deuda }: Props) {
  const [estado, accion, enviando] = useActionState(registrarPagoAccion, INICIAL);
  const [monto, setMonto] = useState(MILES.format(Math.max(0, deuda)));
  const [fecha, setFecha] = useState("");
  const [hoy, setHoy] = useState("");
  const [nota, setNota] = useState("");
  const [erroresLocales, setErroresLocales] = useState<ErroresPago | null>(null);
  const aviso = useRef<HTMLParagraphElement>(null);
  const prefijo = `pago-${trabajadorId}`;

  // La fecha de hoy se toma en el navegador (con cacheComponents no se lee la hora al prerenderizar).
  useEffect(() => {
    const dia = fechaEnColombia(new Date());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setHoy(dia);
    setFecha((f) => f || dia);
  }, []);

  useEffect(() => {
    if (estado.estado === "error") {
      const primero = CAMPOS.find((c) => estado.errores[c]);
      if (primero) document.getElementById(`${prefijo}-${primero}`)?.focus();
    }
    if (estado.estado === "guardado") aviso.current?.focus();
  }, [estado, prefijo]);

  // Tras un pago, el servidor manda la deuda nueva: el monto sugerido pasa a ser esa.
  const [deudaVista, setDeudaVista] = useState(deuda);
  if (deuda !== deudaVista) {
    setDeudaVista(deuda);
    setMonto(MILES.format(Math.max(0, deuda)));
  }

  const errores: ErroresPago = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const guardado = estado.estado === "guardado" && erroresLocales === null ? estado : null;

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const r = validarPago(
      { trabajador: trabajadorId, monto, fecha, nota },
      fechaEnColombia(new Date()),
    );
    let locales: ErroresPago | null = r.ok ? null : r.errores;
    if (r.ok) {
      const excede = errorContraDeuda(r.valor.valor, deuda);
      if (excede) locales = { monto: excede };
    }
    if (locales) {
      e.preventDefault();
      setErroresLocales(locales);
      const primero = CAMPOS.find((c) => locales[c]);
      if (primero) document.getElementById(`${prefijo}-${primero}`)?.focus();
      return;
    }
    setErroresLocales(null);
  }

  function formatearMonto() {
    try {
      const pesos = leerPesos(monto);
      if (pesos > 0) setMonto(MILES.format(pesos));
    } catch {
      // Se deja como está: al enviar, el error explica qué corregir.
    }
  }

  const describir = (campo: CampoPago) =>
    errores[campo] ? `${prefijo}-${campo}-error` : undefined;
  const errorDe = (campo: CampoPago) =>
    errores[campo] ? (
      <small id={`${prefijo}-${campo}-error`} className={campos.error}>
        {errores[campo]}
      </small>
    ) : null;

  const avisoGuardado = guardado && (
    <p ref={aviso} tabIndex={-1} role="status" className={estilos.guardado}>
      Se guardó el pago de <b className="cifra">{formatearPesos(guardado.valor)}</b> a {nombre}.
    </p>
  );

  if (deuda <= 0) {
    return (
      <>
        {avisoGuardado}
        <p className={estilos.vacio}>
          {deuda < 0
            ? `Le adelantaste ${formatearPesos(-deuda)}: se descuenta de lo que gane cuando se cierren sus préstamos.`
            : "Está al día: no se le debe nada por préstamos cerrados."}
        </p>
      </>
    );
  }

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`${estilos.formulario} ${campos.formulario}`}
      aria-label={`Pagarle a ${nombre}`}
    >
      <input type="hidden" name="trabajador" value={trabajadorId} />
      <div className="campo">
        <label htmlFor={`${prefijo}-monto`}>Monto a pagar</label>
        <div className={campos.conPrefijo}>
          <span aria-hidden="true">$</span>
          <input
            id={`${prefijo}-monto`}
            name="monto"
            inputMode="numeric"
            autoComplete="off"
            value={monto}
            onChange={(e) => {
              setMonto(e.target.value);
              setErroresLocales(null);
            }}
            onBlur={formatearMonto}
            aria-invalid={errores.monto ? true : undefined}
            aria-describedby={describir("monto")}
          />
        </div>
        {errorDe("monto")}
      </div>

      <div className="campo">
        <label htmlFor={`${prefijo}-fecha`}>Fecha</label>
        <input
          id={`${prefijo}-fecha`}
          name="fecha"
          type="date"
          max={hoy || undefined}
          value={fecha}
          onChange={(e) => {
            setFecha(e.target.value);
            setErroresLocales(null);
          }}
          aria-invalid={errores.fecha ? true : undefined}
          aria-describedby={describir("fecha")}
        />
        {errorDe("fecha")}
      </div>

      <div className="campo">
        <label htmlFor={`${prefijo}-nota`}>
          Nota <span className={campos.ayuda}>(opcional)</span>
        </label>
        <input
          id={`${prefijo}-nota`}
          name="nota"
          autoComplete="off"
          maxLength={NOTA_MAXIMA}
          placeholder="Ej.: liquidación de la semana"
          value={nota}
          onChange={(e) => {
            setNota(e.target.value);
            setErroresLocales(null);
          }}
          aria-invalid={errores.nota ? true : undefined}
          aria-describedby={describir("nota")}
        />
        {errorDe("nota")}
      </div>

      {errores.trabajador && (
        <p className="aviso-error" role="alert">
          {errores.trabajador}
        </p>
      )}
      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}
      {avisoGuardado}

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Guardando…" : `Pagarle a ${nombre}`}
      </button>
    </form>
  );
}
