"use client";

import Link from "next/link";
import { useState } from "react";
import { BotonWhatsApp } from "@/components/boton-whatsapp";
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
import {
  contarPorFiltro,
  cumpleFiltro,
  enlaceAbonar,
  FILTROS_ESTADO,
  type EstadoCliente,
  type FiltroEstado,
} from "@/lib/estado-clientes";
import { formatearCedula } from "@/lib/ingreso";
import { formatearPesos } from "@/lib/prestamo";
import type { ClienteListado } from "@/lib/servidor/clientes";
import estilos from "./clientes.module.css";

const NOMBRE_VISTA: Record<VistaClientes, string> = {
  todos: "Todos",
  mios: "Míos",
  trabajadores: "De trabajadores",
};

const VISTAS: readonly VistaClientes[] = ["todos", "mios", "trabajadores"];

const NOMBRE_FILTRO: Record<FiltroEstado, string> = {
  todos: "Todos",
  deben: "Deben",
  mora: "En mora",
  activos: "Con préstamo",
};

/** Lo que se dice cuando nadie de la pestaña entra en el filtro. */
const NADIE: Record<Exclude<FiltroEstado, "todos">, string> = {
  deben: "Nadie de aquí te debe.",
  mora: "Nadie de aquí está en mora.",
  activos: "Nadie de aquí tiene préstamos activos.",
};

/** Deja el filtro de estado en la dirección, para que Atrás y recargar lo conserven (la pestaña no). */
function guardarFiltroEnDireccion(filtro: FiltroEstado) {
  const url = new URL(window.location.href);
  if (filtro === "todos") url.searchParams.delete("estado");
  else url.searchParams.set("estado", filtro);
  window.history.replaceState(null, "", url);
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

const contar = (n: number) => `${n} ${n === 1 ? "cliente" : "clientes"}`;

/**
 * Lista de clientes (R-01) separada por dueño (T-18): "Todos", "Míos" y "De trabajadores", con
 * filtro por trabajador; y por estado (T-20): deben, en mora o con préstamo, con el saldo, la mora
 * y el botón Abonar de cada cliente. Al llegar desde una cifra del panel, abre ese filtro sobre
 * todos los clientes. El buscador busca dentro de lo elegido. Cada cliente lleva a su ficha (T-07d).
 */
export function ListaClientes({
  clientes,
  estados,
  filtroInicial,
}: {
  clientes: ClienteListado[];
  /** Saldo y mora por cliente; null si no se pudieron leer (la lista sigue, sin filtros). */
  estados: Record<string, EstadoCliente> | null;
  filtroInicial: FiltroEstado;
}) {
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>(estados ? filtroInicial : "todos");
  const [vista, setVista] = useState<VistaClientes>(filtroInicial === "todos" ? "mios" : "todos");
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
  const porEstado = estados ? contarPorFiltro(deVista, estados) : null;
  const conEstado = deVista.filter((c) => cumpleFiltro(estados?.[c.id], filtroEstado));
  const visibles = conEstado.filter((c) => coincideCliente(c, busqueda));
  const enTrabajadores = vista === "trabajadores";

  function elegirFiltro(f: FiltroEstado) {
    setFiltroEstado(f);
    guardarFiltroEnDireccion(f);
  }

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

      {porEstado ? (
        <fieldset className={estilos.estados}>
          <legend className="solo-lector">Qué clientes ver según lo que deben</legend>
          <div className={`${campos.segmentos} ${estilos.segmentosEstado}`}>
            {FILTROS_ESTADO.map((f) => (
              <label key={f} className={f === filtroEstado ? campos.segmentoActivo : undefined}>
                <input
                  type="radio"
                  name="estado-clientes"
                  value={f}
                  checked={f === filtroEstado}
                  onChange={() => elegirFiltro(f)}
                />
                {NOMBRE_FILTRO[f]}
                <span className={`cifra ${estilos.cuentaVista}`}>{porEstado[f]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="aviso-error" role="alert">
          No se pudieron leer los saldos en este momento. Recarga la página en un rato.
        </p>
      )}

      {deVista.length === 0 ? (
        <p className="panel">
          {enTrabajadores
            ? "Tus trabajadores todavía no tienen clientes."
            : vista === "todos"
              ? "Todavía no tienes clientes."
              : "Todavía no tienes clientes propios."}
        </p>
      ) : filtroEstado !== "todos" && conEstado.length === 0 ? (
        <p className="panel">{NADIE[filtroEstado]}</p>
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
            {visibles.length === conEstado.length
              ? contar(conEstado.length)
              : `${visibles.length} de ${conEstado.length}`}
            {/* El panel cuenta préstamos; aquí se ven sus clientes: se dice cuántos préstamos son. */}
            {filtroEstado === "activos" &&
              ` con ${plural(
                conEstado.reduce((n, c) => n + (estados?.[c.id]?.prestamosActivos ?? 0), 0),
                "préstamo activo",
                "préstamos activos",
              )}`}
          </p>

          {visibles.length === 0 ? (
            <p className="panel">Nadie coincide con «{busqueda.trim()}».</p>
          ) : (
            <ul className={estilos.lista}>
              {visibles.map((c) => {
                const estado = estados?.[c.id];
                const abonar = enlaceAbonar(estado, c.cedula);
                return (
                  <li key={c.id} className={estilos.fila}>
                    {/* Toda la parte del cliente lleva a su ficha (T-07d). */}
                    <Link href={`/admin/clientes/${c.id}`} className={estilos.persona}>
                      <b className={estilos.nombre}>{c.nombre}</b>
                      <span>
                        {c.barrio} · C.C. <span className="cifra">{formatearCedula(c.cedula)}</span>
                      </span>
                      {c.trabajador !== null && (
                        <span className={estilos.dueno}>De {c.trabajador}</span>
                      )}
                      {estado && estado.saldo > 0 && (
                        <span className={estilos.saldo}>
                          Debe <b className="cifra">{formatearPesos(estado.saldo)}</b>
                        </span>
                      )}
                      {estado && estado.vencido > 0 && (
                        <span className={estilos.mora}>
                          {dias(estado.diasAtraso)} de mora ·{" "}
                          <b className="cifra">{formatearPesos(estado.vencido)}</b> vencidos
                        </span>
                      )}
                    </Link>
                    <div className={estilos.accionesFila}>
                      <a
                        href={enlaceTelefono(c.telefono)}
                        className={`boton boton-secundario ${estilos.llamar}`}
                        aria-label={`Llamar a ${c.nombre}, ${formatearTelefono(c.telefono)}`}
                      >
                        <span className="cifra">{formatearTelefono(c.telefono)}</span>
                      </a>
                      <BotonWhatsApp
                        telefono={c.telefono}
                        nombre={c.nombre}
                        className={`boton boton-secundario ${estilos.llamar}`}
                      />
                      {abonar && (
                        <Link
                          href={abonar}
                          className={`boton ${estilos.llamar}`}
                          aria-label={`Abonar a ${c.nombre}`}
                        >
                          Abonar
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}
