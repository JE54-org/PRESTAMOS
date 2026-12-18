// App instalable (R-11, T-26): íconos del manifiesto y qué ofrece el botón "Instalar app".
// Sin service worker ni modo sin conexión (ver Docs/decisiones.md): solo manifiesto e íconos.

/** Íconos que nombra el manifiesto. Cada `src` es un route handler en `src/app<src>/route.ts`
 *  que dibuja el ícono con next/og (src/app/iconos/dibujo.tsx). */
export const ICONOS_MANIFIESTO = [
  { src: "/iconos/192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/iconos/512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/iconos/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
] as const;

/** Qué muestra el botón de instalar:
 *  - "nada": ya corre instalada o el navegador no deja instalar;
 *  - "nativo": Android o PC con Chrome/Edge, que ofrecieron instalar (beforeinstallprompt);
 *  - "instrucciones-ios": iPhone o iPad, donde se instala a mano desde Compartir. */
export type OfertaInstalacion = "nada" | "nativo" | "instrucciones-ios";

export type EstadoNavegador = {
  /** Ya abre como app (display-mode standalone o navigator.standalone en iPhone). */
  instalada: boolean;
  /** El navegador disparó beforeinstallprompt y el evento quedó guardado. */
  hayAvisoNativo: boolean;
  /** iPhone o iPad (ver esIOS). */
  ios: boolean;
};

export function ofertaInstalacion({
  instalada,
  hayAvisoNativo,
  ios,
}: EstadoNavegador): OfertaInstalacion {
  if (instalada) return "nada";
  if (hayAvisoNativo) return "nativo";
  if (ios) return "instrucciones-ios";
  return "nada";
}

/** iPhone, iPod o iPad. Desde iPadOS 13 el iPad se presenta como Mac ("Macintosh"), así que
 *  se reconoce por la pantalla táctil (un Mac de escritorio tiene 0 puntos táctiles). */
export function esIOS(userAgent: string, puntosTactiles: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && puntosTactiles > 1;
}
