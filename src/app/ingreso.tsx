"use client";

import { useState, useTransition } from "react";
import { ingresarAdministrador, ingresarCliente } from "./acciones-ingreso";
import {
  cedulaAlEditar,
  validarCedula,
  validarContrasena,
  validarCorreo,
  validarPin,
  type ResultadoValidacion,
} from "@/lib/ingreso";
import estilos from "./ingreso.module.css";

type Perfil = "cliente" | "admin";

const primerError = (...r: ResultadoValidacion<string>[]) =>
  r.find((x): x is { ok: false; error: string } => !x.ok)?.error ?? null;

/** En el PIN las casillas se llenan en orden: el cursor (invisible) siempre va al final. */
function cursorAlFinal(e: React.SyntheticEvent<HTMLInputElement>) {
  const campo = e.currentTarget;
  campo.setSelectionRange(campo.value.length, campo.value.length);
}

export default function Ingreso() {
  const [perfil, setPerfil] = useState<Perfil>("cliente");
  const [cedula, setCedula] = useState("");
  const [pin, setPin] = useState("");
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [verClave, setVerClave] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, startTransition] = useTransition();

  function cambiarPerfil(p: Perfil) {
    setPerfil(p);
    setError(null);
    setVerClave(false);
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const fallo =
      perfil === "cliente"
        ? primerError(validarCedula(cedula), validarPin(pin))
        : primerError(validarCorreo(correo), validarContrasena(clave));
    setError(fallo);
    if (fallo !== null) return;
    // Si entra, la acción redirige; si no, devuelve el mensaje para mostrar.
    startTransition(async () => {
      const r =
        perfil === "cliente"
          ? await ingresarCliente(cedula, pin)
          : await ingresarAdministrador(correo, clave);
      setError(r.error);
    });
  }

  return (
    <div className={estilos.tarjeta}>
      <div className={estilos.pestanas} role="tablist" aria-label="Tipo de ingreso">
        <button
          type="button"
          role="tab"
          id="pestana-cliente"
          aria-selected={perfil === "cliente"}
          aria-controls="formulario-ingreso"
          onClick={() => cambiarPerfil("cliente")}
        >
          Soy cliente
        </button>
        <button
          type="button"
          role="tab"
          id="pestana-admin"
          aria-selected={perfil === "admin"}
          aria-controls="formulario-ingreso"
          onClick={() => cambiarPerfil("admin")}
        >
          Equipo
        </button>
      </div>

      <form
        id="formulario-ingreso"
        role="tabpanel"
        aria-labelledby={perfil === "cliente" ? "pestana-cliente" : "pestana-admin"}
        className={estilos.formulario}
        onSubmit={enviar}
        noValidate
      >
        {perfil === "cliente" ? (
          <>
            <div>
              <h2>Mi crédito</h2>
              <p className={estilos.ayuda}>
                Mira tu saldo, tus cuotas y tus pagos. Solo consulta: no se puede cambiar nada.
              </p>
            </div>
            <div className={estilos.comoEntrar} role="note" aria-label="Cómo entrar">
              <strong>Para consultar el estado de tu crédito:</strong>
              <dl>
                <div>
                  <dt>Usuario:</dt>
                  <dd>tu número de cédula.</dd>
                </div>
                <div>
                  <dt>Clave (PIN):</dt>
                  <dd>los últimos 4 números de tu cédula.</dd>
                </div>
              </dl>
            </div>
            <div className="campo">
              <label htmlFor="cedula">Número de cédula</label>
              <input
                id="cedula"
                className={estilos.cedula}
                inputMode="numeric"
                autoComplete="username"
                placeholder="1.053.456.789"
                value={cedula}
                onChange={(e) =>
                  setCedula(
                    cedulaAlEditar(
                      cedula,
                      e.target.value,
                      e.target.selectionStart ?? e.target.value.length,
                      (e.nativeEvent as InputEvent).inputType === "deleteContentForward",
                    ),
                  )
                }
              />
            </div>
            <div className="campo">
              <label htmlFor="pin">PIN de 4 números</label>
              <div className={estilos.pin}>
                <input
                  id="pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  aria-describedby="ayuda-pin"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  onFocus={cursorAlFinal}
                  onClick={cursorAlFinal}
                />
                {[0, 1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={estilos.casilla}
                    data-llena={i < pin.length || undefined}
                    data-actual={i === Math.min(pin.length, 3) || undefined}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p id="ayuda-pin" className={estilos.ayuda}>
                Son los últimos 4 números de tu cédula.
              </p>
            </div>
          </>
        ) : (
          <>
            <div>
              <h2>Administración y trabajadores</h2>
              <p className={estilos.ayuda}>Entra con el correo y la contraseña de tu cuenta.</p>
            </div>
            <div className="campo">
              <label htmlFor="correo">Correo</label>
              <input
                id="correo"
                type="email"
                inputMode="email"
                autoComplete="username"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
              />
            </div>
            <div className="campo">
              <label htmlFor="clave">Contraseña</label>
              <div className={estilos.conBoton}>
                <input
                  id="clave"
                  type={verClave ? "text" : "password"}
                  autoComplete="current-password"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                />
                <button
                  type="button"
                  aria-pressed={verClave}
                  aria-controls="clave"
                  onClick={() => setVerClave((v) => !v)}
                >
                  {verClave ? "Ocultar" : "Mostrar"}
                </button>
              </div>
            </div>
          </>
        )}

        {error && (
          <p className="aviso-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className={`boton ${estilos.entrar}`}
          disabled={enviando}
          aria-busy={enviando}
        >
          {enviando ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </div>
  );
}
