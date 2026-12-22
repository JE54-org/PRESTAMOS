"use client";
// Formulario para corregir los datos del cliente (R-01; T-27). Las mismas reglas y campos del alta;
// si la cédula cambia, avisa antes de guardar cuál será el PIN nuevo.

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import campos from "@/components/campos.module.css";
import {
  avisoPinNuevo,
  CAMPOS_CLIENTE,
  pinNuevoAlEditar,
  validarCliente,
  type CampoCliente,
  type DatosCliente,
  type ErroresCliente,
} from "@/lib/cliente";
import { cedulaAlEditar, formatearCedula } from "@/lib/ingreso";
import { describir, Mensajes } from "../../campos-prestamo";
import estilos from "../../clientes.module.css";
import { DEFINICION } from "../../nuevo/formulario-cliente";
import { editarClienteAccion, type EstadoEditarCliente } from "./acciones";

const INICIAL: EstadoEditarCliente = { estado: "inicial" };

const idCampo = (campo: CampoCliente) => `editar-${campo}`;

function enfocarPrimero(errores: ErroresCliente) {
  const primero = CAMPOS_CLIENTE.find((c) => errores[c]);
  if (primero) document.getElementById(idCampo(primero))?.focus();
}

/** La ayuda de la cédula: el aviso del PIN nuevo si cambió; si no, la del alta. */
function ayudaDe(campo: CampoCliente, pinNuevo: string | null): string | undefined {
  if (campo !== "cedula") return DEFINICION[campo].ayuda;
  return pinNuevo ? undefined : "Su PIN son los últimos 4 números de la cédula.";
}

export function FormularioEditar({ cliente }: { cliente: DatosCliente & { id: string } }) {
  const [estado, accion, enviando] = useActionState(
    editarClienteAccion.bind(null, cliente.id),
    INICIAL,
  );
  const [valores, setValores] = useState<Record<CampoCliente, string>>({
    cedula: formatearCedula(cliente.cedula),
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    direccion: cliente.direccion,
    barrio: cliente.barrio,
  });
  // Errores que encontró el navegador antes de enviar; si no hay, se muestran los del servidor.
  const [erroresLocales, setErroresLocales] = useState<ErroresCliente | null>(null);
  // Campos corregidos desde el último envío: su error ya no se muestra.
  const [corregidos, setCorregidos] = useState<ReadonlySet<CampoCliente>>(new Set());

  useEffect(() => {
    if (estado.estado === "error") enfocarPrimero(estado.errores);
  }, [estado]);

  const recibidos = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const errores: ErroresCliente = Object.fromEntries(
    Object.entries(recibidos).filter(([c]) => !corregidos.has(c as CampoCliente)),
  );
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const pinNuevo = pinNuevoAlEditar(cliente.cedula, valores.cedula);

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
    const c = validarCliente(valores);
    setCorregidos(new Set());
    if (!c.ok) {
      e.preventDefault();
      setErroresLocales(c.errores);
      enfocarPrimero(c.errores);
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
          const ayuda = ayudaDe(campo, pinNuevo);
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
                aria-describedby={
                  [
                    describir(id, ayuda, error),
                    campo === "cedula" && pinNuevo && "editar-aviso-pin",
                  ]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                className={campo === "cedula" ? estilos.cedula : undefined}
              />
              <Mensajes id={id} ayuda={ayuda} error={error} />
            </div>
          );
        })}
      </fieldset>

      {pinNuevo && (
        <p id="editar-aviso-pin" className={estilos.avisoCaja} role="status">
          {avisoPinNuevo(pinNuevo)}. Díselo al cliente para que pueda consultar su cuenta.
        </p>
      )}

      {mensaje && (
        <p className="aviso-error" role="alert">
          {mensaje}
        </p>
      )}

      <div className={estilos.acciones}>
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar cambios"}
        </button>
        <Link href={`/admin/clientes/${cliente.id}`} className="boton boton-secundario">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
