"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import { formatearCedula } from "@/lib/ingreso";
import {
  avisoPlazo,
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  opcionesPlazo,
  type Frecuencia,
} from "@/lib/prestamo";
import { TASA_CLIENTE_TRABAJADOR_POR_DEFECTO } from "@/lib/reparto";
import {
  CAMPOS_SOLICITUD,
  CLIENTE_NUEVO,
  TEXTO_MAXIMO,
  validarSolicitud,
  type CampoSolicitud,
  type ErroresSolicitud,
  type FormularioSolicitud as Valores,
} from "@/lib/solicitud";
import estilos from "../trabajador.module.css";
import { solicitarCreditoAccion, type EstadoSolicitar } from "./acciones";

const INICIAL: EstadoSolicitar = { estado: "inicial" };

const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "Semanal",
  quincenal: "Quincenal",
  mensual: "Mensual",
};

const PLURAL_FRECUENCIA: Record<Frecuencia, string> = {
  semanal: "semanales",
  quincenal: "quincenales",
  mensual: "mensuales",
};

const DATOS_CLIENTE: {
  campo: CampoSolicitud;
  etiqueta: string;
  entrada: React.InputHTMLAttributes<HTMLInputElement>;
}[] = [
  {
    campo: "cedula",
    etiqueta: "Cédula",
    entrada: { inputMode: "numeric", placeholder: "1.053.456.789" },
  },
  {
    campo: "nombre",
    etiqueta: "Nombre completo",
    entrada: { autoCapitalize: "words", maxLength: 80 },
  },
  {
    campo: "telefono",
    etiqueta: "Teléfono",
    entrada: { type: "tel", inputMode: "tel", placeholder: "300 123 4567" },
  },
  {
    campo: "direccion",
    etiqueta: "Dirección",
    entrada: { placeholder: "Calle 10 # 4-20", maxLength: 120 },
  },
  { campo: "barrio", etiqueta: "Barrio", entrada: { autoCapitalize: "words", maxLength: 60 } },
];

function vacio(clienteInicial: string): Valores {
  return {
    cliente: clienteInicial,
    cedula: "",
    nombre: "",
    telefono: "",
    direccion: "",
    barrio: "",
    monto: "",
    meses: "1",
    frecuencia: "semanal",
    tasa: String(TASA_CLIENTE_TRABAJADOR_POR_DEFECTO / 100),
    nota: "",
  };
}

const idCampo = (campo: CampoSolicitud) => `solicitud-${campo}`;

