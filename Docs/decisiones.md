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
| 2026-12-04 | Quincenal = cada 14 días; la primera cuota vence un periodo después del desembolso | Decisión del responsable (R-03) |
| 2026-12-04 | Mensual: mismo día del mes; si el mes es más corto, su último día (31 ene → 28 feb → 31 mar) | Confirmada por el responsable el 2026-12-06 (R-03) |
| 2026-12-04 | La tasa se maneja en centésimas de punto (10 % = 1000) y el interés se redondea al peso más cercano | Montos siempre enteros, sin decimales en el cálculo (R-02) |
| 2026-12-04 | Si con el redondeo a la centena la última cuota queda en cero o negativa, el préstamo se rechaza con un mensaje | Solo pasa con montos muy pequeños y muchas cuotas; mejor avisar que inventar una regla (R-02) |
| 2026-12-04 | Simulador de préstamo en `/simulador`, sin base de datos | Aprobado por el responsable para ver el cálculo en local desde T-02 |
| 2026-12-04 | La fecha de hoy del simulador se toma en el navegador (efecto de React), en hora de Colombia | Con `cacheComponents`, Next no deja leer la hora durante el prerender (guía `next-prerender-current-time-client`) |
| 2026-12-06 | Monto máximo $10.000.000 y plazo máximo 12 meses por préstamo | Decisión del responsable: evita errores de digitación y montos fuera de la cartera; deja el cálculo siempre exacto (R-02) |
| 2026-12-06 | La tasa no tiene tope de negocio; solo se rechaza si el cálculo perdería exactitud | Protección técnica; el responsable no fijó una tasa máxima (R-02) |
| 2026-12-06 | El punto en el monto solo se acepta como separador de miles ("1.000.000"); "1000.50" se rechaza | Evita leer centavos como pesos (100 veces más) (R-02) |
| 2026-12-06 | La fecha de hoy en Colombia se arma por partes (`formatToParts`) | No depender del formato regional de cada navegador (R-03) |
