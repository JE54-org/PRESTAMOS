import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Préstamos JE",
    template: "%s · Préstamos JE",
  },
  description:
    "Portal de Préstamos JE: estado de cuenta para clientes y administración de la cartera",
  applicationName: "Préstamos JE",
};

export const viewport: Viewport = {
  themeColor: "#00463c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-CO">
      <body>{children}</body>
    </html>
  );
}
