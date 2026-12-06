import Link from "next/link";
import { Marca } from "@/components/marca";
import Navegacion from "@/components/navegacion";
import estilos from "./layout.module.css";

export default function LayoutAdmin({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className={estilos.barra}>
        <div className={estilos.interior}>
          <Link href="/admin" className={estilos.inicio} aria-label="Préstamos JE, panel">
            <Marca />
          </Link>
          <Navegacion />
          <Link href="/" className={estilos.salir}>
            Salir
          </Link>
        </div>
      </header>
      {children}
    </>
  );
}
