"use client";

import Link from "next/link";
import { useState } from "react";
import { coincideCliente, enlaceTelefono, formatearTelefono } from "@/lib/cliente";
import { formatearCedula } from "@/lib/ingreso";
import type { ClienteListado } from "@/lib/servidor/clientes";
import estilos from "./clientes.module.css";

export function ListaClientes({ clientes }: { clientes: ClienteListado[] }) {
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

  const visibles = clientes.filter((c) => coincideCliente(c, busqueda));

  return (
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
        {visibles.length === clientes.length
          ? `${clientes.length} ${clientes.length === 1 ? "cliente" : "clientes"}`
          : `${visibles.length} de ${clientes.length}`}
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
  );
}
