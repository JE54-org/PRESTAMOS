import { FormularioCliente } from "./formulario-cliente";

export const metadata = { title: "Nuevo cliente" };

export default function NuevoCliente() {
  return (
    <main className="contenido">
      <header className="encabezado-pagina">
        <h1>Nuevo cliente</h1>
        <p>Con la cédula el cliente podrá consultar su cuenta. Después le creas el préstamo.</p>
      </header>
      <FormularioCliente />
    </main>
  );
}
