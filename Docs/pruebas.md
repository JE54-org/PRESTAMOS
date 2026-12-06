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
| R-02 | `src/lib/prestamo.test.ts`: "R-02 · E-01: tabla de casos de referencia", "R-02: redondeo de la cuota" (90 combinaciones), "R-02: validación de entradas", "R-02: bordes del cálculo" (redondeo del interés, última cuota en 0 y en 1 peso, NaN/infinito, mínimo), "R-02: topes de monto y plazo", "R-02: el punto del monto solo separa miles", lectura de tasa y monto | Unitarias | Pasa (cálculo); crear y guardar el préstamo pendiente (T-05, T-07) |
| R-03 | `src/lib/prestamo.test.ts`: "R-03: calendario de cuotas", "R-03: bordes del calendario" (mensual con cambio de año y 12 cuotas desde el 31, 29 de febrero, quincenal y semanal con bisiesto, fechas inválidas), "R-03: fecha de hoy en Colombia" | Unitarias | Pasa |
| R-04 | ... | ... | Pendiente |
| R-05 | ... | ... | Pendiente |
| R-06 | ... | ... | Pendiente |
| R-07 | ... | ... | Pendiente |
| R-08 | ... | ... | Pendiente |
| R-09 | ... | ... | Pendiente |
| R-10 | ... | ... | Pendiente |
| R-11 | ... | ... | Pendiente |
| R-12 | ... | ... | Pendiente |
| R-13 | ... | ... | Pendiente |

## No verificable automáticamente
| Requisito | Por qué | Cómo se verifica | Quién |
|---|---|---|---|
| R-02, R-03 | La pantalla `src/app/simulador` no tiene pruebas automáticas: no hay herramienta de pruebas de componentes instalada (agregarla requiere OK del responsable) | A mano con `npm run dev`, en `/simulador`: escribir monto, plazo, frecuencia, tasa y fecha de un caso de la tabla de referencia y comparar total, cuotas y fechas; probar entradas inválidas y ver el mensaje de error | Responsable |
