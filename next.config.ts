import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // El simulador pasó a /admin con el portal único (T-09); el enlace viejo sigue sirviendo.
  redirects() {
    return [{ source: "/simulador", destination: "/admin/simulador", permanent: false }];
  },
};

export default nextConfig;
