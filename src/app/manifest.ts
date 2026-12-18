// Manifiesto de la app instalable (R-11, T-26): con él Chrome, Edge y Android ofrecen
// instalar Préstamos JE y la abren sin barra del navegador. Next lo sirve en
// /manifest.webmanifest y agrega el <link rel="manifest"> en todas las páginas.
import type { MetadataRoute } from "next";
import { ICONOS_MANIFIESTO } from "@/lib/instalable";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Préstamos JE",
    short_name: "Préstamos JE",
    description: "Estado de cuenta para clientes y administración de la cartera de Préstamos JE",
    lang: "es-CO",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // Verde billete (--verde en globals.css): barra del sistema y pantalla de arranque.
    theme_color: "#00463c",
    background_color: "#00463c",
    icons: [...ICONOS_MANIFIESTO],
  };
}
