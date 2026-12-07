"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { cedulaAlEditar } from "@/lib/ingreso";
import {
  CAMPOS_CLIENTE,
  LARGO_MAXIMO,
  validarCliente,
  type CampoCliente,
  type ErroresCliente,
} from "@/lib/cliente";
import { crearClienteAccion, type EstadoNuevoCliente } from "../acciones";
import estilos from "../clientes.module.css";

const VACIO: Record<CampoCliente, string> = {
  cedula: "",
  nombre: "",
  telefono: "",
  direccion: "",
  barrio: "",
};

const INICIAL: EstadoNuevoCliente = { estado: "inicial" };

interface DefinicionCampo {
  etiqueta: string;
  ayuda?: string;
  entrada: React.InputHTMLAttributes<HTMLInputElement>;
}

const DEFINICION: Record<CampoCliente, DefinicionCampo> = {
  cedula: {
    etiqueta: "Cédula",
    ayuda: "Su PIN para consultar la cuenta serán los últimos 4 números.",
    entrada: { inputMode: "numeric", placeholder: "1.053.456.789", autoComplete: "off" },
  },
  nombre: {
    etiqueta: "Nombre completo",
    entrada: { autoComplete: "off", autoCapitalize: "words", maxLength: LARGO_MAXIMO.nombre },
  },
  telefono: {
    etiqueta: "Teléfono",
    entrada: { type: "tel", inputMode: "tel", placeholder: "300 123 4567", autoComplete: "off" },
  },
  direccion: {
    etiqueta: "Dirección",
    entrada: {
      placeholder: "Calle 10 # 4-20",
      autoComplete: "off",
      maxLength: LARGO_MAXIMO.direccion,
    },
  },
  barrio: {
    etiqueta: "Barrio",
    entrada: { autoComplete: "off", autoCapitalize: "words", maxLength: LARGO_MAXIMO.barrio },
  },
};

function enfocarPrimero(errores: ErroresCliente) {
  const primero = CAMPOS_CLIENTE.find((c) => errores[c]);
  if (primero) document.getElementById(`cliente-${primero}`)?.focus();
}

export function FormularioCliente() {
  const [estado, accion, enviando] = useActionState(crearClienteAccion, INICIAL);
  const [valores, setValores] = useState(VACIO);
  // Errores que encontró el navegador antes de enviar; si no hay, se muestran los del servidor.
  const [erroresLocales, setErroresLocales] = useState<ErroresCliente | null>(null);
  // Campos corregidos desde el último envío: su error ya no se muestra.
  const [corregidos, setCorregidos] = useState<ReadonlySet<CampoCliente>>(new Set());
  // El aviso de "creado" se cierra al empezar otro cliente.
  const [otro, setOtro] = useState<string | null>(null);
  const tituloCreado = useRef<HTMLHeadingElement>(null);

  // Respuesta del servidor: el foco va al aviso de "creado" o al primer campo con error (su
  // mensaje se lee por aria-describedby).
  useEffect(() => {
    if (estado.estado === "creado") tituloCreado.current?.focus();
    if (estado.estado === "error") enfocarPrimero(estado.errores);
  }, [estado]);

  if (estado.estado === "creado" && otro !== estado.id) {
    return (
      <section className={`panel ${estilos.creado}`}>
        <h2 ref={tituloCreado} tabIndex={-1}>
          Cliente registrado
        </h2>
        <p>
          <b>{estado.nombre}</b> ya está en tu cartera. Para consultar su cuenta entra con su cédula
          y el PIN <b className="cifra">{estado.pin}</b> (los últimos 4 números de la cédula).
        </p>
        <div className={estilos.acciones}>
          <button
            type="button"
            className="boton"
            onClick={() => {
              setValores(VACIO);
              setErroresLocales(null);
              setCorregidos(new Set());
              setOtro(estado.id);
            }}
          >
            Registrar otro cliente
          </button>
          <Link href="/admin/clientes" className="boton boton-secundario">
            Ver clientes
          </Link>
        </div>
      </section>
    );
  }

  const recibidos: ErroresCliente =
    erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const errores: ErroresCliente = Object.fromEntries(
    Object.entries(recibidos).filter(([c]) => !corregidos.has(c as CampoCliente)),
  );
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;

  function cambiar(campo: CampoCliente, e: React.ChangeEvent<HTMLInputElement>) {
    const v =
      campo === "cedula"
        ? cedulaAlEditar(
            valores.cedula,
            e.target.value,
            e.target.selectionStart ?? e.target.value.length,
            (e.nativeEvent as InputEvent).inputType === "deleteContentForward",
          )
        : e.target.value;
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    if (errores[campo]) setCorregidos((anterior) => new Set(anterior).add(campo));
  }

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const r = validarCliente(valores);
    setCorregidos(new Set());
    if (!r.ok) {
      e.preventDefault();
      setErroresLocales(r.errores);
      enfocarPrimero(r.errores);
      return;
    }
    // Pasa al servidor, que valida otra vez; desde aquí se muestran sus errores.
    setErroresLocales(null);
  }

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`panel ${estilos.formulario}`}
    >
      {CAMPOS_CLIENTE.map((campo) => {
        const d = DEFINICION[campo];
        const error = errores[campo];
        const id = `cliente-${campo}`;
        const descripcion = [d.ayuda && `${id}-ayuda`, error && `${id}-error`]
          .filter(Boolean)
          .join(" ");
        return (
          <div key={campo} className="campo">
            <label htmlFor={id}>{d.etiqueta}</label>
            <input
              id={id}
              name={campo}
              {...d.entrada}
              value={valores[campo]}
              onChange={(e) => cambiar(campo, e)}
              aria-invalid={error ? true : undefined}
              aria-describedby={descripcion || undefined}
              className={campo === "cedula" ? estilos.cedula : undefined}
            />
            {d.ayuda && (
              <small id={`${id}-ayuda`} className={estilos.ayuda}>
                {d.ayuda}
              </small>
            )}
            {error && (
              <small id={`${id}-error`} className={estilos.error}>
                {error}
              </small>
            )}
          </div>
        );
      })}

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}

      <div className={estilos.acciones}>
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar cliente"}
        </button>
        <Link href="/admin/clientes" className="boton boton-secundario">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
