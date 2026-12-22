// Botón para escribirle al cliente por WhatsApp (T-27). Solo aparece si el teléfono es un celular de
// Colombia (`enlaceWhatsApp`); abre el chat en una pestaña nueva (o en la app de WhatsApp).
import { enlaceWhatsApp } from "@/lib/cliente";

/** Globo de chat con un teléfono adentro, con el trazo de los demás íconos de la app. */
const ICONO_WHATSAPP = (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3.5 20.5l1.3-4.3A8.6 8.6 0 1 1 8 19.4z" />
    <path d="M9 8.2h1.5l.8 1.9-1 .7a5 5 0 0 0 2.9 2.9l.7-1 1.9.8v1.5a.8.8 0 0 1-.8.8A7 7 0 0 1 8.2 9a.8.8 0 0 1 .8-.8z" />
  </svg>
);

export function BotonWhatsApp({
  telefono,
  nombre,
  className,
  conTexto = false,
}: {
  telefono: string;
  nombre: string;
  className?: string;
  /** Con la palabra "WhatsApp" junto al ícono (en la ficha); sin ella, solo el ícono. */
  conTexto?: boolean;
}) {
  const enlace = enlaceWhatsApp(telefono);
  if (!enlace) return null;
  return (
    <a
      href={enlace}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      aria-label={`WhatsApp de ${nombre}`}
      title={`WhatsApp de ${nombre}`}
    >
      {ICONO_WHATSAPP}
      {conTexto && <span>WhatsApp</span>}
    </a>
  );
}
