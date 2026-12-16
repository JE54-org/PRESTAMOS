import Link from "next/link";
import { Suspense } from "react";
import { salir } from "@/app/acciones-ingreso";
import { AvisoSolicitudes } from "@/components/aviso-solicitudes";
import { ContadorCobros } from "@/components/contador-cobros";
import { Marca } from "@/components/marca";
import Navegacion, { EnlacesNavegacion } from "@/components/navegacion";
import { requerirAdministrador } from "@/lib/servidor/sesion";
import estilos from "./layout.module.css";

/**
 * Si no hay administrador, vuelve al ingreso (R-12). Corre en paralelo con las páginas y no
 * protege su contenido: cada lectura de datos y acción de /admin usa la capa de acceso.
 */
async function SoloAdministrador() {
  await requerirAdministrador();
  return null;
}

export default function LayoutAdmin({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <Suspense fallback={null}>
        <SoloAdministrador />
      </Suspense>
      <header className={estilos.barra}>
        <div className={estilos.interior}>
          <Link href="/admin" className={estilos.inicio} aria-label="Préstamos JE, panel">
            <Marca />
          </Link>
          {/* La ficha del cliente (/admin/clientes/[id]) no conoce su dirección al prerenderizar:
              mientras tanto se ve la barra sin sección activa ni contador. */}
          <Suspense fallback={<EnlacesNavegacion ruta={null} />}>
            <Navegacion
              contador={
                <Suspense fallback={null}>
                  <ContadorCobros />
                </Suspense>
              }
            />
          </Suspense>
          <form action={salir}>
            <button type="submit" className={estilos.salir}>
              Salir
            </button>
          </form>
        </div>
      </header>
      <Suspense fallback={null}>
        <AvisoSolicitudes />
      </Suspense>
      {children}
    </>
  );
}
