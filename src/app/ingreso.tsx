"use client";

import Link from "next/link";
import { useState } from "react";
import {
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

export default function Ingreso() {
  const [perfil, setPerfil] = useState<Perfil>("cliente");
  const [cedula, setCedula] = useState("");
  const [pin, setPin] = useState("");
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviado, setEnviado] = useState(false);

  function cambiarPerfil(p: Perfil) {
    setPerfil(p);
    setError(null);
    setEnviado(false);
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const fallo =
      perfil === "cliente"
        ? primerError(validarCedula(cedula), validarPin(pin))
        : primerError(validarCorreo(correo), validarContrasena(clave));
    setError(fallo);
    setEnviado(fallo === null);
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
          Administrador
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
            <div className="campo">
              <label htmlFor="cedula">Número de cédula</label>
              <input
                id="cedula"
                inputMode="numeric"
                autoComplete="username"
                value={cedula}
                onChange={(e) => setCedula(e.target.value)}
              />
            </div>
            <div className="campo">
              <label htmlFor="pin">PIN de 4 números</label>
              <input
                id="pin"
                className={estilos.pin}
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              />
              <p className={estilos.ayuda}>Son los últimos 4 números de tu cédula.</p>
            </div>
          </>
        ) : (
          <>
            <div>
              <h2>Administración</h2>
              <p className={estilos.ayuda}>Clientes, créditos, abonos y renovaciones.</p>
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
              <input
                id="clave"
                type="password"
                autoComplete="current-password"
                value={clave}
                onChange={(e) => setClave(e.target.value)}
              />
            </div>
          </>
        )}

        {error && (
          <p className="aviso-error" role="alert">
            {error}
          </p>
        )}
        {enviado && (
          <p className={estilos.pendiente} role="status">
            El ingreso todavía no está activo: se conecta con la base de datos en la próxima
            entrega.
          </p>
        )}

        <button type="submit" className={`boton ${estilos.entrar}`}>
          Entrar
        </button>

        {perfil === "admin" && process.env.NODE_ENV === "development" && (
          <p className={estilos.ayuda}>
            Mientras tanto, en tu equipo: <Link href="/admin">abrir el panel sin ingreso</Link>.
          </p>
        )}
      </form>
    </div>
  );
}
