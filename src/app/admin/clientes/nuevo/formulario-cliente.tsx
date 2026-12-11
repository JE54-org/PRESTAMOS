"use client";

import Link from "next/link";
import { Suspense, use, useActionState, useEffect, useRef, useState } from "react";
import { cedulaAlEditar } from "@/lib/ingreso";
import { CAMPOS_CLIENTE, LARGO_MAXIMO, validarCliente, type CampoCliente } from "@/lib/cliente";
import {
  CAMPO_CON_PRESTAMO,
  CAMPOS_PRESTAMO,
  validarPrestamo,
  type CampoPrestamo,
  type FormularioPrestamo,
} from "@/lib/nuevo-prestamo";
import {
  fechaEnColombia,
  formatearPesos,
  FRECUENCIAS,
  leerPesos,
  PLAZO_MAXIMO,
  TASA_POR_DEFECTO,
  type Frecuencia,
} from "@/lib/prestamo";
import { TASA_CLIENTE_TRABAJADOR_POR_DEFECTO, TASA_DUENO_POR_DEFECTO } from "@/lib/reparto";
import { fechaLarga } from "@/lib/resumen";
import type { OpcionTrabajador } from "@/lib/servidor/trabajadores";
import { crearClienteAccion, type ErroresAlta, type EstadoNuevoCliente } from "../acciones";
import campos from "@/components/campos.module.css";
import estilos from "../clientes.module.css";

type CampoAlta = CampoCliente | CampoPrestamo;

const VACIO: Record<CampoCliente, string> = {
  cedula: "",
  nombre: "",
  telefono: "",
  direccion: "",
  barrio: "",
};

/** El desembolso arranca vacío y toma la fecha de hoy en el navegador (ver el efecto). */
const PRESTAMO_INICIAL: Required<FormularioPrestamo> = {
  monto: "",
  meses: "3",
  frecuencia: "semanal",
  tasa: String(TASA_POR_DEFECTO / 100),
  desembolso: "",
  trabajador: "",
  tasaDueno: String(TASA_DUENO_POR_DEFECTO / 100),
};

const INICIAL: EstadoNuevoCliente = { estado: "inicial" };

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

/** "4 cuotas semanales de" o, si es una sola, "1 cuota de". */
function textoCuotas(numero: number, frecuencia: Frecuencia): string {
  return numero === 1 ? "1 cuota de" : `${numero} cuotas ${PLURAL_FRECUENCIA[frecuencia]} de`;
}

const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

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

const idCampo = (campo: CampoAlta) =>
  (CAMPOS_CLIENTE as readonly string[]).includes(campo) ? `cliente-${campo}` : `prestamo-${campo}`;

function enfocarPrimero(errores: ErroresAlta) {
  const primero = [...CAMPOS_CLIENTE, ...CAMPOS_PRESTAMO].find((c) => errores[c]);
  if (primero) document.getElementById(idCampo(primero))?.focus();
}

/** Ayuda y error de un campo, enlazados con aria-describedby. */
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

