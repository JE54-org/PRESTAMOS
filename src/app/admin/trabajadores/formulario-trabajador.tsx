"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import {
  CAMPOS_TRABAJADOR,
  NOMBRE_TRABAJADOR_MAXIMO,
  validarTrabajador,
  type CampoTrabajador,
  type DatosTrabajador,
  type ErroresTrabajador,
} from "@/lib/trabajador";
import { crearTrabajadorAccion, type EstadoNuevoTrabajador } from "./acciones";
import estilos from "./trabajadores.module.css";

const INICIAL: EstadoNuevoTrabajador = { estado: "inicial" };
const VACIO: DatosTrabajador = { nombre: "", telefono: "" };

function enfocarPrimero(errores: ErroresTrabajador) {
  const primero = CAMPOS_TRABAJADOR.find((c) => errores[c]);
  if (primero) document.getElementById(`trabajador-${primero}`)?.focus();
}

export function FormularioTrabajador() {
  const [estado, accion, enviando] = useActionState(crearTrabajadorAccion, INICIAL);
  const [valores, setValores] = useState(VACIO);
  // Errores del navegador antes de enviar; si no hay, se muestran los del servidor.
  const [erroresLocales, setErroresLocales] = useState<ErroresTrabajador | null>(null);
  const [corregidos, setCorregidos] = useState<ReadonlySet<CampoTrabajador>>(new Set());
  // Último guardado ya atendido (para limpiar el formulario una sola vez por guardado).
  const [atendido, setAtendido] = useState(0);
  const aviso = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (estado.estado === "error") enfocarPrimero(estado.errores);
    if (estado.estado === "creado") aviso.current?.focus();
  }, [estado]);

  // Tras guardar, el formulario queda limpio para el siguiente trabajador.
  if (estado.estado === "creado" && atendido !== estado.vez) {
    setAtendido(estado.vez);
    setValores(VACIO);
    setCorregidos(new Set());
  }

  const recibidos = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const errores: ErroresTrabajador = Object.fromEntries(
    Object.entries(recibidos).filter(([c]) => !corregidos.has(c as CampoTrabajador)),
  );
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const creado = estado.estado === "creado" && erroresLocales === null ? estado : null;

  function cambiar(campo: CampoTrabajador, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    if (errores[campo]) setCorregidos((anterior) => new Set(anterior).add(campo));
  }

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const r = validarTrabajador(valores);
    setCorregidos(new Set());
    if (!r.ok) {
      e.preventDefault();
      setErroresLocales(r.errores);
      enfocarPrimero(r.errores);
      return;
    }
    setErroresLocales(null);
  }

  const describir = (campo: CampoTrabajador) =>
    errores[campo] ? `trabajador-${campo}-error` : undefined;
  const errorDe = (campo: CampoTrabajador) =>
    errores[campo] ? (
      <small id={`trabajador-${campo}-error`} className={campos.error}>
        {errores[campo]}
      </small>
    ) : null;

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`panel ${estilos.formulario} ${campos.formulario}`}
      aria-labelledby="titulo-nuevo-trabajador"
    >
      <h2 id="titulo-nuevo-trabajador">Nuevo trabajador</h2>

      <div className="campo">
        <label htmlFor="trabajador-nombre">Nombre</label>
        <input
          id="trabajador-nombre"
          name="nombre"
          autoComplete="off"
          autoCapitalize="words"
          maxLength={NOMBRE_TRABAJADOR_MAXIMO}
          value={valores.nombre}
          onChange={(e) => cambiar("nombre", e.target.value)}
          aria-invalid={errores.nombre ? true : undefined}
          aria-describedby={describir("nombre")}
        />
        {errorDe("nombre")}
      </div>

      <div className="campo">
        <label htmlFor="trabajador-telefono">Teléfono</label>
        <input
          id="trabajador-telefono"
          name="telefono"
          type="tel"
          inputMode="tel"
          placeholder="300 123 4567"
          autoComplete="off"
          value={valores.telefono}
          onChange={(e) => cambiar("telefono", e.target.value)}
          aria-invalid={errores.telefono ? true : undefined}
          aria-describedby={describir("telefono")}
        />
        {errorDe("telefono")}
      </div>

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}
      {creado && (
        <p ref={aviso} tabIndex={-1} role="status" className={estilos.guardado}>
          <b>{creado.nombre}</b> quedó registrado. Ya puedes asignarle préstamos al crear un
          cliente.
        </p>
      )}

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Guardando…" : "Guardar trabajador"}
      </button>
    </form>
  );
}
