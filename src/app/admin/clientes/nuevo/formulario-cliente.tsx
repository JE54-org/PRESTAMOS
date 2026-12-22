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
import { fechaEnColombia, TASA_POR_DEFECTO } from "@/lib/prestamo";
import { TASA_CLIENTE_TRABAJADOR_POR_DEFECTO, TASA_DUENO_POR_DEFECTO } from "@/lib/reparto";
import type { OpcionTrabajador } from "@/lib/servidor/trabajadores";
import { crearClienteAccion, type ErroresAlta, type EstadoNuevoCliente } from "../acciones";
import {
  CamposPrestamo,
  describir,
  idCampoPrestamo,
  Mensajes,
  ResumenPrestamo,
} from "../campos-prestamo";
import campos from "@/components/campos.module.css";
import type { CajaParaPrestar } from "@/lib/caja";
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

interface DefinicionCampo {
  etiqueta: string;
  ayuda?: string;
  entrada: React.InputHTMLAttributes<HTMLInputElement>;
}

/** Etiqueta, ayuda y atributos de cada dato del cliente (también los usa la edición, T-27). */
export const DEFINICION: Record<CampoCliente, DefinicionCampo> = {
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
  (CAMPOS_CLIENTE as readonly string[]).includes(campo)
    ? `cliente-${campo}`
    : idCampoPrestamo(campo as CampoPrestamo);

function enfocarPrimero(errores: ErroresAlta) {
  const primero = [...CAMPOS_CLIENTE, ...CAMPOS_PRESTAMO].find((c) => errores[c]);
  if (primero) document.getElementById(idCampo(primero))?.focus();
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

export function FormularioCliente({
  caja,
  trabajadores,
}: {
  caja: Promise<CajaParaPrestar | null>;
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
        {p && <ResumenPrestamo resumen={p} />}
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

  /** Los puntos de miles al salir del monto: no es una corrección, el error se queda. */
  function formatearMonto(monto: string) {
    setPrestamo((anterior) => ({ ...anterior, monto }));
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
        <CamposPrestamo
          valores={prestamo}
          errores={errores}
          hoy={hoy}
          vista={vistaPrevia}
          caja={caja}
          alCambiar={cambiarPrestamo}
          alFormatear={formatearMonto}
        />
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
