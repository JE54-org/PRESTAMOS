"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import {
  NOTA_MAXIMA,
  validarMovimiento,
  type CampoMovimiento,
  type ErroresMovimiento,
  type FormularioMovimiento as Valores,
  type TipoMovimiento,
} from "@/lib/caja";
import { fechaEnColombia, formatearPesos, leerPesos } from "@/lib/prestamo";
import { registrarMovimientoAccion, type EstadoMovimiento } from "./acciones";
import estilos from "./caja.module.css";

const INICIAL: EstadoMovimiento = { estado: "inicial" };
const CAMPOS: readonly CampoMovimiento[] = ["tipo", "monto", "fecha", "nota"];
const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

const TIPOS: { valor: TipoMovimiento; nombre: string }[] = [
  { valor: "ingreso", nombre: "Ingreso" },
  { valor: "retiro", nombre: "Retiro" },
];

const vacio = (fecha: string): Valores => ({ tipo: "ingreso", monto: "", fecha, nota: "" });

function enfocarPrimero(errores: ErroresMovimiento) {
  const primero = CAMPOS.find((c) => errores[c]);
  if (primero) document.getElementById(`movimiento-${primero}`)?.focus();
}

export function FormularioMovimiento() {
  const [estado, accion, enviando] = useActionState(registrarMovimientoAccion, INICIAL);
  const [valores, setValores] = useState<Valores>(vacio(""));
  const [hoy, setHoy] = useState("");
  // Errores del navegador antes de enviar; si no hay, se muestran los del servidor.
  const [erroresLocales, setErroresLocales] = useState<ErroresMovimiento | null>(null);
  const [corregidos, setCorregidos] = useState<ReadonlySet<CampoMovimiento>>(new Set());
  // Último guardado ya atendido (para limpiar el formulario una sola vez por guardado).
  const [atendido, setAtendido] = useState(0);
  const aviso = useRef<HTMLParagraphElement>(null);

  // La fecha de hoy se toma en el navegador: con cacheComponents, leer la hora durante el
  // prerender no está permitido (node_modules/next/dist/docs/messages/next-prerender-current-time-client.md).
  useEffect(() => {
    const fecha = fechaEnColombia(new Date());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setHoy(fecha);
    setValores((v) => (v.fecha ? v : { ...v, fecha }));
  }, []);

  useEffect(() => {
    if (estado.estado === "error") enfocarPrimero(estado.errores);
    if (estado.estado === "guardado") aviso.current?.focus();
  }, [estado]);

  // Tras guardar, el formulario queda limpio para el siguiente movimiento.
  if (estado.estado === "guardado" && atendido !== estado.vez) {
    setAtendido(estado.vez);
    setValores(vacio(hoy || fechaEnColombia(new Date())));
    setCorregidos(new Set());
  }

  const recibidos = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const errores: ErroresMovimiento = Object.fromEntries(
    Object.entries(recibidos).filter(([c]) => !corregidos.has(c as CampoMovimiento)),
  );
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const guardado = estado.estado === "guardado" && erroresLocales === null ? estado : null;

  function cambiar(campo: CampoMovimiento, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    if (errores[campo]) setCorregidos((anterior) => new Set(anterior).add(campo));
  }

  function formatearMonto() {
    try {
      const pesos = leerPesos(valores.monto);
      if (pesos > 0) setValores((v) => ({ ...v, monto: MILES.format(pesos) }));
    } catch {
      // Se deja como está: al enviar, el error explica qué corregir.
    }
  }

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const r = validarMovimiento(valores, fechaEnColombia(new Date()));
    setCorregidos(new Set());
    if (!r.ok) {
      e.preventDefault();
      setErroresLocales(r.errores);
      enfocarPrimero(r.errores);
      return;
    }
    setErroresLocales(null);
  }

  const describir = (campo: CampoMovimiento) =>
    errores[campo] ? `movimiento-${campo}-error` : undefined;
  const errorDe = (campo: CampoMovimiento) =>
    errores[campo] ? (
      <small id={`movimiento-${campo}-error`} className={campos.error}>
        {errores[campo]}
      </small>
    ) : null;
  const esIngreso = valores.tipo !== "retiro";

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`panel ${estilos.formulario} ${campos.formulario}`}
      aria-labelledby="titulo-movimiento"
    >
      <h2 id="titulo-movimiento">Registrar dinero</h2>

      <fieldset className="campo" aria-describedby={describir("tipo")}>
        <legend className="solo-lector">Tipo de movimiento</legend>
        <div className={campos.segmentos}>
          {TIPOS.map((t, i) => (
            <label
              key={t.valor}
              className={valores.tipo === t.valor ? campos.segmentoActivo : undefined}
            >
              <input
                id={i === 0 ? "movimiento-tipo" : undefined}
                type="radio"
                name="tipo"
                value={t.valor}
                checked={valores.tipo === t.valor}
                onChange={() => cambiar("tipo", t.valor)}
              />
              {t.nombre}
            </label>
          ))}
        </div>
        {errorDe("tipo")}
      </fieldset>

      <div className="campo">
        <label htmlFor="movimiento-monto">Monto</label>
        <div className={campos.conPrefijo}>
          <span aria-hidden="true">$</span>
          <input
            id="movimiento-monto"
            name="monto"
            inputMode="numeric"
            autoComplete="off"
            value={valores.monto}
            onChange={(e) => cambiar("monto", e.target.value)}
            onBlur={formatearMonto}
            aria-invalid={errores.monto ? true : undefined}
            aria-describedby={describir("monto")}
          />
        </div>
        {errorDe("monto")}
      </div>

      <div className="campo">
        <label htmlFor="movimiento-fecha">Fecha</label>
        <input
          id="movimiento-fecha"
          name="fecha"
          type="date"
          max={hoy || undefined}
          value={valores.fecha}
          onChange={(e) => cambiar("fecha", e.target.value)}
          aria-invalid={errores.fecha ? true : undefined}
          aria-describedby={describir("fecha")}
        />
        {errorDe("fecha")}
      </div>

      <div className="campo">
        <label htmlFor="movimiento-nota">
          Nota <span className={campos.ayuda}>(opcional)</span>
        </label>
        <input
          id="movimiento-nota"
          name="nota"
          autoComplete="off"
          maxLength={NOTA_MAXIMA}
          placeholder={esIngreso ? "Ej.: ahorros, capital inicial" : "Ej.: gastos, pago"}
          value={valores.nota}
          onChange={(e) => cambiar("nota", e.target.value)}
          aria-invalid={errores.nota ? true : undefined}
          aria-describedby={describir("nota")}
        />
        {errorDe("nota")}
      </div>

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}
      {guardado && (
        <p ref={aviso} tabIndex={-1} role="status" className={estilos.guardado}>
          Se guardó el {guardado.tipo} de <b className="cifra">{formatearPesos(guardado.valor)}</b>.
        </p>
      )}

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Guardando…" : esIngreso ? "Guardar ingreso" : "Guardar retiro"}
      </button>
    </form>
  );
}