function describir(id: string, ayuda: string | undefined, error: string | undefined) {
  return [ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

function Mensajes({ id, ayuda, error }: { id: string; ayuda?: string; error?: string }) {
  return (
    <>
      {ayuda && (
        <small id={`${id}-ayuda`} className={campos.ayuda}>
          {ayuda}
        </small>
      )}
      {error && (
        <small id={`${id}-error`} className={campos.error}>
          {error}
        </small>
      )}
    </>
  );
}

export interface OpcionCliente {
  id: string;
  nombre: string;
}

export function FormularioSolicitud({ clientes }: { clientes: OpcionCliente[] }) {
  const clienteInicial = clientes.length === 0 ? CLIENTE_NUEVO : "";
  const [estado, accion, enviando] = useActionState(solicitarCreditoAccion, INICIAL);
  const [valores, setValores] = useState(() => vacio(clienteInicial));
  const [erroresLocales, setErroresLocales] = useState<ErroresSolicitud | null>(null);
  const [corregidos, setCorregidos] = useState<ReadonlySet<CampoSolicitud>>(new Set());
  const [atendido, setAtendido] = useState(0);
  // La fecha de hoy solo en el navegador (no en el prerender): la vista previa la necesita.
  const [hoy, setHoy] = useState("");
  const aviso = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setHoy(fechaEnColombia(new Date()));
  }, []);

  useEffect(() => {
    if (estado.estado === "error") {
      const primero = CAMPOS_SOLICITUD.find((c) => estado.errores[c]);
      if (primero) document.getElementById(idCampo(primero))?.focus();
    }
    if (estado.estado === "enviada") aviso.current?.focus();
  }, [estado]);

  // Tras enviar, el formulario queda limpio para la siguiente solicitud.
  if (estado.estado === "enviada" && atendido !== estado.vez) {
    setAtendido(estado.vez);
    setValores(vacio(clienteInicial));
    setCorregidos(new Set());
  }

  const recibidos = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const errores: ErroresSolicitud = Object.fromEntries(
    Object.entries(recibidos).filter(([c]) => !corregidos.has(c as CampoSolicitud)),
  );
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  // Con cuota mensual no hay medios meses (T-29): se avisa apenas se elige.
  const errorMeses = errores.meses ?? avisoPlazo(valores.meses, valores.frecuencia);
  const enviada = estado.estado === "enviada" && erroresLocales === null;
  const vistaPrevia = hoy && valores.monto.trim() !== "" ? validarSolicitud(valores, hoy) : null;
  const calculo = vistaPrevia?.ok ? vistaPrevia.valor : null;
  const nuevo = valores.cliente === CLIENTE_NUEVO;

  function cambiar(campo: CampoSolicitud, v: string) {
    setValores((anterior) => ({ ...anterior, [campo]: v }));
    if (errores[campo]) setCorregidos((anterior) => new Set(anterior).add(campo));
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
    const r = validarSolicitud(valores, hoy || fechaEnColombia(new Date()));
    setCorregidos(new Set());
    if (!r.ok) {
      e.preventDefault();
      setErroresLocales(r.errores);
      const primero = CAMPOS_SOLICITUD.find((c) => r.errores[c]);
      if (primero) document.getElementById(idCampo(primero))?.focus();
      return;
    }
    setErroresLocales(null);
  }

  const ayudaNota = "Opcional: algo que el dueño deba saber (para qué es, cómo paga…).";

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`panel ${estilos.formulario} ${campos.formulario}`}
    >
      <h2>Pedir un crédito</h2>
      <p className={estilos.detalle}>
        El dueño revisa tu solicitud, la aprueba y transfiere. Las cuotas empiezan a contar desde el
        día de la transferencia.
      </p>

      <div className="campo">
        <label htmlFor={idCampo("cliente")}>Cliente</label>
        <select
          id={idCampo("cliente")}
          name="cliente"
          className={campos.selector}
          value={valores.cliente}
          onChange={(e) => cambiar("cliente", e.target.value)}
          aria-invalid={errores.cliente ? true : undefined}
          aria-describedby={describir(idCampo("cliente"), undefined, errores.cliente)}
        >
          {clientes.length > 0 && <option value="">Elige el cliente…</option>}
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
          <option value={CLIENTE_NUEVO}>Cliente nuevo</option>
        </select>
        <Mensajes id={idCampo("cliente")} error={errores.cliente} />
      </div>

      {nuevo && (
        <fieldset className={estilos.grupo}>
          <legend>Datos del cliente nuevo</legend>
          {DATOS_CLIENTE.map(({ campo, etiqueta, entrada }) => {
            const id = idCampo(campo);
            return (
              <div key={campo} className="campo">
                <label htmlFor={id}>{etiqueta}</label>
                <input
                  id={id}
                  name={campo}
                  autoComplete="off"
                  {...entrada}
                  value={valores[campo]}
                  onChange={(e) =>
                    cambiar(
                      campo,
                      campo === "cedula" ? formatearCedula(e.target.value) : e.target.value,
                    )
                  }
                  aria-invalid={errores[campo] ? true : undefined}
                  aria-describedby={describir(id, undefined, errores[campo])}
                />
                <Mensajes id={id} error={errores[campo]} />
              </div>
            );
          })}
        </fieldset>
      )}

      <div className="campo">
        <label htmlFor={idCampo("monto")}>Monto</label>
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
            aria-describedby={describir(idCampo("monto"), undefined, errores.monto)}
          />
        </div>
        <Mensajes id={idCampo("monto")} error={errores.monto} />
      </div>

      <div className="campo">
        <label htmlFor={idCampo("meses")}>Plazo</label>
        <select
          id={idCampo("meses")}
          name="meses"
          className={campos.selector}
          value={valores.meses}
          onChange={(e) => cambiar("meses", e.target.value)}
          aria-invalid={errorMeses ? true : undefined}
          aria-describedby={describir(idCampo("meses"), undefined, errorMeses)}
        >
          {opcionesPlazo(valores.frecuencia, valores.meses).map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.texto}
            </option>
          ))}
        </select>
        <Mensajes id={idCampo("meses")} error={errorMeses} />
      </div>

      <fieldset
        className="campo"
        aria-describedby={describir(idCampo("frecuencia"), undefined, errores.frecuencia)}
      >
        <legend>Frecuencia de pago</legend>
        <div className={campos.segmentos}>
          {FRECUENCIAS.map((f, i) => (
            <label key={f} className={f === valores.frecuencia ? campos.segmentoActivo : undefined}>
              <input
                id={i === 0 ? idCampo("frecuencia") : undefined}
                type="radio"
                name="frecuencia"
                value={f}
                checked={f === valores.frecuencia}
                onChange={() => cambiar("frecuencia", f)}
              />
              {NOMBRE_FRECUENCIA[f]}
            </label>
          ))}
        </div>
        <Mensajes id={idCampo("frecuencia")} error={errores.frecuencia} />
      </fieldset>

      <div className="campo">
        <label htmlFor={idCampo("tasa")}>Interés mensual del cliente</label>
        <div className={campos.conSufijo}>
          <input
            id={idCampo("tasa")}
            name="tasa"
            inputMode="decimal"
            autoComplete="off"
            value={valores.tasa}
            onChange={(e) => cambiar("tasa", e.target.value)}
            aria-invalid={errores.tasa ? true : undefined}
            aria-describedby={describir(idCampo("tasa"), undefined, errores.tasa)}
          />
          <span aria-hidden="true">%</span>
        </div>
        <Mensajes id={idCampo("tasa")} error={errores.tasa} />
      </div>

      <div className="campo">
        <label htmlFor={idCampo("nota")}>Nota para el dueño</label>
        <textarea
          id={idCampo("nota")}
          name="nota"
          rows={2}
          maxLength={TEXTO_MAXIMO}
          className={estilos.texto}
          value={valores.nota}
          onChange={(e) => cambiar("nota", e.target.value)}
          aria-invalid={errores.nota ? true : undefined}
          aria-describedby={describir(idCampo("nota"), ayudaNota, errores.nota)}
        />
        <Mensajes id={idCampo("nota")} ayuda={ayudaNota} error={errores.nota} />
      </div>

      <div className={estilos.vistaPrevia} aria-live="polite">
        {calculo ? (
          <>
            <p>
              <small>Total a pagar</small>
              <b className="cifra">{formatearPesos(calculo.calculo.total)}</b>
            </p>
            <p>
              <small>
                {calculo.calculo.numeroCuotas === 1
                  ? "1 cuota de"
                  : `${calculo.calculo.numeroCuotas} cuotas ${PLURAL_FRECUENCIA[calculo.datos.frecuencia]} de`}
              </small>
              <b className="cifra">{formatearPesos(calculo.calculo.valorCuota)}</b>
            </p>
          </>
        ) : (
          <p className={campos.ayuda}>
            Escribe el monto para ver el total y el valor de las cuotas.
          </p>
        )}
      </div>

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}
      {enviada && (
        <p ref={aviso} tabIndex={-1} className={estilos.exito} role="status">
          Solicitud enviada. Mira en la lista cuando el dueño la apruebe o la rechace.
        </p>
      )}

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Enviando…" : "Enviar solicitud"}
      </button>
    </form>
  );
}
