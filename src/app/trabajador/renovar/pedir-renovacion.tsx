"use client";

import { useState } from "react";
import { FormularioRenovacionPedida } from "@/components/formulario-renovacion-pedida";
import { formularioInicial, type PrestamoParaRenovar } from "@/lib/renovacion";
import { pedirRenovacionAccion } from "../acciones-cambios";
import { Enviada } from "../enviada";

/** El trabajador pide renovar un préstamo suyo (R-16, R-06; T-32). */
export function PedirRenovacion({ prestamo, hoy }: { prestamo: PrestamoParaRenovar; hoy: string }) {
  const [enviada, setEnviada] = useState(false);
  if (enviada) return <Enviada>Pediste renovar a {prestamo.cliente.nombre}.</Enviada>;
  return (
    <FormularioRenovacionPedida
      modo="pedir"
      prefijo="renovar"
      prestamo={prestamo}
      hoy={hoy}
      valoresIniciales={formularioInicial(prestamo, hoy)}
      accion={pedirRenovacionAccion}
      alListo={() => setEnviada(true)}
    />
  );
}
