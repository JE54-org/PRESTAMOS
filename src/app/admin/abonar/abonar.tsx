"use client";
// Pantalla de abonar (R-04, T-07c): buscar al cliente, elegir el préstamo, escribir el valor,
// confirmar y guardar. Pensada para el celular: menos de 30 s de principio a fin.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import campos from "@/components/campos.module.css";
import {
  buscarPrestamos,
  MOTIVO_MAXIMO,
  validarAbonoNuevo,
  type AbonoGuardado,
  type CampoAbono,
  type ErroresAbono,
  type PrestamoParaAbonar,
} from "@/lib/abono";
import { fechaEnColombia, formatearPesos, leerPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import {
  anularAbonoAccion,
  registrarAbonoAccion,
  type EstadoAbono,
  type EstadoAnulacion,
} from "./acciones";
import estilos from "./abonar.module.css";

const MILES = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const INICIAL: EstadoAbono = { estado: "inicial" };
const INICIAL_ANULAR: EstadoAnulacion = { estado: "inicial" };

interface Props {
  prestamos: PrestamoParaAbonar[];
  hoy: string;
}

export function Abonar({ prestamos, hoy }: Props) {
  const parametros = useSearchParams();
  const [busqueda, setBusqueda] = useState(parametros.get("buscar") ?? "");
  const [elegido, setElegido] = useState<string | null>(parametros.get("prestamo"));
  const [ultimo, setUltimo] = useState<{ nombre: string; valor: number; saldo: number } | null>(
    null,
  );

  const prestamo = prestamos.find((p) => p.id === elegido) ?? null;

  if (prestamo) {
    return (
      <FichaAbono
        key={prestamo.id}
        prestamo={prestamo}
        hoy={hoy}
        alVolver={() => setElegido(null)}
        alGuardar={(valor, saldo) => {
          setUltimo({ nombre: prestamo.cliente.nombre, valor, saldo });
          // Si quedó pagado, el préstamo sale de la lista: se vuelve a la búsqueda con el aviso.
          if (saldo === 0) setElegido(null);
        }}
      />
    );
  }

  const visibles = buscarPrestamos(prestamos, busqueda);
  return (
    <>
      {ultimo && (
        <p role="status" className={estilos.guardado}>
          Abono de <b className="cifra">{formatearPesos(ultimo.valor)}</b> a {ultimo.nombre}{" "}
          guardado.{" "}
          {ultimo.saldo === 0 ? (
            <b>¡Quedó pagado completo!</b>
          ) : (
            <>
              Saldo: <b className="cifra">{formatearPesos(ultimo.saldo)}</b>
            </>
          )}
        </p>
      )}
      {prestamos.length === 0 ? (
        <p className="panel">No hay préstamos activos.</p>
      ) : (
        <>
          <div className={`campo ${estilos.buscador}`}>
            <label htmlFor="buscar-prestamo" className="solo-lector">
              Buscar cliente
            </label>
            <input
              id="buscar-prestamo"
              type="search"
              placeholder="Nombre, barrio o cédula"
              autoComplete="off"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          {visibles.length === 0 ? (
            <p className="panel">Nadie coincide con «{busqueda.trim()}».</p>
          ) : (
            <ul className={estilos.lista}>
              {visibles.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className={estilos.tarjeta}
                    onClick={() => {
                      setUltimo(null);
                      setElegido(p.id);
                    }}
                  >
                    <span className={estilos.quien}>
                      <b>{p.cliente.nombre}</b>
                      <small>
                        {p.cliente.barrio} · C.C. <span className="cifra">{p.cliente.cedula}</span>
                        {p.trabajador && ` · De ${p.trabajador}`}
                      </small>
                    </span>
                    <span className={estilos.cuanto}>
                      <span className="cifra">{formatearPesos(p.saldo)}</span>
                      {p.diasAtraso > 0 ? (
                        <small className={estilos.mora}>
                          {p.diasAtraso} {p.diasAtraso === 1 ? "día" : "días"} de atraso
                        </small>
                      ) : (
                        <small>Al día</small>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function FichaAbono({
  prestamo,
  hoy,
  alVolver,
  alGuardar,
}: {
  prestamo: PrestamoParaAbonar;
  hoy: string;
  alVolver: () => void;
  alGuardar: (valor: number, saldo: number) => void;
}) {
  const [estado, accion, enviando] = useActionState(registrarAbonoAccion, INICIAL);
  const [monto, setMonto] = useState(prestamo.sugerido > 0 ? MILES.format(prestamo.sugerido) : "");
  const [fecha, setFecha] = useState(hoy);
  const [revisando, setRevisando] = useState(false);
  const [erroresLocales, setErroresLocales] = useState<ErroresAbono | null>(null);
  const aviso = useRef<HTMLParagraphElement>(null);

  // Tras guardar, se avisa una vez a la lista y el formulario vuelve a empezar.
  const [vezVista, setVezVista] = useState(0);
  if (estado.estado === "guardado" && estado.vez !== vezVista) {
    setVezVista(estado.vez);
    setRevisando(false);
    setMonto("");
  }

  // El aviso a la lista (estado de otro componente) va después del render, no durante, y una sola
  // vez por guardado: `alGuardar` cambia en cada render de la lista.
  const avisada = useRef(0);
  useEffect(() => {
    if (estado.estado !== "guardado" || estado.vez === avisada.current) return;
    avisada.current = estado.vez;
    aviso.current?.focus();
    alGuardar(estado.valor, estado.saldo);
  }, [estado, alGuardar]);

  const errores: ErroresAbono = erroresLocales ?? (estado.estado === "error" ? estado.errores : {});
  const mensaje = erroresLocales === null && estado.estado === "error" ? estado.mensaje : undefined;
  const c = prestamo.cliente;

  function revisar() {
    const r = validarAbonoNuevo(
      { prestamo: prestamo.id, monto, fecha },
      { hoy: fechaEnColombia(new Date()), saldo: prestamo.saldo, desembolso: prestamo.desembolso },
    );
    if (!r.ok) {
      setErroresLocales(r.errores);
      const primero = (["monto", "fecha"] as CampoAbono[]).find((k) => r.errores[k]);
      if (primero) document.getElementById(`abono-${primero}`)?.focus();
      return;
    }
    setErroresLocales(null);
    setRevisando(true);
  }

  function formatearMonto() {
    try {
      const pesos = leerPesos(monto);
      if (pesos > 0) setMonto(MILES.format(pesos));
    } catch {
      // Se deja como está: al revisar, el error explica qué corregir.
    }
  }

  let valorRevisado = 0;
  try {
    valorRevisado = leerPesos(monto);
  } catch {
    valorRevisado = 0;
  }

  const errorDe = (campo: CampoAbono) =>
    errores[campo] ? (
      <small id={`abono-${campo}-error`} className={campos.error}>
        {errores[campo]}
      </small>
    ) : null;

  return (
    <>
      <button
        type="button"
        className={`boton boton-secundario ${estilos.volver}`}
        onClick={alVolver}
      >
        ← Otro cliente
      </button>

      <section className={`panel ${estilos.ficha}`} aria-labelledby="abono-cliente">
        <h2 id="abono-cliente">{c.nombre}</h2>
        <p className={estilos.dato}>
          {c.barrio} · C.C. <span className="cifra">{c.cedula}</span>
          {prestamo.trabajador && ` · De ${prestamo.trabajador}`}
        </p>
        <dl className={estilos.cifras}>
          <div>
            <dt>Saldo</dt>
            <dd className="cifra">{formatearPesos(prestamo.saldo)}</dd>
          </div>
          <div>
            <dt>En mora</dt>
            <dd className={`cifra ${prestamo.vencido > 0 ? estilos.mora : ""}`}>
              {formatearPesos(prestamo.vencido)}
            </dd>
          </div>
          <div>
            <dt>Cuota pendiente</dt>
            <dd>
              {prestamo.proximaVence ? (
                <>
                  <span className="cifra">{formatearPesos(prestamo.sugerido)}</span>
                  <small> · {fechaLarga(prestamo.proximaVence)}</small>
                </>
              ) : (
                "—"
              )}
            </dd>
          </div>
        </dl>
        <Link
          href={`/admin/renovar?prestamo=${prestamo.id}`}
          className={`boton boton-secundario ${estilos.renovar}`}
        >
          Renovar
        </Link>
      </section>

      {estado.estado === "guardado" && (
        <p ref={aviso} tabIndex={-1} role="status" className={estilos.guardado}>
          Abono de <b className="cifra">{formatearPesos(estado.valor)}</b> guardado. Saldo:{" "}
          <b className="cifra">{formatearPesos(estado.saldo)}</b>
        </p>
      )}

      <form action={accion} noValidate className={`${estilos.formulario} ${campos.formulario}`}>
        <input type="hidden" name="prestamo" value={prestamo.id} />
        <input type="hidden" name="monto" value={monto} />
        <input type="hidden" name="fecha" value={fecha} />

        {!revisando ? (
          <>
            <div className="campo">
              <label htmlFor="abono-monto">¿Cuánto pagó?</label>
              <div className={campos.conPrefijo}>
                <span aria-hidden="true">$</span>
                <input
                  id="abono-monto"
                  inputMode="numeric"
                  autoComplete="off"
                  value={monto}
                  onChange={(e) => {
                    setMonto(e.target.value);
                    setErroresLocales(null);
                  }}
                  onBlur={formatearMonto}
                  aria-invalid={errores.monto ? true : undefined}
                  aria-describedby={errores.monto ? "abono-monto-error" : undefined}
                />
              </div>
              {errorDe("monto")}
            </div>
            <div className="campo">
              <label htmlFor="abono-fecha">Fecha del pago</label>
              <input
                id="abono-fecha"
                type="date"
                min={prestamo.desembolso}
                max={hoy}
                value={fecha}
                onChange={(e) => {
                  setFecha(e.target.value);
                  setErroresLocales(null);
                }}
                aria-invalid={errores.fecha ? true : undefined}
                aria-describedby={errores.fecha ? "abono-fecha-error" : "abono-fecha-ayuda"}
              />
              {errorDe("fecha") ?? (
                <small id="abono-fecha-ayuda" className={campos.ayuda}>
                  Para cargar lo que ya te pagó antes, usa una fecha pasada.
                </small>
              )}
            </div>
            {mensaje && (
              <p className="aviso-error" role="alert">
                {mensaje}
              </p>
            )}
            <button type="button" className="boton" onClick={revisar}>
              Revisar abono
            </button>
          </>
        ) : (
          <>
            <p className={estilos.confirmar}>
              Vas a registrar <b className="cifra">{formatearPesos(valorRevisado)}</b> de {c.nombre}{" "}
              el {fechaLarga(fecha)}. El saldo queda en{" "}
              <b className="cifra">{formatearPesos(prestamo.saldo - valorRevisado)}</b>.
            </p>
            <div className={estilos.botones}>
              <button type="submit" className="boton" disabled={enviando}>
                {enviando ? "Guardando…" : "Confirmar abono"}
              </button>
              <button
                type="button"
                className="boton boton-secundario"
                disabled={enviando}
                onClick={() => setRevisando(false)}
              >
                Corregir
              </button>
            </div>
          </>
        )}
      </form>

      <section className={estilos.historial} aria-labelledby="abonos-titulo">
        <h2 id="abonos-titulo">Abonos de este préstamo</h2>
        {prestamo.abonos.length === 0 ? (
          <p className={estilos.dato}>Todavía no tiene abonos.</p>
        ) : (
          <ul>
            {prestamo.abonos.map((a) => (
              <AbonoConAnular key={a.id} abono={a} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function AbonoConAnular({ abono }: { abono: AbonoGuardado }) {
  const [estado, accion, enviando] = useActionState(anularAbonoAccion, INICIAL_ANULAR);
  const id = `anular-${abono.id}`;
  return (
    <li>
      <div className={estilos.abono}>
        <span>{fechaLarga(abono.fecha)}</span>
        <span className="cifra">{formatearPesos(abono.valor)}</span>
      </div>
      <details className={estilos.anular}>
        <summary>Anular</summary>
        <form action={accion} className={campos.formulario}>
          <input type="hidden" name="abono" value={abono.id} />
          <div className="campo">
            <label htmlFor={id}>¿Por qué lo anulas?</label>
            <input
              id={id}
              name="motivo"
              autoComplete="off"
              required
              minLength={3}
              maxLength={MOTIVO_MAXIMO}
              placeholder="Ej.: lo registré dos veces"
            />
          </div>
          {estado.estado === "error" && (
            <p className="aviso-error" role="alert">
              {estado.mensaje}
            </p>
          )}
          <button type="submit" className="boton boton-secundario" disabled={enviando}>
            {enviando ? "Anulando…" : `Anular abono de ${formatearPesos(abono.valor)}`}
          </button>
        </form>
      </details>
    </li>
  );
}
