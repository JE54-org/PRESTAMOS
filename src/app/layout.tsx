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
  // App instalable en iPhone y iPad (R-11, T-26): abre sin barra de Safari, con este nombre
  // bajo el ícono y la barra de estado del color de la página. El manifiesto (manifest.ts)
  // cubre Android y PC; el ícono de inicio lo pone apple-icon.tsx.
  appleWebApp: {
    capable: true,
    title: "Préstamos JE",
    statusBarStyle: "default",
  },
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
