"use client";

import { useActionState, useEffect, useState } from "react";
import campos from "@/components/campos.module.css";
import {
  NOMBRE_DATO,
  validarCorreccion,
  type ErroresCambio,
  type EstadoCambio,
} from "@/lib/cambio-trabajador";
import {
  avisoPinNuevo,
  CAMPOS_CLIENTE,
  LARGO_MAXIMO,
  pinNuevoAlEditar,
  type DatosCliente,
} from "@/lib/cliente";
import { formatearCedula } from "@/lib/ingreso";
import { TEXTO_MAXIMO } from "@/lib/solicitud";
import { pedirCorreccionAccion } from "../acciones-cambios";
import { Enviada } from "../enviada";
import estilos from "../trabajador.module.css";

const INICIAL: EstadoCambio = { estado: "inicial" };
const CAMPOS = [...CAMPOS_CLIENTE, "nota"] as const;
type Campo = (typeof CAMPOS)[number];

const ENTRADA: Record<Campo, React.InputHTMLAttributes<HTMLInputElement>> = {
  cedula: { inputMode: "numeric" },
  nombre: { autoCapitalize: "words", maxLength: LARGO_MAXIMO.nombre },
  telefono: { type: "tel", inputMode: "tel" },
  direccion: { maxLength: LARGO_MAXIMO.direccion },
  barrio: { autoCapitalize: "words", maxLength: LARGO_MAXIMO.barrio },
  nota: { maxLength: TEXTO_MAXIMO },
};

const idCampo = (campo: Campo) => `corregir-${campo}`;

function enfocarPrimero(errores: ErroresCambio) {
  const primero = CAMPOS.find((c) => errores[c]);
  if (primero) document.getElementById(idCampo(primero))?.focus();
}

/** El trabajador pide corregir los datos de un cliente suyo (R-16, R-01; T-32). */
export function PedirCorreccion({ cliente }: { cliente: DatosCliente & { id: string } }) {
  const [estado, accion, enviando] = useActionState(pedirCorreccionAccion, INICIAL);
  const [valores, setValores] = useState({
    cedula: formatearCedula(cliente.cedula),
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    direccion: cliente.direccion,
    barrio: cliente.barrio,
    nota: "",
  });
  // Lo que encontró el navegador antes de enviar; si no hay, se muestra lo del servidor.
  const [locales, setLocales] = useState<{ errores: ErroresCambio; mensaje?: string } | null>(null);
  useEffect(() => {
    if (estado.estado === "error") enfocarPrimero(estado.errores);
  }, [estado]);

  if (estado.estado === "listo") {
    return <Enviada>Pediste corregir los datos de {cliente.nombre}.</Enviada>;
  }
  const { errores, mensaje } = locales ?? (estado.estado === "error" ? estado : { errores: {} });
  const pinNuevo = pinNuevoAlEditar(cliente.cedula, valores.cedula);

  function cambiar(campo: Campo, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    if (errores[campo] || mensaje) setLocales({ errores: { ...errores, [campo]: undefined } });
  }

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const r = validarCorreccion(valores, valores.nota, cliente);
    if (r.ok) {
      setLocales(null);
      return;
    }
    e.preventDefault();
    setLocales({ errores: r.errores, mensaje: r.mensaje });
    enfocarPrimero(r.errores);
  }

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`panel ${estilos.formulario} ${campos.formulario}`}
    >
      <input type="hidden" name="cliente" value={cliente.id} />
      {CAMPOS.map((campo) => {
        const id = idCampo(campo);
        const error = errores[campo];
        return (
          <div key={campo} className="campo">
            <label htmlFor={id}>
              {campo === "nota" ? "Nota para el dueño (opcional)" : NOMBRE_DATO[campo]}
            </label>
            <input
              id={id}
              name={campo}
              autoComplete="off"
              {...ENTRADA[campo]}
              value={valores[campo]}
              onChange={(e) => cambiar(campo, e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            {error && (
              <small id={`${id}-error`} className={campos.error}>
                {error}
              </small>
            )}
          </div>
        );
      })}
      {pinNuevo && (
        <p className={estilos.detalle} role="status">
          Si el dueño lo aprueba: {avisoPinNuevo(pinNuevo)}.
        </p>
      )}
      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}
      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Enviando…" : "Enviar solicitud"}
      </button>
    </form>
  );
}
