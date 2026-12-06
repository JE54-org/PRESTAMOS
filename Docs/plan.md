# Plan: Prestamos

Capas del arnés: software.

<!-- Toda tarea dice a qué requisito sirve. Una idea que no sirve a ninguno va a "Propuestas" y se
     discute contra el Norte de Docs/contexto.md antes de entrar. -->

## Fases
| Fase | Objetivo | Hito (cómo se sabe que terminó) | Requisitos |
|---|---|---|---|
| F-1 | Núcleo para operar (semana 1) | El administrador crea un cliente y un préstamo, registra abonos y una renovación desde el celular, y las pruebas de cálculo pasan al 100% | R-01, R-02, R-03, R-04, R-05, R-06, R-10, R-12, R-13 |
| F-2 | Portal del cliente, panel e instalable | Un cliente entra con cédula + PIN desde su celular y ve solo sus cuentas; el panel muestra la cartera al día; la app se instala en Android | R-07, R-08, R-09, R-11 |

## Tareas
| ID | Tarea | Fase | Requisito | Estado | Verificación |
|---|---|---|---|---|---|
| T-01 | Base del proyecto: Next.js + TypeScript, Vitest, ESLint, Prettier; decisión de stack; `.env.example`; comandos en `CLAUDE.md` y niveles en `Docs/pruebas.md` | F-1 | R-13 | Hecha | `format:check`, `lint`, `typecheck`, `test` y `build` en verde; `next start` local sirve `/` en `es-CO`. R-13 no se verifica aquí (sin cuentas creadas todavía) |
| T-02 | Motor de cálculo: total, número y valor de cuotas (redondeo a la centena, la última ajusta) y calendario; **simulador de préstamo** en `/simulador` para verlo en local | F-1 | R-02, R-03 | Hecha | 184 pruebas unitarias en verde (con mutaciones del probador) (`src/lib/prestamo.test.ts`), con la tabla de casos de referencia de E-01; lint, formato, tipos y build en verde; `next start` sirve `/simulador` con el caso 1.000.000 a 3 meses semanal → 1.300.000 en 12 cuotas de 108.400 (última 107.600). El calendario en el navegador no se verificó en un navegador real |
| T-03 | Abonos (a la cuota más vieja), saldo y mora con días de atraso | F-1 | R-04, R-05 | Pendiente | — |
| T-04 | Renovación en el motor (capital nuevo = saldo + entregado; plazo y frecuencia se eligen de nuevo) | F-1 | R-06 | Pendiente | — |
| T-05 | Base de datos: migraciones de Supabase, RLS y pruebas contra Supabase local | F-1 | R-01, R-12 | Pendiente | — |
| T-06 | Ingreso del administrador y rutas protegidas por rol | F-1 | R-12 | Pendiente | — |
| T-07 | Pantallas para el celular: clientes, préstamos, abono rápido y renovación | F-1 | R-01, R-04, R-06, R-10 | Pendiente | — |
| T-08 | Despliegue en Vercel y medición del abono < 30 s (**solo cuando el responsable lo diga**) | F-1 | R-10, R-13 | En espera | — |

## Propuestas (sin aprobar)
- ...