function describir(id: string, ayuda: string | undefined, error: string | undefined) {
  return [ayuda && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

/**
 * "¿De quién es el cliente?" (R-15, T-18): tuyo o de un trabajador activo; su préstamo, si se crea,
 * es del mismo dueño. Si no hay trabajadores no se muestra la lista, solo cómo crearlos; si no se
 * pudo leer, el cliente queda como tuyo.
 */
function SelectorDueno({
  trabajadores,
  valor,
  conPrestamo,
  error,
  alCambiar,
}: {
  trabajadores: Promise<OpcionTrabajador[] | null>;
  valor: string;
  conPrestamo: boolean;
  error?: string;
  alCambiar: (id: string) => void;
}) {
  const lista = use(trabajadores);
  const id = idCampo("trabajador");
  if (lista === null) {
    return (
      <p className={`${campos.ayuda} ${estilos.ancho}`}>
        No se pudo leer la lista de trabajadores: el cliente quedará como tuyo.
      </p>
    );
  }
  if (lista.length === 0) {
    return (
      <p className={`${campos.ayuda} ${estilos.ancho}`}>
        El cliente es tuyo. Para asignarlo a un trabajador, créalo primero en{" "}
        <Link href="/admin/trabajadores">Trabajadores</Link>.
      </p>
    );
  }
  const ayuda = !valor
    ? undefined
    : conPrestamo
      ? "El préstamo también es del trabajador: el cliente le paga a él y tú ganas tu interés."
      : "Lo verás en Clientes, en la pestaña De trabajadores.";
  return (
    <div className={`campo ${estilos.ancho}`}>
      <label htmlFor={id}>¿De quién es el cliente?</label>
      <select
        id={id}
        name="trabajador"
        className={campos.selector}
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describir(id, ayuda, error)}
      >
        <option value="">Mío</option>
        {lista.map((t) => (
          <option key={t.id} value={t.id}>
            De {t.nombre}
          </option>
        ))}
      </select>
      <Mensajes id={id} ayuda={ayuda} error={error} />
    </div>
  );
}

/**
 * Aviso (sin bloquear) si el préstamo es mayor que lo disponible en la caja (R-14). Si la caja no
 * se pudo leer (`null`) no se muestra nada.
 */
function AvisoCaja({
  disponible,
  capital,
}: {
  disponible: Promise<number | null>;
  capital: number;
}) {
  const enCaja = use(disponible);
  if (enCaja === null || capital <= enCaja) return null;
  return (
    <p className={`${estilos.avisoCaja} ${estilos.ancho}`} role="status">
      {enCaja < 0 ? (
        <>
          La caja está en negativo (<b className="cifra">{formatearPesos(enCaja)}</b>): ya se prestó
          más de lo registrado.
        </>
      ) : (
        <>
          En la caja hay <b className="cifra">{formatearPesos(enCaja)}</b> disponibles y este
          préstamo es de <b className="cifra">{formatearPesos(capital)}</b>.
        </>
      )}{" "}
      Puedes guardarlo igual; recuerda registrar en la caja el dinero que pusiste.
    </p>
  );
}

export function FormularioCliente({
  disponible,
  trabajadores,
}: {
  disponible: Promise<number | null>;
  trabajadores: Promise<OpcionTrabajador[] | null>;
}) {
  const [estado, accion, enviando] = useActionState(crearClienteAccion, INICIAL);
  const [valores, setValores] = useState(VACIO);
  const [conPrestamo, setConPrestamo] = useState(true);
  const [prestamo, setPrestamo] = useState(PRESTAMO_INICIAL);
  const [hoy, setHoy] = useState("");
  // Errores que encontró el navegador antes de enviar; si no hay, se muestran los del servidor.
  const [erroresLocales, setErroresLocales] = useState<ErroresAlta | null>(null);
  // Campos corregidos desde el último envío: su error ya no se muestra.
  const [corregidos, setCorregidos] = useState<ReadonlySet<CampoAlta>>(new Set());
  // El aviso de "creado" se cierra al empezar otro cliente.
  const [otro, setOtro] = useState<string | null>(null);
  const tituloCreado = useRef<HTMLHeadingElement>(null);

  // La fecha de hoy se toma en el navegador: con cacheComponents, leer la hora durante el
  // prerender no está permitido (node_modules/next/dist/docs/messages/next-prerender-current-time-client.md).
  useEffect(() => {
    const fecha = fechaEnColombia(new Date());
    // eslint-disable-next-line react-hooks/set-state-in-effect -- valor inicial que solo existe en el navegador
    setHoy(fecha);
    setPrestamo((p) => (p.desembolso ? p : { ...p, desembolso: fecha }));
  }, []);

  // Respuesta del servidor: el foco va al aviso de "creado" o al primer campo con error (su
  // mensaje se lee por aria-describedby).
  useEffect(() => {
    if (estado.estado === "creado") tituloCreado.current?.focus();
    if (estado.estado === "error") enfocarPrimero(estado.errores);
  }, [estado]);

  if (estado.estado === "creado" && otro !== estado.id) {
    const p = estado.prestamo;
    return (
      <section className={`panel ${estilos.creado}`}>
        <h2 ref={tituloCreado} tabIndex={-1}>
          {p ? "Cliente y préstamo registrados" : "Cliente registrado"}
        </h2>
        <p>
          <b>{estado.nombre}</b> ya está en tu cartera. Para consultar su cuenta entra con su cédula
          y el PIN <b className="cifra">{estado.pin}</b> (los últimos 4 números de la cédula).
        </p>
        {p && (
          <dl className={estilos.resumen}>
            <div>
              <dt>Total a pagar</dt>
              <dd className="cifra">{formatearPesos(p.total)}</dd>
            </div>
            <div>
              <dt>{textoCuotas(p.numeroCuotas, p.frecuencia)}</dt>
              <dd>
                <span className="cifra">{formatearPesos(p.valorCuota)}</span>
                {p.ultimaCuota !== p.valorCuota && (
                  <small>la última de {formatearPesos(p.ultimaCuota)}</small>
                )}
              </dd>
            </div>
            <div>
              <dt>Primera cuota</dt>
              <dd>{fechaLarga(p.primeraCuota)}</dd>
            </div>
            {p.reparto && (
              <div>
                <dt>Tu ganancia</dt>
                <dd>
                  <span className="cifra">{formatearPesos(p.reparto.interesDueno)}</span>
                  <small>y {formatearPesos(p.reparto.interesTrabajador)} para el trabajador</small>
                </dd>
              </div>
            )}
          </dl>
        )}
        <div className={estilos.acciones}>
          <button
            type="button"
            className="boton"
            onClick={() => {
              setValores(VACIO);
              setPrestamo({ ...PRESTAMO_INICIAL, desembolso: fechaEnColombia(new Date()) });
              setConPrestamo(true);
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

  const recibidos: ErroresAlta =
    erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const errores: ErroresAlta = Object.fromEntries(
    Object.entries(recibidos).filter(([c]) => !corregidos.has(c as CampoAlta)),
  );
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  // Resumen en vivo del préstamo con el motor; si falta un dato no se muestra nada todavía.
  const vistaPrevia = conPrestamo && hoy ? validarPrestamo(prestamo, hoy) : null;
  const calculo = vistaPrevia?.ok ? vistaPrevia.valor : null;

  function marcarCorregido(campo: CampoAlta) {
    if (errores[campo]) setCorregidos((anterior) => new Set(anterior).add(campo));
  }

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
    marcarCorregido(campo);
  }

  function cambiarPrestamo(campo: CampoPrestamo, v: string) {
    setPrestamo((anterior) => ({ ...anterior, [campo]: v }));
    marcarCorregido(campo);
  }

  // Al pasar de "Mío" a un trabajador (o al revés) las tasas vuelven a las de por defecto: 20 % el
  // cliente y 10 % tú con un trabajador; 10 % si es tuyo. Entre trabajadores se dejan como están.
  function cambiarDueno(id: string) {
    setPrestamo((anterior) => {
      const cambiaDeTipo = (anterior.trabajador === "") !== (id === "");
      if (!cambiaDeTipo) return { ...anterior, trabajador: id };
      return {
        ...anterior,
        trabajador: id,
        tasa: String((id ? TASA_CLIENTE_TRABAJADOR_POR_DEFECTO : TASA_POR_DEFECTO) / 100),
        tasaDueno: String(TASA_DUENO_POR_DEFECTO / 100),
      };
    });
    marcarCorregido("trabajador");
    marcarCorregido("tasa");
    marcarCorregido("tasaDueno");
  }

  function formatearMonto() {
    try {
      const pesos = leerPesos(prestamo.monto);
      if (pesos > 0) setPrestamo((p) => ({ ...p, monto: MILES.format(pesos) }));
    } catch {
      // Se deja como está: al enviar, el error explica qué corregir.
    }
  }

  function antesDeEnviar(e: React.FormEvent<HTMLFormElement>) {
    const c = validarCliente(valores);
    const p = conPrestamo ? validarPrestamo(prestamo, fechaEnColombia(new Date())) : null;
    setCorregidos(new Set());
    if (!c.ok || (p && !p.ok)) {
      e.preventDefault();
      const encontrados: ErroresAlta = {
        ...(c.ok ? {} : c.errores),
        ...(p && !p.ok ? p.errores : {}),
      };
      setErroresLocales(encontrados);
      enfocarPrimero(encontrados);
      return;
    }
    // Pasa al servidor, que valida otra vez; desde aquí se muestran sus errores.
    setErroresLocales(null);
  }

  const idMonto = idCampo("monto");
  const idMeses = idCampo("meses");
  const idFrecuencia = idCampo("frecuencia");
  const idTasa = idCampo("tasa");
  const idTasaDueno = idCampo("tasaDueno");
  const idDesembolso = idCampo("desembolso");
  const deTrabajador = prestamo.trabajador !== "";
  const ayudaTasaDueno = "Lo que te paga el trabajador; el resto del interés es de él.";
  const ayudaDesembolso = "Hoy o un día anterior, si el préstamo ya se había entregado.";

  return (
    <form
      action={accion}
      onSubmit={antesDeEnviar}
      noValidate
      className={`panel ${estilos.formulario} ${campos.formulario}`}
    >
      <fieldset className={estilos.grupo}>
        <legend>Datos del cliente</legend>
        {CAMPOS_CLIENTE.map((campo) => {
          const d = DEFINICION[campo];
          const error = errores[campo];
          const id = idCampo(campo);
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
                aria-describedby={describir(id, d.ayuda, error)}
                className={campo === "cedula" ? estilos.cedula : undefined}
              />
              <Mensajes id={id} ayuda={d.ayuda} error={error} />
            </div>
          );
        })}
        <Suspense fallback={null}>
          <SelectorDueno
            trabajadores={trabajadores}
            valor={prestamo.trabajador}
            conPrestamo={conPrestamo}
            error={errores.trabajador}
            alCambiar={cambiarDueno}
          />
        </Suspense>
      </fieldset>

      <label className={estilos.casilla}>
        <input
          type="checkbox"
          name={CAMPO_CON_PRESTAMO}
          value="si"
          checked={conPrestamo}
          onChange={(e) => setConPrestamo(e.target.checked)}
        />
        <span>
          <b>Crear el préstamo ahora</b>
          <small>Desmárcalo si solo vas a registrar al cliente.</small>
        </span>
      </label>

      {conPrestamo && (
        <fieldset className={estilos.grupo}>
          <legend>Préstamo</legend>

          <div className="campo">
            <label htmlFor={idMonto}>Monto a prestar</label>
            <div className={campos.conPrefijo}>
              <span aria-hidden="true">$</span>
              <input
                id={idMonto}
                name="monto"
                inputMode="numeric"
                autoComplete="off"
                value={prestamo.monto}
                onChange={(e) => cambiarPrestamo("monto", e.target.value)}
                onBlur={formatearMonto}
                aria-invalid={errores.monto ? true : undefined}
                aria-describedby={describir(idMonto, undefined, errores.monto)}
              />
            </div>
            <Mensajes id={idMonto} error={errores.monto} />
          </div>

          <div className="campo">
            <label htmlFor={idMeses}>Plazo</label>
            <select
              id={idMeses}
              name="meses"
              className={campos.selector}
              value={prestamo.meses}
              onChange={(e) => cambiarPrestamo("meses", e.target.value)}
              aria-invalid={errores.meses ? true : undefined}
              aria-describedby={describir(idMeses, undefined, errores.meses)}
            >
              {Array.from({ length: PLAZO_MAXIMO }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? "mes" : "meses"}
                </option>
              ))}
            </select>
            <Mensajes id={idMeses} error={errores.meses} />
          </div>

          <fieldset
            className={`campo ${estilos.ancho}`}
            aria-describedby={describir(idFrecuencia, undefined, errores.frecuencia)}
          >
            <legend>Frecuencia de pago</legend>
            <div className={campos.segmentos}>
              {FRECUENCIAS.map((f, i) => (
                <label
                  key={f}
                  className={f === prestamo.frecuencia ? campos.segmentoActivo : undefined}
                >
                  <input
                    id={i === 0 ? idFrecuencia : undefined}
                    type="radio"
                    name="frecuencia"
                    value={f}
                    checked={f === prestamo.frecuencia}
                    onChange={() => cambiarPrestamo("frecuencia", f)}
                  />
                  {NOMBRE_FRECUENCIA[f]}
                </label>
              ))}
            </div>
            <Mensajes id={idFrecuencia} error={errores.frecuencia} />
          </fieldset>

          <div className="campo">
            <label htmlFor={idTasa}>
              {deTrabajador ? "Interés mensual del cliente" : "Interés mensual"}
            </label>
            <div className={campos.conSufijo}>
              <input
                id={idTasa}
                name="tasa"
                inputMode="decimal"
                autoComplete="off"
                value={prestamo.tasa}
                onChange={(e) => cambiarPrestamo("tasa", e.target.value)}
                aria-invalid={errores.tasa ? true : undefined}
                aria-describedby={describir(idTasa, undefined, errores.tasa)}
              />
              <span aria-hidden="true">%</span>
            </div>
            <Mensajes id={idTasa} error={errores.tasa} />
          </div>

          {deTrabajador && (
            <div className="campo">
              <label htmlFor={idTasaDueno}>Tu interés mensual</label>
              <div className={campos.conSufijo}>
                <input
                  id={idTasaDueno}
                  name="tasaDueno"
                  inputMode="decimal"
                  autoComplete="off"
                  value={prestamo.tasaDueno}
                  onChange={(e) => cambiarPrestamo("tasaDueno", e.target.value)}
                  aria-invalid={errores.tasaDueno ? true : undefined}
                  aria-describedby={describir(idTasaDueno, ayudaTasaDueno, errores.tasaDueno)}
                />
                <span aria-hidden="true">%</span>
              </div>
              <Mensajes id={idTasaDueno} ayuda={ayudaTasaDueno} error={errores.tasaDueno} />
            </div>
          )}

          <div className="campo">
            <label htmlFor={idDesembolso}>Desembolso</label>
            <input
              id={idDesembolso}
              name="desembolso"
              type="date"
              max={hoy || undefined}
              value={prestamo.desembolso}
              onChange={(e) => cambiarPrestamo("desembolso", e.target.value)}
              aria-invalid={errores.desembolso ? true : undefined}
              aria-describedby={describir(idDesembolso, ayudaDesembolso, errores.desembolso)}
            />
            <Mensajes id={idDesembolso} ayuda={ayudaDesembolso} error={errores.desembolso} />
          </div>

          {calculo && (
            <Suspense fallback={null}>
              <AvisoCaja disponible={disponible} capital={calculo.calculo.capital} />
            </Suspense>
          )}

          <div className={`${estilos.vistaPrevia} ${estilos.ancho}`} aria-live="polite">
            {calculo ? (
              <>
                <p>
                  <small>Total a pagar</small>
                  <b className="cifra">{formatearPesos(calculo.calculo.total)}</b>
                </p>
                <p>
                  <small>
                    {textoCuotas(calculo.calculo.numeroCuotas, calculo.datos.frecuencia)}
                  </small>
                  <b className="cifra">{formatearPesos(calculo.calculo.valorCuota)}</b>
                </p>
                <p>
                  <small>Primera cuota</small>
                  <b>{fechaLarga(calculo.cuotas[0].vence)}</b>
                </p>
                {calculo.trabajadorId !== null && (
                  <p>
                    <small>Tu ganancia · del trabajador</small>
                    <b className="cifra">
                      {formatearPesos(calculo.interesDueno)} ·{" "}
                      {formatearPesos(calculo.calculo.interes - calculo.interesDueno)}
                    </b>
                  </p>
                )}
              </>
            ) : (
              <p className={campos.ayuda}>
                {prestamo.monto.trim() === "" || !vistaPrevia || vistaPrevia.ok
                  ? "Escribe el monto para ver el total y el valor de las cuotas."
                  : `Revisa los datos del préstamo: ${Object.values(vistaPrevia.errores)[0]}`}
              </p>
            )}
          </div>
        </fieldset>
      )}

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}

      <div className={estilos.acciones}>
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Guardando…" : conPrestamo ? "Guardar cliente y préstamo" : "Guardar cliente"}
        </button>
        <Link href="/admin/clientes" className="boton boton-secundario">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
