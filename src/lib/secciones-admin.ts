/** Módulos del administrador (T-30): el menú, la rejilla del panel y la sección activa salen de aquí. */
export type IconoSeccion =
  | "panel"
  | "clientes"
  | "abonar"
  | "caja"
  | "cierres"
  | "solicitudes"
  | "trabajadores"
  | "simulador"
  | "metas";

export interface Seccion {
  ruta: string;
  nombre: string;
  icono: IconoSeccion;
  /** Va en la barra de abajo del celular (caben cinco); el menú lateral de PC las lleva todas. */
  enBarra: boolean;
}

export const SECCIONES: readonly Seccion[] = [
  { ruta: "/admin", nombre: "Panel", icono: "panel", enBarra: true },
  { ruta: "/admin/clientes", nombre: "Clientes", icono: "clientes", enBarra: true },
  { ruta: "/admin/abonar", nombre: "Abonar", icono: "abonar", enBarra: true },
  { ruta: "/admin/caja", nombre: "Caja", icono: "caja", enBarra: true },
  { ruta: "/admin/solicitudes", nombre: "Solicitudes", icono: "solicitudes", enBarra: true },
  { ruta: "/admin/trabajadores", nombre: "Trabajadores", icono: "trabajadores", enBarra: false },
  { ruta: "/admin/simulador", nombre: "Simulador", icono: "simulador", enBarra: false },
  { ruta: "/admin/metas", nombre: "Metas", icono: "metas", enBarra: false },
];

/** Los módulos del panel en celular: los que no caben en la barra de abajo. */
export const MODULOS_PANEL: readonly Omit<Seccion, "enBarra">[] = [
  { ruta: "/admin/trabajadores", nombre: "Trabajadores", icono: "trabajadores" },
  { ruta: "/admin/caja/cierres", nombre: "Cierres", icono: "cierres" },
  { ruta: "/admin/simulador", nombre: "Simulador", icono: "simulador" },
  { ruta: "/admin/metas", nombre: "Metas", icono: "metas" },
];

/**
 * La ruta de la sección a la que pertenece una dirección: las internas cuentan como su módulo
 * (la ficha es de Clientes; los cierres, de Caja). Renovar se abre desde Abonar. Sin módulo, null.
 */
export function seccionActiva(ruta: string | null): string | null {
  if (ruta === null) return null;
  if (ruta === "/admin") return "/admin";
  if (ruta === "/admin/renovar") return "/admin/abonar";
  const seccion = SECCIONES.find(
    (s) => s.ruta !== "/admin" && (ruta === s.ruta || ruta.startsWith(`${s.ruta}/`)),
  );
  return seccion?.ruta ?? null;
}
