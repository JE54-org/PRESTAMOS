# Plan: Prestamos

Capas del arnés: software.

<!-- Toda tarea dice a qué requisito sirve. Una idea que no sirve a ninguno va a "Propuestas" y se
     discute contra el Norte de Docs/contexto.md antes de entrar. -->

## Fases
| Fase | Objetivo | Hito (cómo se sabe que terminó) | Requisitos |
|---|---|---|---|
| F-1 | Núcleo para operar en un solo portal | El administrador entra con correo y contraseña, crea un cliente y un préstamo, registra abonos y una renovación desde el celular; el cliente entra con cédula + PIN y ve solo su cuenta; las pruebas de cálculo pasan al 100% | R-01, R-02, R-03, R-04, R-05, R-06, R-07, R-08, R-10, R-12, R-13 |
| F-2 | Panel de cartera e instalable | El panel muestra la cartera al día; la app se instala en Android | R-09, R-11 |

## Tareas
| ID | Tarea | Fase | Requisito | Estado | Verificación |
|---|---|---|---|---|---|
| T-01 | Base del proyecto: Next.js + TypeScript, Vitest, ESLint, Prettier; decisión de stack; `.env.example`; comandos en `CLAUDE.md` y niveles en `Docs/pruebas.md` | F-1 | R-13 | Hecha | `format:check`, `lint`, `typecheck`, `test` y `build` en verde; `next start` local sirve `/` en `es-CO`. R-13 no se verifica aquí (sin cuentas creadas todavía) |
| T-02 | Motor de cálculo: total, número y valor de cuotas (redondeo a la centena, la última ajusta) y calendario; **simulador de préstamo** en `/simulador` para verlo en local | F-1 | R-02, R-03 | Hecha | 184 pruebas unitarias en verde (con mutaciones del probador) (`src/lib/prestamo.test.ts`), con la tabla de casos de referencia de E-01; lint, formato, tipos y build en verde; `next start` sirve `/simulador` con el caso 1.000.000 a 3 meses semanal → 1.300.000 en 12 cuotas de 108.400 (última 107.600). El calendario en el navegador no se verificó en un navegador real |
| T-03 | Abonos (a la cuota más vieja), saldo y mora con días de atraso | F-1 | R-04, R-05 | Pendiente | — |
| T-04 | Renovación en el motor (capital nuevo = saldo + entregado; plazo y frecuencia se eligen de nuevo) | F-1 | R-06 | Pendiente | — |
| T-05 | Base de datos: migraciones de Supabase (local con Docker), RLS y pruebas contra Supabase local | F-1 | R-01, R-12 | Hecha | Migración `20261206120000_esquema_inicial` aplicada en local; subir → bajar (`supabase/rollback/`) → subir probado; 92 pruebas pgTAP en 3 archivos, en verde (`npm run db:probar`), con 21 mutaciones del probador; tras la revisión se corrigieron y probaron: interés y cuota iguales a los del motor, ciclo que nace en 1 y solo avanza de uno en uno, reenviar la misma cédula no borra el bloqueo, historial que impide borrar el préstamo y privilegios por defecto cerrados para lo que se cree después. También: cédula única y de dígitos, topes de monto y plazo, coherencia de cuotas, PIN con hash = últimos 4 dígitos, RLS (sin sesión no lee, sin rol no ve, administrador ve todo menos los hash). Datos sintéticos de 4 clientes cargados y revisados con SQL. **No verificado:** Supabase en la nube (no existe todavía) |
| T-06 | Ingreso real: administrador con correo + contraseña (Supabase Auth) y cliente con cédula + PIN (hash, intentos limitados); `/admin` protegido por rol | F-1 | R-07, R-08, R-12 | Pendiente | — |
| T-07 | Pantallas del dueño en `/admin`: clientes, créditos, abono rápido y renovación | F-1 | R-01, R-04, R-06, R-10 | Pendiente | — |
| T-10 | Portal del cliente en `/mi-cuenta`: uno o varios créditos, saldo, cuotas e historial, solo consulta | F-1 | R-07, R-08 | Pendiente | — |
| T-08 | Despliegue en Vercel y medición del abono < 30 s (**solo cuando el responsable lo diga, y después de T-06**: hasta entonces `/admin` no tiene ingreso) | F-1 | R-10, R-13 | En espera | — |
| T-09 | Identidad visual "Préstamos JE" y sistema de diseño: marca y monograma, colores verde billete (claro y oscuro), tipografía Inter Tight + Inter incluida en la app, estructura de app (barra de marca, navegación inferior en celular), componentes base; **un solo portal**: ingreso en `/` con pestañas Cliente (cédula + PIN) y Administrador (correo + contraseña), área del dueño en `/admin` (panel y simulador rediseñados: barra capital/interés, saldo por cuota, copiar resumen). El ingreso valida la forma de los datos pero no entra todavía (T-06) | F-1 | R-07, R-10 (prepara R-11: ícono y color de la app; el manifiesto PWA va aparte) | Hecha | 247 pruebas (resumen e ingreso con mutaciones del probador), lint, formato, tipos y build en verde; `/`, `/admin` y `/admin/simulador` responden 200 en local y `/simulador` redirige (307). Cierre con probador, verificador, simplificador y revisor; contexto ajustado por la decisión del PIN con OK del responsable. **No verificado:** la apariencia en un navegador real (PC y celular) ni el modo oscuro; lo revisa el responsable |

## Propuestas (sin aprobar)
- Frontend (para el agente de diseño): pestañas de ingreso con flechas del teclado y `aria-invalid`/`aria-describedby` en campos con error; quitar los `!important` de los campos con prefijo y sufijo usando variables de relleno.
- T-07: si se agregan rutas dinámicas bajo `/admin` (p. ej. `/admin/clientes/[id]`), envolver `<Navegacion />` en `<Suspense>`: con Cache Components la compilación falla si no (`node_modules/next/dist/docs/app/api-reference/functions/use-pathname.md`).
- Antes de T-07: los datos de cada ciclo anterior (capital, plazo, cuota) solo quedan en `eventos.datos` y en sus cuotas; decidir si hace falta una tabla de ciclos para mostrar el historial completo de una renovación.
- T-08 (respaldo): restaurar préstamos renovados choca con la regla "el ciclo nace en 1"; la restauración debe correr con `session_replication_role = replica` o cargar ciclo 1 y avanzar. Probarlo al definir el respaldo.
- Confirmar si el repo de GitHub está conectado a Vercel: un push crearía un despliegue de vista previa con `/admin` abierto hasta T-06.
