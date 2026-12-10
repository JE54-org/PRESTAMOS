"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { Meta } from "@/lib/meta";
import { FormularioMeta } from "./formulario-meta";
import estilos from "./metas.module.css";

/** Una meta de la lista: su avance (llega armado del servidor) o, al tocar Editar, su formulario. */
export function MetaEditable({ meta, children }: { meta: Meta; children: ReactNode }) {
  const [editando, setEditando] = useState(false);
  const cerrar = useCallback(() => setEditando(false), []);
  if (editando) return <FormularioMeta meta={meta} alTerminar={cerrar} />;
  return (
    <>
      {children}
      <button
        type="button"
        className={`boton boton-secundario ${estilos.editar}`}
        onClick={() => setEditando(true)}
        aria-label={`Editar la meta ${meta.nombre}`}
      >
        Editar
      </button>
    </>
  );
}
