"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import {
  CAMPOS_COBRO,
  TEXTO_COBRO_MAXIMO,
  validarCobro,
  type CampoCobro,
  type ErroresCobro,
  type FormularioCobro,
  type OpcionCobro,
} from "@/lib/cobro-trabajador";
import { fechaEnColombia, formatearPesos, leerPesos } from "@/lib/prestamo";
import estilos from "../trabajador.module.css";
import { registrarPagoAccion, type EstadoRegistrarPago } from "./acciones";

const INICIAL: EstadoRegistrarPago = { estado: "inicial" };

const idCampo = (campo: CampoCobro) => `pago-${campo}`;

function enfocarPrimerError(errores: ErroresCobro) {
  const primero = CAMPOS_COBRO.find((c) => errores[c]);
  if (primero) document.getElementById(idCampo(primero))?.focus();
}

function describir(id: string, ayuda: boolean, error: string | undefined) {
  return [ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

function MensajeError({ id, texto }: { id: string; texto?: string }) {
  return texto ? (
    <small id={`${id}-error`} className={campos.error}>
      {texto}
    </small>
  ) : null;
}

/**
 * Registrar el pago de un cliente (R-16, T-14b). El pago queda pendiente hasta que el dueño lo
 * apruebe: no baja el saldo todavía. Se valida aquí con el tope y el desembolso del préstamo, en el
 * servidor y en la base.
 */
export function FormularioPago({ opciones }: { opciones: OpcionCobro[] }) {
  const [estado, accion, enviando] = useActionState(registrarPagoAccion, INICIAL);
  // Con un solo préstamo queda elegido de una vez.
  const prestamoInicial = opciones.length === 1 ? opciones[0].id : "";
  const [hoy, setHoy] = useState("");
  const [valores, setValores] = useState<FormularioCobro>({
    prestamo: prestamoInicial,
    monto: "",
    fecha: "",
    nota: "",
  });
  const [erroresLocales, setErroresLocales] = useState<ErroresCobro | null>(null);
  const [atendido, setAtendido] = useState(0);
  const aviso = useRef<HTMLParagraphElement>(null);

  // La fecha de hoy (Colombia) solo en el navegador; es la fecha del pago por defecto.
  useEffect(() => {
    const h = fechaEnColombia(new Date());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setHoy(h);
    setValores((v) => (v.fecha === "" ? { ...v, fecha: h } : v));
  }, []);

  useEffect(() => {
    if (estado.estado === "error") enfocarPrimerError(estado.errores);
    if (estado.estado === "registrado") aviso.current?.focus();
  }, [estado]);

  // Tras registrar, el formulario queda listo para el siguiente pago (misma fecha).
  if (estado.estado === "registrado" && atendido !== estado.vez) {
    setAtendido(estado.vez);
    setValores((v) => ({
      ...v,
      prestamo: prestamoInicial,
      monto: "",
      nota: "",
    }));
  }

  const elegido = opciones.find((o) => o.id === valores.prestamo);
  const errores = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const registrado = estado.estado === "registrado" && erroresLocales === null;

  function cambiar(campo: CampoCobro, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    if (errores[campo]) {
      setErroresLocales({ ...errores, [campo]: undefined });
    }
  }

  function formatearMonto() {
    try {
      const pesos = leerPesos(valores.monto);
      if (pesos > 0) cambiar("monto", pesos.toLocaleString("es-CO"));
    } catch {
      // Se deja como está: el error se muestra al enviar.
    }
  }

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const r = validarCobro(valores, { hoy: hoy || fechaEnColombia(new Date()), prestamo: elegido });
    if (!r.ok) {
      e.preventDefault();
      setErroresLocales(r.errores);
      enfocarPrimerError(r.errores);
      return;
    }
    setErroresLocales(null);
  }

  if (opciones.length === 0) {
    return (
      <section className={`panel ${estilos.formulario}`} aria-labelledby="titulo-registrar-pago">
        <h2 id="titulo-registrar-pago">Registrar un pago</h2>
        <p className={estilos.vacio}>
          No tienes préstamos con saldo por cobrar. Cuando el dueño apruebe un crédito tuyo, aquí
          registras lo que te paguen.
        </p>
      </section>
    );
  }

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`panel ${estilos.formulario} ${campos.formulario}`}
      aria-labelledby="titulo-registrar-pago"
    >
      <h2 id="titulo-registrar-pago">Registrar un pago</h2>
      <p className={estilos.detalle}>
        El pago queda pendiente hasta que el dueño lo apruebe cuando le entregues el dinero.
        Mientras tanto no baja el saldo del cliente.
      </p>

      <div className="campo">
        <label htmlFor={idCampo("prestamo")}>Cliente</label>
        <select
          id={idCampo("prestamo")}
          name="prestamo"
          className={campos.selector}
          value={valores.prestamo}
          onChange={(e) => cambiar("prestamo", e.target.value)}
          aria-invalid={errores.prestamo ? true : undefined}
          aria-describedby={describir(idCampo("prestamo"), false, errores.prestamo)}
        >
          {opciones.length > 1 && <option value="">Elige el cliente…</option>}
          {opciones.map((o) => (
            <option key={o.id} value={o.id}>
              {o.cliente}
              {o.barrio ? ` · ${o.barrio}` : ""} · debe {formatearPesos(o.saldo)}
            </option>
          ))}
        </select>
        <MensajeError id={idCampo("prestamo")} texto={errores.prestamo} />
      </div>

      {elegido && (
        <div className={estilos.vistaPrevia} aria-live="polite">
          <p>
            <small>Saldo</small>
            <b className="cifra">{formatearPesos(elegido.saldo)}</b>
          </p>
          <p>
            <small>Por aprobar</small>
            <b className="cifra">{formatearPesos(elegido.pendiente)}</b>
          </p>
          <p>
            <small>Puedes registrar hasta</small>
            <b className="cifra">{formatearPesos(elegido.tope)}</b>
          </p>
        </div>
      )}

      <div className="campo">
        <label htmlFor={idCampo("monto")}>Cuánto pagó</label>
        <div className={campos.conPrefijo}>
          <span aria-hidden="true">$</span>
          <input
            id={idCampo("monto")}
            name="monto"
            inputMode="numeric"
            autoComplete="off"
            value={valores.monto}
            onChange={(e) => cambiar("monto", e.target.value)}
            onBlur={formatearMonto}
            aria-invalid={errores.monto ? true : undefined}
            aria-describedby={describir(idCampo("monto"), false, errores.monto)}
          />
        </div>
        <MensajeError id={idCampo("monto")} texto={errores.monto} />
      </div>

      <div className="campo">
        <label htmlFor={idCampo("fecha")}>Fecha del pago</label>
        <input
          id={idCampo("fecha")}
          name="fecha"
          type="date"
          min={elegido?.desembolso}
          max={hoy || undefined}
          value={valores.fecha}
          onChange={(e) => cambiar("fecha", e.target.value)}
          aria-invalid={errores.fecha ? true : undefined}
          aria-describedby={describir(idCampo("fecha"), false, errores.fecha)}
        />
        <MensajeError id={idCampo("fecha")} texto={errores.fecha} />
      </div>

      <div className="campo">
        <label htmlFor={idCampo("nota")}>Nota para el dueño</label>
        <textarea
          id={idCampo("nota")}
          name="nota"
          rows={2}
          maxLength={TEXTO_COBRO_MAXIMO}
          className={estilos.texto}
          value={valores.nota}
          onChange={(e) => cambiar("nota", e.target.value)}
          aria-invalid={errores.nota ? true : undefined}
          aria-describedby={describir(idCampo("nota"), true, errores.nota)}
        />
        <small id={`${idCampo("nota")}-ayuda`} className={campos.ayuda}>
          Opcional: cómo pagó, si falta algo…
        </small>
        <MensajeError id={idCampo("nota")} texto={errores.nota} />
      </div>

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}
      {registrado && (
        <p ref={aviso} tabIndex={-1} className={estilos.exito} role="status">
          Pago registrado. Queda pendiente hasta que el dueño lo apruebe.
        </p>
      )}

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Registrando…" : "Registrar el pago"}
      </button>
    </form>
  );
}
