# Pruebas: Prestamos

<!-- La estrategia de pruebas del proyecto. El agente probador la sigue al escribir las pruebas de cada
     tarea, y el verificador corre los comandos de aquí (o los del CLAUDE.md). -->

## Niveles
| Nivel | Qué cubre | Comando | Cuándo se corre |
|---|---|---|---|
| Unitarias | Lógica aislada | `...` | En cada cambio |
| Integración | Módulos juntos, archivos, servicios | `...` | Antes de cerrar una tarea |
| Sistema o banco | El producto completo, o la placa en banco | `...` | Al cerrar una fase |
| Aceptación | Los criterios de éxito o del cliente | `...` | Antes de entregar |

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
| R-02 | ... | ... | Pendiente |
| R-03 | ... | ... | Pendiente |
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
