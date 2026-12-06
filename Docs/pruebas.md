# Pruebas: Prestamos

<!-- La estrategia de pruebas del proyecto. El agente probador la sigue al escribir las pruebas de cada
     tarea, y el verificador corre los comandos de aquí (o los del CLAUDE.md). -->

## Niveles
| Nivel | Qué cubre | Comando | Cuándo se corre |
|---|---|---|---|
| Unitarias | Lógica aislada (motor de cálculo en `src/**/*.test.ts`, Vitest) | `npm test` | En cada cambio |
| Integración | Base de datos, RLS y rutas contra Supabase local en Docker | `...` (se define en T-05) | Antes de cerrar una tarea |
| Sistema | La app completa en local (`npm run build && npm start`) recorriendo el hito de la fase | Manual, guion en el plan | Al cerrar una fase |
| Aceptación | Criterios E-01 a E-04 (tabla de casos, cronometrados en celular) | `npm test` + mediciones manuales | Antes de entregar |

## Convenciones
- Cada prueba nombra el requisito que cubre (por ejemplo, en su nombre o su docstring: `R-01`).
- Deterministas e independientes: sin depender del orden, la hora, la red ni el estado de otra prueba.
- Se prueban los bordes y los errores, no solo el caso feliz.
- Lo que necesita hardware, un servicio externo o una persona se simula si se puede, y se anota abajo como no verificable automáticamente.
- Una prueba nueva tiene que fallar si se quita lo que prueba.

## Requisito → prueba
| Requisito | Prueba(s) | Nivel | Estado |
|---|---|---|---|
| R-01 | ... | ... | Pendiente |
| R-02 | `src/lib/prestamo.test.ts`: "R-02 · E-01: tabla de casos de referencia", "R-02: redondeo de la cuota" (90 combinaciones), "R-02: validación de entradas", "R-02: bordes del cálculo" (redondeo del interés, última cuota en 0 y en 1 peso, NaN/infinito, mínimo), "R-02: topes de monto y plazo", "R-02: el punto del monto solo separa miles", lectura de tasa y monto. `src/lib/resumen.test.ts`: "R-02: resumen para enviar al cliente" (monto, plazo singular y plural, nombre de cada frecuencia, cuota única, última ajustada, fechas) y "textos de apoyo" (tasa con decimales, 0,01 % y 100 %; cuotas por mes) (T-09) | Unitarias | Pasa (cálculo); crear y guardar el préstamo pendiente (T-05, T-07) |
| R-03 | `src/lib/resumen.test.ts`: "R-03: saldo después de cada cuota" (termina en cero, cuota única, primer saldo en cada frecuencia, no modifica la entrada, lista vacía) y fecha larga (zona horaria, 29 de febrero, fin de año) (T-09). `src/lib/prestamo.test.ts`: "R-03: calendario de cuotas", "R-03: bordes del calendario" (mensual con cambio de año y 12 cuotas desde el 31, 29 de febrero, quincenal y semanal con bisiesto, fechas inválidas), "R-03: fecha de hoy en Colombia" | Unitarias | Pasa |
| R-04 | ... | ... | Pendiente |
| R-05 | ... | ... | Pendiente |
| R-06 | ... | ... | Pendiente |
| R-07 | `src/lib/ingreso.test.ts`: "R-07: cédula del cliente" (puntos, espacios y tabulaciones, ceros a la izquierda, vacío, letras, signos, dígitos no ASCII, mensajes) (T-09). Solo la forma de la cédula; el inicio de sesión real y la prueba cronometrada llegan con T-06 | Unitarias | Pasa (forma de la cédula); inicio de sesión pendiente (T-06) |
| R-08 | `src/lib/ingreso.test.ts`: "R-08: PIN de 4 dígitos" (ceros a la izquierda, 3 y 5 dígitos, espacios, salto de línea, signos, dígitos anchos) (T-09). Solo la forma del PIN; hash, acceso cruzado y límite de intentos llegan con T-05 y T-06 | Unitarias | Pasa (forma del PIN); hash, acceso cruzado y bloqueo pendientes (T-05, T-06) |
| R-09 | ... | ... | Pendiente |
| R-10 | ... | ... | Pendiente |
| R-11 | ... | ... | Pendiente |
| R-12 | `src/lib/ingreso.test.ts`: "R-12: ingreso del administrador" (correo normalizado en minúsculas y sin espacios, formas inválidas, contraseña vacía y sin recortar) (T-09). Solo la forma; el rechazo por rol llega con T-05 y T-06 | Unitarias | Pasa (forma del correo y la contraseña); protección por rol pendiente (T-05, T-06) |
| R-13 | ... | ... | Pendiente |

## No verificable automáticamente
| Requisito | Por qué | Cómo se verifica | Quién |
|---|---|---|---|
| R-02, R-03 | La pantalla del simulador (`src/app/admin/simulador`) no tiene pruebas automáticas: no hay herramienta de pruebas de componentes instalada (agregarla requiere OK del responsable) | A mano con `npm run dev`, en `/admin/simulador`: escribir monto, plazo, frecuencia, tasa y fecha de un caso de la tabla de referencia y comparar total, barra capital/interés, cuotas con su saldo y fechas; probar entradas inválidas y ver el mensaje de error; usar "copiar resumen" y pegar el texto | Responsable |
| R-07, R-08, R-12 | La pantalla de ingreso en `/` (`src/app/page.tsx` + `src/app/ingreso.tsx`) no tiene pruebas automáticas (sin herramienta de componentes); además, todavía no entra (T-06) | A mano con `npm run dev`, en `/`: pestaña Cliente con cédula y PIN inválidos (vacío, letras, PIN de 3 o 5 números) y ver el mensaje; pestaña Administrador con correo inválido y contraseña vacía; con datos bien escritos, ver que no entra y lo avisa | Responsable |
| R-10, R-11 | El panel en `/admin` (`src/app/admin/page.tsx`, `src/app/admin/layout.tsx`), la barra de marca y la navegación inferior en celular son visuales; la medición de 30 s del abono y la instalación como PWA necesitan un celular y llegan con sus tareas | A mano con `npm run dev` en el navegador del celular o con la vista de celular: revisar `/admin`, la navegación inferior entre panel y simulador, tema claro y oscuro, tipografía Inter Tight + Inter cargada sin red externa | Responsable |
