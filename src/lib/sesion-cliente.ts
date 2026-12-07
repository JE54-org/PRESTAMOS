// Sesión del cliente (R-07, R-08): una cookie firmada con HMAC-SHA256 que dice qué cliente es y
// hasta cuándo vale. No lleva datos de la cuenta; solo el id. Sin firma válida o vencida, no hay
// sesión. Lógica pura (sin Next) para poder probarla; la cookie la pone el servidor.
import { createHmac, timingSafeEqual } from "node:crypto";

/** Nombre de la cookie de la sesión del cliente. */
export const COOKIE_CLIENTE = "pje_cliente";

/** Duración de la sesión del cliente: 8 horas. */
export const DURACION_SESION_CLIENTE_MS = 8 * 60 * 60 * 1000;

/** El secreto debe tener al menos 32 caracteres (se genera con `openssl rand -base64 48`). */
export const LARGO_MINIMO_SECRETO = 32;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Contenido {
  c: string;
  e: number;
}

function revisarSecreto(secreto: string): void {
  if (secreto.length < LARGO_MINIMO_SECRETO) {
    throw new Error(`SESION_SECRETO debe tener al menos ${LARGO_MINIMO_SECRETO} caracteres`);
  }
}

function firma(datos: string, secreto: string): Buffer {
  return createHmac("sha256", secreto).update(datos).digest();
}

/** Arma el valor de la cookie para `clienteId`, válido hasta `ahoraMs + duracionMs`. */
export function firmarSesionCliente(
  clienteId: string,
  ahoraMs: number,
  secreto: string,
  duracionMs: number = DURACION_SESION_CLIENTE_MS,
): string {
  revisarSecreto(secreto);
  if (!UUID.test(clienteId)) throw new Error("Id de cliente inválido");
  const contenido: Contenido = { c: clienteId, e: ahoraMs + duracionMs };
  const datos = Buffer.from(JSON.stringify(contenido)).toString("base64url");
  return `${datos}.${firma(datos, secreto).toString("base64url")}`;
}

/** Devuelve el id del cliente si la cookie tiene firma válida y no ha vencido; si no, null. */
export function verificarSesionCliente(
  valor: string | undefined,
  ahoraMs: number,
  secreto: string,
): string | null {
  revisarSecreto(secreto);
  if (!valor) return null;
  const partes = valor.split(".");
  if (partes.length !== 2) return null;
  const [datos, firmaRecibida] = partes;

  const esperada = firma(datos, secreto);
  const recibida = Buffer.from(firmaRecibida, "base64url");
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return null;

  let contenido: unknown;
  try {
    contenido = JSON.parse(Buffer.from(datos, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof contenido !== "object" || contenido === null) return null;
  const { c, e } = contenido as Partial<Contenido>;
  if (typeof c !== "string" || !UUID.test(c)) return null;
  if (typeof e !== "number" || !Number.isFinite(e) || e <= ahoraMs) return null;
  return c;
}
