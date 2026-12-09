import { disponibleEnCaja } from "@/lib/servidor/caja";
import { opcionesTrabajadores } from "@/lib/servidor/trabajadores";
import { FormularioCliente } from "./formulario-cliente";

export const metadata = { title: "Nuevo cliente" };

export default function NuevoCliente() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Nuevo cliente</h1>
        <p>
          Con la cédula el cliente podrá consultar su cuenta. Si ya le vas a prestar, crea el
          préstamo en el mismo paso.
        </p>
      </header>
      {/* Sin await: el formulario se muestra ya; el aviso de caja y la lista de trabajadores llegan
          después (use + Suspense). */}
      <FormularioCliente disponible={disponibleEnCaja()} trabajadores={opcionesTrabajadores()} />
    </main>
  );
}
