import Link from "next/link";
import { Suspense } from "react";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { cajaParaPrestar } from "@/lib/servidor/caja";
import { leerPrestamoParaRenovar } from "@/lib/servidor/renovaciones";
import { Renovar } from "./renovar";

export const metadata = { title: "Renovar préstamo" };

async function Contenido({
  parametros,
}: {
  parametros: PageProps<"/admin/renovar">["searchParams"];
}) {
  const sp = await parametros;
  const id = typeof sp.prestamo === "string" ? sp.prestamo : "";
  const { hoy, prestamo, pagosPorAprobar } = await leerPrestamoParaRenovar(id);
  if (!prestamo) {
    return (
      <div className="panel">
        <p>
          {id === ""
            ? "Elige el préstamo que vas a renovar desde la pantalla de abonar."
            : "No se encontró ese préstamo, o ya no está activo (un préstamo pagado no se renueva: es un préstamo nuevo)."}
        </p>
        <Link href="/admin/abonar" className="boton">
          Buscar el préstamo
        </Link>
      </div>
    );
  }
  // Sin await: la pantalla se muestra ya; el aviso de la caja llega después (use + Suspense).
  return (
    <Renovar
      key={prestamo.id}
      prestamo={prestamo}
      hoy={hoy}
      pagosPorAprobar={pagosPorAprobar}
      caja={cajaParaPrestar()}
    />
  );
}

export default function PaginaRenovar({ searchParams }: PageProps<"/admin/renovar">) {
  return (
    <main className="contenido">
      <EncabezadoModulo titulo="Renovar préstamo">
        Le entregas dinero nuevo y se suma a lo que debe: queda un solo préstamo.
      </EncabezadoModulo>
      <Suspense fallback={<p className="panel">Cargando el préstamo…</p>}>
        <Contenido parametros={searchParams} />
      </Suspense>
    </main>
  );
}
