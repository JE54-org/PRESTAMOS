# Decisiones: Prestamos

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-12-04 | Se crea el esqueleto del proyecto: propio, en construcción, capas: software | Arranque con /arnes:iniciar |
| 2026-12-04 | El marketplace del arnés se declara en `.claude/settings.json` (`extraKnownMarketplaces`, repo de GitHub) | Que el proyecto funcione con el arnés al clonarlo en otra máquina, sin Docker |
| 2026-12-04 | `.vscode/` no se versiona | Configuración personal del editor |
| 2026-12-04 | El primer commit va directo a `main` | Repo vacío; las tareas siguientes van en ramas `<ID-tarea>/<descripcion>` |
| 2026-12-04 | Stack: Next.js 16 (App Router) + TypeScript, Supabase (Postgres) y Vercel, en planes gratis | Elección del responsable; costo $0 (R-13). Riesgos por confirmar en T-05/T-08: el plan gratis de Supabase pausa proyectos inactivos y no trae respaldos descargables, así que hará falta un respaldo propio |
| 2026-12-04 | Pruebas con Vitest; formato con Prettier; lint con ESLint (config de Next) | Rápidas, mantenidas y portables (x86/ARM64) |
| 2026-12-04 | Sin fuentes de Google en el layout (fuentes del sistema) | Compila sin red y carga más rápido en celular |
| 2026-12-04 | Cuota redondeada hacia arriba a la centena; la última cuota ajusta la diferencia | Más fácil de cobrar en efectivo; el total cuadra exacto (R-02) |
| 2026-12-04 | Al renovar, plazo y frecuencia se eligen de nuevo (se proponen los del préstamo original) | Decisión del responsable (R-06) |
| 2026-12-04 | Datos del cliente: cédula, nombre, teléfono, dirección y barrio | Decisión del responsable (R-01); dirección y barrio sirven a las rutas de la fase siguiente |
| 2026-12-04 | Se trabaja en local; se despliega solo cuando el responsable lo diga | Pulir antes de publicar |
| 2026-12-04 | `CLAUDE.md`, `AGENTS.md` y `Docs/` fuera de Prettier | Son documentos del arnés; el hook lee `Docs/contexto.md` y no conviene reformatearlos |
| 2026-12-04 | Se dejan `cacheComponents` y `partialPrefetching` activos en `next.config.ts` (vienen en la plantilla de Next 16.5) | Es el modelo de caché recomendado por Next 16. Ojo en T-05 a T-07: los datos de la cartera y la sesión no deben quedar en caché; revisar la guía `node_modules/next/dist/docs/app/getting-started/caching.md` antes de leer datos |
| 2026-12-04 | Node `>=24` (`engines` en `package.json` y `.nvmrc`); en local corre Node 26 | Fijar la versión para que el build sea igual en otra máquina; la versión de Vercel se confirma en T-08 |
| 2026-12-04 | `AGENTS.md` lo genera y lo reescribe `next dev`; se versiona tal cual y no se edita a mano | Archivo generado por Next 16 con instrucciones para agentes |
