"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import {
  CAMPOS_META,
  NOMBRE_META_MAXIMO,
  validarMeta,
  type CampoMeta,
  type ErroresMeta,
  type FormularioMeta as Valores,
  type Meta,
} from "@/lib/meta";
import { fechaEnColombia, leerPesos } from "@/lib/prestamo";
import { guardarMetaAccion, type EstadoMeta } from "./acciones";
import estilos from "./metas.module.css";

const INICIAL: EstadoMeta = { estado: "inicial" };
const VACIO: Valores = { nombre: "", monto: "", fechaLimite: "" };
const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

const valoresDe = (meta?: Meta): Valores =>
  meta
    ? { nombre: meta.nombre, monto: MILES.format(meta.monto), fechaLimite: meta.fechaLimite }
    : VACIO;

function enfocarPrimero(prefijo: string, errores: ErroresMeta) {
  const primero = CAMPOS_META.find((c) => errores[c]);
  if (primero) document.getElementById(`${prefijo}-${primero}`)?.focus();
}

/**
 * Crea una meta o, con `meta`, la edita. Al editar, `alTerminar` cierra el formulario después de
 * guardar o al cancelar.
 */
export function FormularioMeta({ meta, alTerminar }: { meta?: Meta; alTerminar?: () => void }) {
  const [estado, accion, enviando] = useActionState(guardarMetaAccion, INICIAL);
  const [valores, setValores] = useState<Valores>(() => valoresDe(meta));
  const [hoy, setHoy] = useState("");
  // Errores del navegador antes de enviar; si no hay, se muestran los del servidor.
  const [erroresLocales, setErroresLocales] = useState<ErroresMeta | null>(null);
  const [corregidos, setCorregidos] = useState<ReadonlySet<CampoMeta>>(new Set());
  // Último guardado ya atendido (para limpiar el formulario una sola vez por guardado).
  const [atendido, setAtendido] = useState(0);
  const aviso = useRef<HTMLParagraphElement>(null);
  const prefijo = meta ? `meta-${meta.id}` : "meta-nueva";

  // La fecha de hoy se toma en el navegador: con cacheComponents, leer la hora durante el
  // prerender no está permitido (node_modules/next/dist/docs/messages/next-prerender-current-time-client.md).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor que solo existe en el navegador
    setHoy(fechaEnColombia(new Date()));
  }, []);

  useEffect(() => {
    if (estado.estado === "error") enfocarPrimero(prefijo, estado.errores);
    if (estado.estado === "guardada") {
      if (alTerminar) alTerminar();
      else aviso.current?.focus();
    }
  }, [estado, alTerminar, prefijo]);

  // Tras crear, el formulario queda limpio para la siguiente meta.
  if (estado.estado === "guardada" && atendido !== estado.vez) {
    setAtendido(estado.vez);
    if (!meta) setValores(VACIO);
    setCorregidos(new Set());
  }

  const recibidos = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const errores: ErroresMeta = Object.fromEntries(
    Object.entries(recibidos).filter(([c]) => !corregidos.has(c as CampoMeta)),
  );
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const guardada = estado.estado === "guardada" && erroresLocales === null ? estado : null;

  function cambiar(campo: CampoMeta, v: string) {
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
    const r = validarMeta(valores, fechaEnColombia(new Date()), meta?.fechaLimite);
    setCorregidos(new Set());
    if (!r.ok) {
      e.preventDefault();
      setErroresLocales(r.errores);
      enfocarPrimero(prefijo, r.errores);
      return;
    }
    setErroresLocales(null);
  }

  const describir = (campo: CampoMeta) =>
    errores[campo] ? `${prefijo}-${campo}-error` : undefined;
  const errorDe = (campo: CampoMeta) =>
    errores[campo] ? (
      <small id={`${prefijo}-${campo}-error`} className={campos.error}>
        {errores[campo]}
      </small>
    ) : null;
  const titulo = `${prefijo}-titulo`;
  // Al editar una meta vencida se puede conservar su fecha (como en validarMeta y en la base).
  const vencida = Boolean(hoy && meta && meta.fechaLimite < hoy);

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`${meta ? "" : "panel "}${estilos.formulario} ${campos.formulario}`}
      aria-labelledby={titulo}
    >
      <h2 id={titulo}>{meta ? "Editar meta" : "Nueva meta"}</h2>
      {meta && <input type="hidden" name="id" value={meta.id} />}

      <div className="campo">
        <label htmlFor={`${prefijo}-nombre`}>Nombre</label>
        <input
          id={`${prefijo}-nombre`}
          name="nombre"
          autoComplete="off"
          maxLength={NOMBRE_META_MAXIMO}
          placeholder="Ej.: Arranque 2027"
          value={valores.nombre}
          onChange={(e) => cambiar("nombre", e.target.value)}
          aria-invalid={errores.nombre ? true : undefined}
          aria-describedby={describir("nombre")}
        />
        {errorDe("nombre")}
      </div>

      <div className="campo">
        <label htmlFor={`${prefijo}-monto`}>Monto de la meta</label>
        <div className={campos.conPrefijo}>
          <span aria-hidden="true">$</span>
          <input
            id={`${prefijo}-monto`}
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
        <label htmlFor={`${prefijo}-fechaLimite`}>Fecha límite</label>
        <input
          id={`${prefijo}-fechaLimite`}
          name="fechaLimite"
          type="date"
          min={hoy || undefined}
          value={valores.fechaLimite}
          onChange={(e) => cambiar("fechaLimite", e.target.value)}
          aria-invalid={errores.fechaLimite ? true : undefined}
          aria-describedby={describir("fechaLimite")}
        />
        {vencida && !errores.fechaLimite && (
          <small className={campos.ayuda}>
            Esta meta ya venció: puedes dejar su fecha o elegir una desde hoy.
          </small>
        )}
        {errorDe("fechaLimite")}
      </div>

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}
      {guardada && !meta && (
        <p ref={aviso} tabIndex={-1} role="status" className={estilos.guardado}>
          La meta <b>{guardada.nombre}</b> quedó guardada. Su avance se ve en el panel.
        </p>
      )}

      <div className={estilos.botones}>
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Guardando…" : meta ? "Guardar cambios" : "Guardar meta"}
        </button>
        {alTerminar && (
          <button type="button" className="boton boton-secundario" onClick={alTerminar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
