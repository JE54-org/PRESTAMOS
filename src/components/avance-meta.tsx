// Avance de una meta de capital (R-17): dos barras (reunido y colocado) frente al monto, lo que falta,
// los días que quedan y cuánto reunir por día. Sin estado: sirve en el panel y en /admin/metas.
import type { AvanceMeta } from "@/lib/meta";
import { formatearPesos } from "@/lib/prestamo";
import { fechaLarga } from "@/lib/resumen";
import estilos from "./avance-meta.module.css";

function Barra({
  nombre,
  valor,
  porcentaje,
  falta,
  ayuda,
  tono,
}: {
  nombre: string;
  valor: number;
  porcentaje: number;
  falta: number;
  ayuda: string;
  tono: "reunido" | "colocado";
}) {
  return (
    <div className={estilos.barra} data-tono={tono}>
      <div className={estilos.renglon}>
        <span className={estilos.nombre}>{nombre}</span>
        <span className="cifra">{porcentaje} %</span>
      </div>
      <div
        className={estilos.riel}
        role="progressbar"
        aria-label={nombre}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={porcentaje}
      >
        <span style={{ width: `${porcentaje}%` }} />
      </div>
      <p className={estilos.detalle}>
        <span className="cifra">{formatearPesos(valor)}</span> · {ayuda}
        {falta > 0 ? (
          <>
            {" "}
            · faltan <span className="cifra">{formatearPesos(falta)}</span>
          </>
        ) : (
          " · ¡listo!"
        )}
      </p>
    </div>
  );
}

function Estado({ avance }: { avance: AvanceMeta }) {
  if (avance.cumplida) return <p className={estilos.estado}>¡Meta cumplida!</p>;
  if (avance.vencida) {
    return (
      <p className={estilos.estado} data-tono="vencida">
        Venció el {fechaLarga(avance.meta.fechaLimite)}. Crea una meta nueva o cámbiale la fecha.
      </p>
    );
  }
  const dias = avance.diasQuedan ?? 0;
  const cuando = dias === 0 ? "Vence hoy" : dias === 1 ? "Queda 1 día" : `Quedan ${dias} días`;
  return (
    <p className={estilos.estado}>
      {cuando}
      {avance.porDia !== null && (
        <>
          {" "}
          · reúne <b className="cifra">{formatearPesos(avance.porDia)}</b>{" "}
          {dias <= 1 ? "para llegar" : "por día"}
        </>
      )}
    </p>
  );
}

export function AvanceDeMeta({ avance, titulo }: { avance: AvanceMeta; titulo?: string }) {
  const { meta } = avance;
  return (
    <div className={estilos.avance}>
      <div className={estilos.cabeza}>
        {titulo && <span className={estilos.etiqueta}>{titulo}</span>}
        <h3 className={estilos.titulo}>{meta.nombre}</h3>
        <p className={estilos.objetivo}>
          <b className="cifra">{formatearPesos(meta.monto)}</b> al {fechaLarga(meta.fechaLimite)}
        </p>
      </div>
      <Barra
        nombre="Capital reunido"
        valor={avance.reunido}
        porcentaje={avance.porcentajeReunido}
        falta={avance.faltaReunir}
        ayuda="caja + prestado"
        tono="reunido"
      />
      <Barra
        nombre="Capital colocado"
        valor={avance.colocado}
        porcentaje={avance.porcentajeColocado}
        falta={avance.faltaColocar}
        ayuda="prestado"
        tono="colocado"
      />
      <Estado avance={avance} />
    </div>
  );
}
