"use client";

// Botón "Instalar app" de la pantalla de ingreso (R-11, T-26). Qué se ofrece lo decide
// ofertaInstalacion (src/lib/instalable.ts):
// - Android y PC con Chrome/Edge: el navegador avisa con beforeinstallprompt; se guarda el aviso
//   y el botón abre la ventana de instalación del navegador.
// - iPhone y iPad: no hay ese aviso; el botón despliega cómo agregarla a inicio desde Compartir.
// - Ya instalada o en un navegador que no deja instalar: no se muestra nada.
import { useState, useSyncExternalStore } from "react";
import { esIOS, ofertaInstalacion, type OfertaInstalacion } from "@/lib/instalable";
import estilos from "./ingreso.module.css";

/** Aviso de instalación de Chromium (aún no está en los tipos del DOM de TypeScript). */
interface AvisoInstalacion extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Estado compartido fuera de React: Chrome puede mandar el aviso antes de que la página termine
// de hidratarse, así que se escucha desde que carga este módulo en el navegador.
let avisoGuardado: AvisoInstalacion | null = null;
let recienInstalada = false;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((oyente) => oyente());
const MODO_APP = "(display-mode: standalone)";

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // Se muestra el botón propio en vez de la mini barra del navegador.
    avisoGuardado = e as AvisoInstalacion;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    avisoGuardado = null;
    recienInstalada = true;
    avisar();
  });
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  const modo = window.matchMedia(MODO_APP);
  modo.addEventListener("change", oyente);
  return () => {
    oyentes.delete(oyente);
    modo.removeEventListener("change", oyente);
  };
}

function ofertaActual(): OfertaInstalacion {
  const instalada =
    recienInstalada ||
    window.matchMedia(MODO_APP).matches ||
    // Safari de iPhone marca así la app abierta desde el ícono de inicio.
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ofertaInstalacion({
    instalada,
    hayAvisoNativo: avisoGuardado !== null,
    ios: esIOS(navigator.userAgent, navigator.maxTouchPoints),
  });
}

// En el servidor no se sabe el navegador: no se pinta nada y se decide al hidratar.
const ofertaServidor = (): OfertaInstalacion => "nada";

export default function InstalarApp() {
  const oferta = useSyncExternalStore(suscribir, ofertaActual, ofertaServidor);
  const [verPasos, setVerPasos] = useState(false);

  if (oferta === "nada") return null;
  const conPasos = oferta === "instrucciones-ios";

  async function instalar() {
    if (conPasos) {
      setVerPasos((v) => !v);
      return;
    }
    const aviso = avisoGuardado;
    if (!aviso) return;
    // El aviso sirve una sola vez: se suelta y, si acepta, llega appinstalled.
    avisoGuardado = null;
    try {
      await aviso.prompt();
      await aviso.userChoice;
    } catch (error) {
      // Si el navegador rechaza el aviso (p. ej. ya se usó), se deja constancia y el botón se oculta.
      console.warn("No se pudo abrir la ventana de instalación del navegador:", error);
    } finally {
      avisar(); // Sin aviso guardado el botón se oculta, haya aceptado o no.
    }
  }

  return (
    <div className={estilos.instalar}>
      <button
        type="button"
        className={`boton boton-secundario ${estilos.botonInstalar}`}
        onClick={instalar}
        aria-expanded={conPasos ? verPasos : undefined}
        aria-controls={conPasos ? "pasos-instalar" : undefined}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M12 3v11m0 0-4.5-4.5M12 14l4.5-4.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        Instalar app
      </button>
      {conPasos && (
        <div id="pasos-instalar" className={estilos.pasosInstalar} hidden={!verPasos}>
          <p>
            Si no ves <b>Agregar a inicio</b>, abre esta página en <b>Safari</b> (los navegadores
            dentro de WhatsApp o Facebook no tienen esa opción).
          </p>
          <p>Para tenerla en tu pantalla de inicio:</p>
          <ol>
            <li>
              Toca <b>Compartir</b> (el cuadrado con la flecha hacia arriba).
            </li>
            <li>
              Elige <b>Agregar a inicio</b>.
            </li>
            <li>
              Toca <b>Agregar</b>.
            </li>
          </ol>
          <p>Al abrir la app desde el ícono, ingresa una vez con tus datos.</p>
        </div>
      )}
    </div>
  );
}
