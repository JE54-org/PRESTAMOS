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
| 2026-12-06 | Nombre comercial: **Préstamos JE**; monograma "JE" como logotipo e ícono | Decisión del responsable (T-09) |
| 2026-12-06 | Colores "verde billete": verde #00463C dominante, lima #E6F5C8 / #B9E27A de apoyo, coral #FF6F59 solo para mora y errores; modo claro y oscuro con `light-dark()` | Elección del responsable entre las opciones propuestas (T-09). `light-dark()` exige navegadores de 2024 en adelante (Chrome 123, Safari 17.5, Firefox 120) |
| 2026-12-06 | Tipografía Inter Tight (títulos y cifras) + Inter (texto), servidas desde la app con `@fontsource-variable` (licencia OFL) | Elección del responsable: sin pedidos a Google y compila sin red (T-09) |
| 2026-12-06 | Navegación: barra fija abajo en el celular; en pantalla grande va en la barra de marca | Uso con una mano en el celular (R-10) |
| 2026-12-06 | El simulador muestra el saldo después de cada cuota y permite copiar un resumen en texto; no envía nada por WhatsApp ni SMS | Útil para el cliente sin chocar con "No entra: envío de SMS o WhatsApp" |
| 2026-12-06 | Un solo portal: `/` es el ingreso con dos accesos; el dueño trabaja en `/admin` y el cliente consulta en `/mi-cuenta` (solo lectura) | Pedido del responsable (R-07, R-12) |
| 2026-12-06 | Cliente entra con cédula + PIN de 4 dígitos; administrador con correo + contraseña (Supabase Auth) | Decisión del responsable; el PIN protege los datos personales (R-08, Ley 1581) |
| 2026-12-06 | Nuevo orden: T-09 → T-05 → T-06 → T-07 → T-10; el portal del cliente (R-07, R-08) pasa a la fase 1 | Aprobado por el responsable |
| 2026-12-06 | Mientras no exista T-06, `/admin` se abre sin ingreso solo en local; T-06 lo protege antes de cualquier despliegue | Permite seguir puliendo en local; no se despliega sin T-06 |
| 2026-12-06 | Redirección temporal (307) de `/simulador` a `/admin/simulador` en `next.config.ts` | El responsable tenía abierta la dirección vieja; no se rompe el enlace |
| 2026-12-06 | El PIN del cliente es siempre los últimos 4 dígitos de su cédula | Decisión del responsable, informado del riesgo: quien conozca la cédula de un cliente puede ver su cuenta, así que en la práctica el PIN no protege (afecta R-08 y la protección de datos de la Ley 1581). Se implementa en T-06; la cédula debe tener al menos 4 dígitos |
| 2026-12-06 | Toda pantalla debe verse bien en PC y en celular (desde 360 px; diseño primero para celular); regla en `CLAUDE.md` | Pedido del responsable; aplica también al agente de frontend |
| 2026-12-06 | Se cambia el contexto por la decisión del PIN (Alcance, E-03, R-08 y principio de privacidad) | OK explícito del responsable tras la revisión de T-09; ver historial de `Docs/contexto.md` |
| 2026-12-06 | Supabase local con el CLI `supabase@3.5.0` (dependencia de desarrollo) y Postgres 17 en Docker; sin cuenta en la nube por ahora | Aprobado por el responsable (T-05); costo $0 (R-13) |
| 2026-12-06 | Las reglas del motor se repiten en la base como restricciones (topes, total = capital + interés, cuotas por frecuencia, cuota a la centena, cuotas que suman el total) | La base nunca guarda un préstamo que el motor no podría calcular |
| 2026-12-06 | La renovación abre un **ciclo** nuevo dentro del mismo préstamo; cuotas y abonos llevan su ciclo y los anteriores quedan como historial | Regla del responsable: la renovación se hace sobre el mismo préstamo (R-06) |
| 2026-12-06 | El hash del PIN vive en `credenciales_clientes`, sin acceso por la API (ni el administrador); lo calcula un trigger desde la cédula con bcrypt (pgcrypto) | R-08; una sola fuente para la regla de los últimos 4 dígitos |
| 2026-12-06 | Los clientes no usan la API de Supabase: su consulta pasará por el servidor (T-06, T-10). RLS: sin sesión nada, administrador todo | Menos superficie de ataque (R-08, R-12) |
| 2026-12-06 | Cada migración tiene su vuelta atrás en `supabase/rollback/`, porque el CLI de Supabase no trae migraciones hacia atrás | Regla de la capa software (migraciones con vuelta atrás) |
| 2026-12-06 | Datos de prueba sintéticos en `supabase/seed.sql` (4 clientes inventados, cédulas 1000000001-1000000004) | Regla: nunca datos reales en desarrollo |
| 2026-12-06 | La migración `20261206120000_esquema_inicial` se corrigió en el mismo archivo tras la revisión de T-05 | Solo se había aplicado en la base local de Docker, en ningún entorno compartido; desde el primer commit queda congelada y los cambios van en migraciones nuevas |
| 2026-12-06 | La base exige el interés y la cuota exactos del motor (redondeo al peso y a la centena hacia arriba), no solo que cuadren | Hallazgo del revisor: un préstamo con cifras inventadas pero coherentes entre sí pasaba (R-02) |
| 2026-12-06 | El ciclo de un préstamo nace en 1 y solo avanza de uno en uno (trigger `prestamos_ciclo_avanza`); los eventos tienen `on delete restrict` | El historial de renovaciones no se pierde ni se reescribe (R-06) |
| 2026-12-06 | El PIN y el bloqueo solo se reinician si la cédula cambia de verdad | Guardar el cliente sin cambiar la cédula no debe desbloquear a quien falló el PIN (R-08) |
| 2026-12-06 | Privilegios por defecto cerrados: tablas y secuencias nuevas en `public` sin acceso para `anon`, y funciones nuevas del rol `postgres` sin EXECUTE para nadie salvo que se otorgue | Con `IN SCHEMA` no se puede quitar el EXECUTE que PostgreSQL da a PUBLIC (doc. *ALTER DEFAULT PRIVILEGES*); por eso va global para el rol `postgres`. Cada función nueva que deba usar la API lleva su `grant` explícito. Alcance global: aplica a funciones que `postgres` cree en cualquier esquema (no a extensiones, que crea el superusuario; probado por el revisor). Además, tablas nuevas sin TRUNCATE, TRIGGER ni REFERENCES para `authenticated`, porque TRUNCATE se salta RLS (R-12) |
| 2026-12-06 | Registro abierto desactivado en Supabase Auth (`enable_signup: false`); los administradores se crean por script | Nadie se registra solo en el portal (R-12) |
