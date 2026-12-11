"use client";

import Link from "next/link";
import { useState } from "react";
import campos from "@/components/campos.module.css";
import {
  clientesDeVista,
  coincideCliente,
  contarPorDueno,
  enlaceTelefono,
  formatearTelefono,
  trabajadoresConClientes,
  type VistaClientes,
} from "@/lib/cliente";
import { formatearCedula } from "@/lib/ingreso";
import type { ClienteListado } from "@/lib/servidor/clientes";
import estilos from "./clientes.module.css";

const NOMBRE_VISTA: Record<VistaClientes, string> = {
  mios: "Míos",
  trabajadores: "De trabajadores",
};

const VISTAS: readonly VistaClientes[] = ["mios", "trabajadores"];

const contar = (n: number) => `${n} ${n === 1 ? "cliente" : "clientes"}`;

/**
 * Lista de clientes (R-01) separada por dueño (T-18): "Míos" y "De trabajadores", con filtro por
 * trabajador. El buscador busca dentro de la pestaña elegida.
 */
export function ListaClientes({ clientes }: { clientes: ClienteListado[] }) {
  const [vista, setVista] = useState<VistaClientes>("mios");
  const [trabajador, setTrabajador] = useState("");
  const [busqueda, setBusqueda] = useState("");

  if (clientes.length === 0) {
    return (
      <div className={`panel ${estilos.vacio}`}>
        <p>Todavía no tienes clientes registrados.</p>
        <Link href="/admin/clientes/nuevo" className="boton">
          Registrar el primero
        </Link>
      </div>
    );
  }

  const cuentas = contarPorDueno(clientes);
  const trabajadores = trabajadoresConClientes(clientes);
  // Si el trabajador elegido ya no tiene clientes en la lista, se vuelve a "todos".
  const filtro = trabajadores.some((t) => t.id === trabajador) ? trabajador : "";
  const deVista = clientesDeVista(clientes, vista, filtro);
  const visibles = deVista.filter((c) => coincideCliente(c, busqueda));
  const enTrabajadores = vista === "trabajadores";

  return (
    <>
      <fieldset className={estilos.vistas}>
        <legend className="solo-lector">Qué clientes ver</legend>
        <div className={campos.segmentos}>
          {VISTAS.map((v) => (
            <label key={v} className={v === vista ? campos.segmentoActivo : undefined}>
              <input
                type="radio"
                name="vista-clientes"
                value={v}
                checked={v === vista}
                onChange={() => setVista(v)}
              />
              {NOMBRE_VISTA[v]}
              <span className={`cifra ${estilos.cuentaVista}`}>{cuentas[v]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {enTrabajadores && trabajadores.length > 0 && (
        <div className={`campo ${estilos.filtro}`}>
          <label htmlFor="filtro-trabajador">Trabajador</label>
          <select
            id="filtro-trabajador"
            className={campos.selector}
            value={filtro}
            onChange={(e) => setTrabajador(e.target.value)}
          >
            <option value="">Todos los trabajadores</option>
            {trabajadores.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre} ({t.clientes})
              </option>
            ))}
          </select>
        </div>
      )}

      {deVista.length === 0 ? (
        <p className="panel">
          {enTrabajadores
            ? "Tus trabajadores todavía no tienen clientes."
            : "Todavía no tienes clientes propios."}
        </p>
      ) : (
        <>
          <div className={`campo ${estilos.buscador}`}>
            <label htmlFor="buscar-cliente" className="solo-lector">
              Buscar cliente
            </label>
            <input
              id="buscar-cliente"
              type="search"
              placeholder="Buscar por nombre, barrio o cédula"
              autoComplete="off"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          <p className={estilos.cuenta} aria-live="polite">
            {visibles.length === deVista.length
              ? contar(deVista.length)
              : `${visibles.length} de ${deVista.length}`}
          </p>

          {visibles.length === 0 ? (
            <p className="panel">Nadie coincide con «{busqueda.trim()}».</p>
          ) : (
            <ul className={estilos.lista}>
              {visibles.map((c) => (
                <li key={c.id} className={estilos.fila}>
                  <div className={estilos.persona}>
                    <b>{c.nombre}</b>
                    <span>
                      {c.barrio} · C.C. <span className="cifra">{formatearCedula(c.cedula)}</span>
                    </span>
                    {c.trabajador !== null && (
                      <span className={estilos.dueno}>De {c.trabajador}</span>
                    )}
                  </div>
                  <a
                    href={enlaceTelefono(c.telefono)}
                    className={`boton boton-secundario ${estilos.llamar}`}
                    aria-label={`Llamar a ${c.nombre}, ${formatearTelefono(c.telefono)}`}
                  >
                    <span className="cifra">{formatearTelefono(c.telefono)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
