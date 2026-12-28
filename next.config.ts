import type { NextConfig } from "next";

// Encabezados de seguridad básicos para todas las rutas (T-08a). Valores de la guía de Next 16
// (node_modules/next/dist/docs/app/api-reference/config/next-config-js/headers.md, "Options"):
// - X-Frame-Options DENY: el portal nunca se muestra dentro de un iframe (contra clickjacking).
// - X-Content-Type-Options nosniff: el navegador no adivina el tipo de los archivos.
// - Referrer-Policy strict-origin-when-cross-origin: al salir a otro sitio no se manda la ruta
//   (p. ej. el id del cliente en /admin/clientes/<id>), solo el dominio.
// - Permissions-Policy: la app no usa cámara, micrófono ni ubicación.
// No se agrega Content-Security-Policy: con nonces haría dinámicas todas las páginas y sin
// ellos choca con los scripts en línea de Next; queda como propuesta.
const ENCABEZADOS_SEGURIDAD = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Solo para `npm run dev`: deja abrir la app desde el celular en la red local (T-30), p. ej.
  // `DEV_ORIGEN=192.168.1.15 npm run dev`. En producción no tiene efecto.
  allowedDevOrigins: process.env.DEV_ORIGEN ? [process.env.DEV_ORIGEN] : [],
  // En desarrollo Next escribe las acciones del servidor con sus argumentos, también la contraseña
  // del ingreso: apagado (node_modules/next/dist/docs/app/api-reference/config/next-config-js/logging.md).
  logging: { serverFunctions: false },
  // El simulador pasó a /admin con el portal único (T-09); el enlace viejo sigue sirviendo.
  redirects() {
    return [{ source: "/simulador", destination: "/admin/simulador", permanent: false }];
  },
  headers() {
    return [{ source: "/:path*", headers: ENCABEZADOS_SEGURIDAD }];
  },
};

export default nextConfig;
