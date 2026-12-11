import Link from "next/link";
import { Suspense } from "react";
import { salir } from "@/app/acciones-ingreso";
import estilos from "@/app/admin/layout.module.css";
import { Marca } from "@/components/marca";
import NavegacionTrabajador from "@/components/navegacion-trabajador";
import { requerirTrabajador } from "@/lib/servidor/sesion";

export const metadata = { title: { template: "%s · Trabajador", default: "Trabajador" } };

/**
 * Si no hay un trabajador activo con sesión, vuelve al ingreso (R-16, R-12). Como en /admin, no
 * protege el contenido: cada lectura y acción del área usa la capa de acceso.
 */
async function SoloTrabajador() {
  await requerirTrabajador();
  return null;
}

export default function LayoutTrabajador({ children }: LayoutProps<"/trabajador">) {
  return (
    <>
      <Suspense fallback={null}>
        <SoloTrabajador />
      </Suspense>
      <header className={estilos.barra}>
        <div className={estilos.interior}>
          <Link
            href="/trabajador"
            className={estilos.inicio}
            aria-label="Préstamos JE, mis clientes"
          >
            <Marca />
          </Link>
          <NavegacionTrabajador />
          <form action={salir}>
            <button type="submit" className={estilos.salir}>
              Salir
            </button>
          </form>
        </div>
      </header>
      {children}
    </>
  );
}
