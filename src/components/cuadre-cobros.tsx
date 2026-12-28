import type { CuadreCobros } from "@/lib/cobro-trabajador";
import { formatearPesos } from "@/lib/prestamo";
import estilos from "./cuadre-cobros.module.css";

const pagos = (n: number) => (n === 1 ? "1 pago" : `${n} pagos`);

/**
 * Cuadre de los pagos que registró un trabajador (R-16, T-14b): lo cobrado frente a lo que el dueño
 * ya recibió (aprobado) y lo que falta entregar (por aprobar). Lo rechazado y lo
 * anulado van aparte. Lo usan el
 * área del trabajador y Trabajadores del dueño; `vista` cambia solo las palabras.
 */
export function CifrasCuadre({
  cuadre,
  vista,
}: {
  cuadre: CuadreCobros;
  vista: "trabajador" | "dueno";
}) {
  const delTrabajador = vista === "trabajador";
  return (
    <dl className={estilos.cuadre}>
      <div>
        <dt>Cobrado</dt>
        <dd>
          <span className="cifra">{formatearPesos(cuadre.cobrado)}</span>
          <small>Aprobado + por aprobar</small>
        </dd>
      </div>
      <div>
        <dt>Aprobado</dt>
        <dd>
          <span className="cifra">{formatearPesos(cuadre.aprobado)}</span>
          <small>
            {pagos(cuadre.cantidad.aprobado)} ·{" "}
            {delTrabajador ? "ya lo recibió el dueño" : "ya lo recibiste"}
          </small>
        </dd>
      </div>
      <div>
        <dt>Por aprobar</dt>
        <dd>
          <span className="cifra">{formatearPesos(cuadre.pendiente)}</span>
          <small>
            {pagos(cuadre.cantidad.pendiente)} ·{" "}
            {delTrabajador ? "por entregar al dueño" : "por recibir"}
          </small>
        </dd>
      </div>
      <div>
        <dt>Rechazado o cancelado</dt>
        <dd>
          <span className="cifra">{formatearPesos(cuadre.rechazado)}</span>
          <small>{pagos(cuadre.cantidad.rechazado)} · no cuenta en lo cobrado</small>
        </dd>
      </div>
      {cuadre.cantidad.anulado > 0 && (
        <div>
          <dt>Anulado</dt>
          <dd>
            <span className="cifra">{formatearPesos(cuadre.anulado)}</span>
            <small>
              {pagos(cuadre.cantidad.anulado)} · se aprobó y después se anuló; no cuenta
            </small>
          </dd>
        </div>
      )}
    </dl>
  );
}
