import { disponibleEnCaja } from "@/lib/servidor/caja";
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
      {/* Sin await: el formulario se muestra ya y el aviso de caja llega después (use + Suspense). */}
      <FormularioCliente disponible={disponibleEnCaja()} />
    </main>
  );
}
