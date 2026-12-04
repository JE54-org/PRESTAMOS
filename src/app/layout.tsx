import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Préstamos",
  description: "Administración de la cartera de préstamos",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-CO">
      <body>{children}</body>
    </html>
  );
}
