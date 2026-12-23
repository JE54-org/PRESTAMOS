import { EncabezadoModulo } from "@/components/encabezado-modulo";
import { cajaParaPrestar } from "@/lib/servidor/caja";
import { opcionesTrabajadores } from "@/lib/servidor/trabajadores";
import { FormularioCliente } from "./formulario-cliente";

export const metadata = { title: "Nuevo cliente" };

export default function NuevoCliente() {
  return (
    <main className="contenido">
      <EncabezadoModulo
        titulo="Nuevo cliente"
        pasos={[{ href: "/admin/clientes", nombre: "Clientes" }]}
      >
        Con la cédula el cliente podrá consultar su cuenta. Si ya le vas a prestar, crea el préstamo
        en el mismo paso.
      </EncabezadoModulo>
      {/* Sin await: el formulario se muestra ya; el aviso de caja y la lista de trabajadores llegan
          después (use + Suspense). */}
      <FormularioCliente caja={cajaParaPrestar()} trabajadores={opcionesTrabajadores()} />
    </main>
  );
}
