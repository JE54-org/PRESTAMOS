# Requisitos: Prestamos

<!-- Cada requisito sale del contexto (criterio E-xx o alcance) o del cliente (aceptación A-xx), y dice
     cómo se verifica. Un requisito sin verificación no está listo. -->

| ID | Requisito | Tipo | Prioridad | Origen | Cómo se verifica | Estado |
|---|---|---|---|---|---|---|
| R-01 | Registrar clientes con datos de identificación y contacto; la cédula es única | Funcional | Debe | alcance | Prueba automática: alta correcta y rechazo de cédula duplicada | Verificado en local (base en T-05, pantalla de alta en T-07a, alta con préstamo en T-07b); no verificado en producción |
| R-02 | Crear préstamo con monto, plazo en meses, frecuencia y tasa mensual (10% por defecto, editable); total = capital × (1 + tasa × meses); número de cuotas = meses × 4/2/1; valor de cuota en pesos enteros | Funcional | Debe | E-01 | Pruebas automáticas con la tabla de casos de referencia | Verificado en local (cálculo en T-02; crear y guardar el préstamo junto con el cliente en T-07b); no verificado en producción |
| R-03 | Generar el calendario de cuotas con fechas de vencimiento según la frecuencia, desde la fecha de desembolso | Funcional | Debe | E-01 | Pruebas automáticas de fechas para cada frecuencia | Verificado (T-02; cuotas guardadas en la base en T-07b) |
| R-04 | Registrar abonos de cualquier valor, aplicados a la cuota más antigua primero, actualizando saldo e historial | Funcional | Debe | E-01 | Pruebas automáticas de abonos parciales, exactos y adelantados | En curso (motor verificado en T-03; falta guardar el abono desde la app, T-07) |
| R-05 | Marcar en mora las cuotas vencidas con sus días de atraso, sin recargo | Funcional | Debe | alcance | Pruebas automáticas con fecha simulada | En curso (motor verificado en T-03; se muestra con T-07 y T-11) |
| R-06 | Renovar un préstamo sobre el mismo préstamo: capital nuevo = saldo pendiente + dinero entregado; se recalculan total y cuotas y el evento queda en el historial | Funcional | Debe | E-01 | Prueba automática del caso 300.000 / 170.000 / 130.000 → 330.000 | Pendiente |
| R-07 | Portal del cliente: entrar con cédula + PIN y ver sus préstamos (uno o varios), saldo, cuotas e historial | Funcional | Debe | E-03 | Prueba cronometrada en celular y prueba automática de inicio de sesión | En curso (ingreso con cédula + PIN y cuenta mínima en T-06; vista completa en T-10) |
| R-08 | Un cliente solo accede a sus propios datos desde su sesión; el PIN son los últimos 4 dígitos de la cédula, se guarda con hash y los intentos fallidos se limitan | No funcional | Debe | E-03 | Pruebas automáticas de acceso cruzado y de bloqueo por intentos | Verificado en local (T-06); no verificado en producción |
| R-09 | Panel de cartera: total prestado, cobrado, por cobrar, cuotas del día y clientes en mora | Funcional | Debe | E-02 | Prueba automática con datos de ejemplo de totales conocidos | En curso (cuotas del día y mora en T-11 con datos de ejemplo; totales y datos reales con T-07) |
| R-10 | Registrar un abono desde el celular en menos de 30 s | No funcional | Debe | E-04 | Medición cronometrada en celular, 5 intentos | Pendiente |
| R-11 | La web se puede instalar en el celular como app (PWA) | Funcional | Debería | alcance | Instalación manual en un Android y apertura sin barra del navegador | Pendiente |
| R-12 | Usuarios con rol (administrador; cobrador reservado para la fase siguiente) y rutas de administración protegidas por rol | Funcional | Debería | alcance | Prueba automática: un usuario sin rol de administrador es rechazado | En curso (rol administrador y rutas protegidas en T-06; el cobrador es de la fase siguiente) |
| R-13 | Costo de alojamiento $0/mes | Restricción | Debe | alcance | Revisión del plan y la facturación del proveedor | Pendiente |
| R-14 | Caja: registrar ingresos y retiros de dinero (monto, fecha, nota) y ver el efectivo disponible (la caja empieza el día del primer ingreso: ingresos − retiros − lo prestado desde ese día + lo abonado desde ese día; lo prestado antes es capital previo ya invertido), el capital en la calle (capital prestado aún no devuelto; cada abono se reparte entre capital e interés en la proporción del préstamo), lo que falta por cobrar, el total sin ganancia (efectivo + capital en la calle), el total con ganancias (efectivo + por cobrar) y la rentabilidad sobre el capital prestado, esperada (interés pactado / capital) y ya ganada (interés cobrado / capital); al prestar más de lo que hay en caja se avisa pero se deja seguir | Funcional | Debe | alcance | Pruebas automáticas con movimientos y abonos de totales conocidos | Verificado en local (T-12); no verificado en producción |

- **Tipo:** Funcional, No funcional (rendimiento, seguridad, consumo…) o Restricción.
- **Prioridad:** Debe (sin esto no sale), Debería, Puede.
- **Estado:** Pendiente, En curso, Verificado (con su prueba en `Docs/pruebas.md`).
