// GET /api/salud: chequeo de salud del despliegue (T-08a). 200 si la app y la base responden,
// 503 si la base no. Sin sesión (el proxy no cubre /api) y sin datos ni secretos en la respuesta.
import { connection } from "next/server";
import { baseResponde } from "@/lib/servidor/salud";

const SIN_CACHE = { "Cache-Control": "no-store" };

export async function GET() {
  // Con cacheComponents, sin esto el build intentaría prerenderizar la respuesta (guía de Next 16:
  // app/getting-started/route-handlers.md, "With Cache Components"; functions/connection.md).
  await connection();
  const ok = await baseResponde();
  return Response.json(
    { estado: ok ? "ok" : "sin-base" },
    { status: ok ? 200 : 503, headers: SIN_CACHE },
  );
}
