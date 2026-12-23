import type { Metadata } from "next";
import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { Referencia } from "./referencia";
import Simulador from "./simulador";

export const metadata: Metadata = {
  title: "Simulador",
};

export default function PaginaSimulador() {
  return (
    <main className="contenido">
      <EncabezadoModulo titulo="Simulador de préstamo">
        Calcula el total, las cuotas y el calendario antes de prestar.
      </EncabezadoModulo>
      <Simulador />
      <Referencia />
    </main>
  );
}
