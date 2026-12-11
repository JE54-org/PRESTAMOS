"use client";

import { useActionState, useState } from "react";
import campos from "@/components/campos.module.css";
import { CONTRASENA_MINIMA, validarAcceso, type ErroresAcceso } from "@/lib/acceso";
import { guardarAccesoAccion, type EstadoAcceso } from "./acciones-acceso";
import estilos from "./trabajadores.module.css";

const INICIAL: EstadoAcceso = { estado: "inicial" };

/**
 * Acceso del trabajador a su área (R-16): crearle el usuario con correo y contraseña o, si ya lo
 * tiene, cambiarle la contraseña. `correo`: el de su usuario, o null si todavía no tiene acceso.
 */
export function FormularioAcceso({
  trabajadorId,
  nombre,
  correo,
}: {
  trabajadorId: string;
  nombre: string;
  correo: string | null;
}) {
  const [estado, accion, enviando] = useActionState(guardarAccesoAccion, INICIAL);
  const [valores, setValores] = useState({ correo: "", contrasena: "" });
  const [erroresLocales, setErroresLocales] = useState<ErroresAcceso | null>(null);
  const [atendido, setAtendido] = useState(0);
  const tieneAcceso = correo !== null;
  const p = `acceso-${trabajadorId}`;

  // Tras guardar, la contraseña no se queda escrita en la pantalla.
  if (estado.estado === "guardado" && atendido !== estado.vez) {
    setAtendido(estado.vez);
    setValores({ correo: "", contrasena: "" });
  }

  const errores = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const r = validarAcceso(valores, tieneAcceso);
    if (!r.ok) {
      e.preventDefault();
      setErroresLocales(r.errores);
      return;
    }
    setErroresLocales(null);
  }

  return (
    <details className={estilos.acceso} open={estado.estado === "error" || undefined}>
      <summary>
        {/* Un solo bloque de texto: el summary es flex y separaría las palabras del correo. */}
        <span>
          {tieneAcceso ? (
            <>
              Entra a su área con <b>{correo}</b>
            </>
          ) : (
            "Darle acceso a su área"
          )}
        </span>
      </summary>
      <form
        action={accion}
        onSubmit={antesDeEnviar}
        noValidate
        className={`${estilos.formAcceso} ${campos.formulario}`}
      >
        <input type="hidden" name="trabajador" value={trabajadorId} />
        <input type="hidden" name="modo" value={tieneAcceso ? "contrasena" : "crear"} />
        {!tieneAcceso && (
          <div className="campo">
            <label htmlFor={`${p}-correo`}>Correo de {nombre}</label>
            <input
              id={`${p}-correo`}
              name="correo"
              type="email"
              inputMode="email"
              autoComplete="off"
              value={valores.correo}
              onChange={(e) => setValores((v) => ({ ...v, correo: e.target.value }))}
              aria-invalid={errores.correo ? true : undefined}
              aria-describedby={errores.correo ? `${p}-correo-error` : undefined}
            />
            {errores.correo && (
              <small id={`${p}-correo-error`} className={campos.error}>
                {errores.correo}
              </small>
            )}
          </div>
        )}
        <div className="campo">
          <label htmlFor={`${p}-contrasena`}>
            {tieneAcceso ? "Contraseña nueva" : "Contraseña"}
          </label>
          <input
            id={`${p}-contrasena`}
            name="contrasena"
            type="text"
            autoComplete="new-password"
            spellCheck={false}
            value={valores.contrasena}
            onChange={(e) => setValores((v) => ({ ...v, contrasena: e.target.value }))}
            aria-invalid={errores.contrasena ? true : undefined}
            aria-describedby={`${p}-contrasena-ayuda${errores.contrasena ? ` ${p}-contrasena-error` : ""}`}
          />
          <small id={`${p}-contrasena-ayuda`} className={campos.ayuda}>
            Mínimo {CONTRASENA_MINIMA} letras o números. Dásela tú en persona.
          </small>
          {errores.contrasena && (
            <small id={`${p}-contrasena-error`} className={campos.error}>
              {errores.contrasena}
            </small>
          )}
        </div>
        {mensaje && (
          <p className="aviso-error" role="alert">
            {mensaje}
          </p>
        )}
        {estado.estado === "guardado" && erroresLocales === null && (
          <p className={estilos.guardado} role="status">
            {estado.creado
              ? `Listo: ${nombre} ya puede entrar con su correo y esa contraseña.`
              : "Listo: la contraseña quedó cambiada."}
          </p>
        )}
        <button type="submit" className="boton boton-secundario" disabled={enviando}>
          {enviando ? "Guardando…" : tieneAcceso ? "Cambiar la contraseña" : "Crear el acceso"}
        </button>
      </form>
    </details>
  );
}
