# Contexto: Prestamos

<!-- El corazón del proyecto. Todo requisito, tarea y decisión se tiene que poder explicar desde aquí.
     Si algo nuevo no encaja, primero se discute y se cambia este archivo (con el OK del responsable y una
     línea en el historial de abajo); nunca se deja que el proyecto se desvíe en silencio. -->

## Norte
<!-- Máximo 8 líneas. Claude lo lee al empezar cada sesión: que sea concreto. -->
- **Tipo:** Propio, en construcción
- **Qué es:** Plataforma web instalable para administrar una cartera de préstamos de dinero: clientes, préstamos, cuotas, abonos, renovaciones y consulta del cliente
- **Para quién:** El prestamista dueño de una cartera pequeña de préstamos de dinero en Colombia, sus trabajadores (cobradores con clientes propios) y sus clientes deudores.
- **Problema que resuelve:** Llevar la cartera en cuaderno o Excel produce errores en cuotas, saldos y renovaciones, no deja ver la cartera al día y obliga al cliente a preguntar cuánto debe.
- **Qué NO es:** No es un banco ni una pasarela de pagos: no hace pagos en línea, estudio de crédito, consulta a centrales de riesgo, contabilidad formal (impuestos, libros contables) ni facturación electrónica, y no se publica en tiendas de apps.
- **Sale bien si:** Los cálculos coinciden al 100% con los casos de referencia, toda la cartera vive en la plataforma sin cuaderno paralelo, cada cliente consulta solo su cuenta con cédula y PIN, y un abono se registra desde el celular en menos de 30 s.

## Problema
<!-- Qué pasa hoy, a quién le duele y cuánto. Cómo se resuelve hoy sin este proyecto. -->
La cartera se llevaría en cuaderno o Excel: los cálculos de cuotas, saldos y renovaciones se hacen a mano y con errores, no hay una vista al día de lo prestado, lo cobrado y la mora, y el cliente depende del prestamista para saber cuánto debe.

## Usuarios
<!-- Quién lo usa, quién paga y quién decide (si no son los mismos). -->
Administrador (el dueño de la cartera). Trabajadores del dueño: el dueño les presta a su tasa (10 % por defecto) y ellos les cobran a sus clientes a otra mayor (20 % por defecto); cada trabajador consulta sus préstamos. Clientes deudores, que consultan su cuenta. Paga y decide el dueño de la cartera.

## Propuesta de valor
<!-- Por qué esto y no la alternativa de hoy. -->
Frente al cuaderno o Excel: cálculos siempre correctos, cartera al día en un vistazo, transparencia para el cliente sin llamadas y una base que crece con trabajadores sin cambiar de sistema.

## Alcance
### Entra
- Registro de clientes con cédula única
- Creación de préstamos: monto, plazo en medios meses (1; 1,5; 2 … 12; con cuota mensual, solo meses enteros), frecuencia semanal/quincenal/mensual y tasa mensual (10% por defecto, editable)
- Cálculo automático: interés simple sobre el capital por mes de plazo, proporcional en medio mes (1,5 meses = 1,5 veces el interés de un mes); cuotas = meses × 4 (semanal), × 2 (quincenal) o × 1 (mensual)
- Calendario de cuotas con fechas de vencimiento
- Abonos libres que cubren la cuota más antigua primero, con saldo e historial
- Marcar mora (cuotas vencidas y días de atraso) sin recargo
- Renovación sobre el mismo préstamo: capital nuevo = saldo pendiente + dinero entregado. El dueño elige el plazo, el dinero entregado y la fecha, y puede corregir la última renovación mientras no tenga abonos
- Eliminar un crédito registrado por error: solo el dueño, con motivo; sale de la cartera y de la caja y queda una copia guardada. No es para créditos que el cliente no pagó
- Portal del cliente con cédula + PIN (el PIN son los últimos 4 dígitos de la cédula): una o varias cuentas, saldo, cuotas e historial
- Panel principal como resumen de todo el negocio: cuántas personas deben (clientes con saldo, clientes en mora y préstamos activos), lo próximo a vencer (cuotas por cobrar y préstamos que terminan), cuánto lleva cada trabajador, el efectivo en caja y lo prestado (invertido y con ganancia)
- Metas de capital: el dueño fija una meta (nombre, monto y fecha) y el panel muestra el avance en dos barras, capital reunido (caja + invertido) y capital colocado (invertido en la calle). La primera: empezar 2027 con 10.000.000 listos para prestar y tenerlos todos prestados
- Caja: ingresos y retiros de dinero del prestamista; se ve el efectivo disponible, el capital en la calle (invertido), el total sin y con ganancia y la rentabilidad sobre lo prestado (esperada y ya ganada). Es un control de efectivo de la cartera, no contabilidad formal
- Cierres de caja: el dueño ve el cierre de cualquier semana, quincena o mes (saldo inicial y final, ingresos, retiros, lo prestado, lo cobrado con su capital y su ganancia, lo ganado por cada trabajador y lo que se le pagó), de sus préstamos y de los de cada trabajador, y liquida a cada trabajador cuando quiera (pago registrado que sale de la caja)
- Web instalable en el celular (PWA)
- Trabajadores: el administrador los crea con nombre y teléfono y, al crear un préstamo, elige si es suyo (10 %) o de un trabajador (el cliente paga 20 %; el dueño gana su 10 % y el trabajador el resto). Todo lo que pagan los clientes entra a la caja del dueño; la parte del trabajador queda como deuda con él hasta que el dueño lo liquida. Cada trabajador entra con correo y contraseña, ve solo sus clientes y sus préstamos, simula créditos y le pide al dueño los créditos de sus clientes (también para un cliente nuevo); el dueño los aprueba con la fecha en que transfiere (desde ahí se cuentan las cuotas) o los rechaza con un motivo. Los pagos que registre un trabajador también los aprueba el dueño, para cuadrar el dinero. También le pide al dueño renovar un préstamo, corregir los datos de un cliente o anular un abono, y puede cancelar lo que siga pendiente: nada cambia hasta que el dueño lo aprueba. Sus clientes usan el mismo portal

### No entra
<!-- Lo que alguien podría esperar y no se va a hacer. Es la defensa contra el desvío. -->
- Rutas de cobro y que un trabajador cree clientes o préstamos sin aprobación del dueño (un cliente nuevo de un trabajador solo existe cuando el dueño aprueba su solicitud)
- Recargos o intereses de mora
- Pagos en línea (PSE, tarjetas)
- Estudio de crédito o consulta a centrales de riesgo
- Contabilidad formal (impuestos, libros contables) y facturación electrónica
- Gastos del negocio en la caja (gasolina, papelería…)
- Envío de SMS o WhatsApp
- Apps publicadas en Play Store o App Store

## Restricciones
<!-- Presupuesto, plazos, tecnología obligada, normas, hardware disponible, equipo. -->
- Opera en Colombia, en pesos colombianos (COP) sin decimales
- Alojamiento con costo $0/mes (planes gratuitos)
- Núcleo para operar listo en una semana; el resto de la v1 después
- Datos personales de clientes sujetos a la Ley 1581 de 2012 (protección de datos)
- Riesgo legal: una tasa del 10% mensual supera la tasa de usura certificada por la Superintendencia Financiera (art. 305 Código Penal); el responsable lo consultará con un abogado. La tasa es editable. Los préstamos de trabajadores al 20 % mensual la superan aún más
- Stack elegida por el responsable: base de datos en Supabase y despliegue en Vercel, ambos en plan gratis (la decisión y sus riesgos —pausa por inactividad, respaldos— se registran en la primera tarea)

## Criterios de éxito
| ID | Criterio | Cómo se mide | Meta |
|---|---|---|---|
| E-01 | Cálculos exactos | Pruebas automáticas contra una tabla de casos de referencia (100.000 a 1 mes → 110.000; 1.000.000 a 3 meses → 1.300.000; renovación 300.000 con saldo 170.000 + 130.000 entregados → 330.000) | 100% de casos correctos |
| E-02 | Adiós cuaderno/Excel | Clientes activos registrados en la plataforma y semanas sin registro paralelo | 100% de clientes activos y 4 semanas seguidas sin registro paralelo |
| E-03 | Cliente consulta solo | Prueba cronometrada en celular de un cliente entrando con cédula + PIN; pruebas automáticas de acceso cruzado | Menos de 1 minuto; 0 accesos sin la cédula y el PIN correctos, y ninguna sesión de cliente ve datos de otro cliente |
| E-04 | Abono rápido | Medición cronometrada en celular, 5 intentos, desde abrir la app hasta abono guardado | Menos de 30 s en cada intento |

## Principios no negociables
<!-- Lo que no se cambia aunque cueste: seguridad, privacidad, calidad, estilo del producto. -->
- El dinero se calcula con enteros y cada regla de cálculo tiene prueba automática
- Un cliente nunca ve datos de otro **desde su propia sesión**. Excepción aceptada por el responsable: como el PIN son los últimos 4 dígitos de la cédula, quien conozca la cédula de otra persona puede entrar a su cuenta
- Primero lo que permite operar; lo demás después


## Historial del contexto
| Fecha | Cambio | Motivo |
|---|---|---|
| 2026-12-04 | Contexto inicial | Arranque con /arnes:iniciar |
| 2026-12-06 | El PIN del cliente son los últimos 4 dígitos de su cédula; se ajustan Alcance, E-03, R-08 y el principio de privacidad, con el riesgo explícito | Decisión del responsable (OK explícito el 2026-12-06), informado de que el PIN deja de proteger frente a quien conozca la cédula |
| 2026-12-07 | Entra la caja (R-14): ingresos y retiros, efectivo disponible, capital en la calle y total con ganancias | Decisión del responsable (OK explícito el 2026-12-07, T-12) |
| 2026-12-07 | La caja muestra también el total sin ganancia y la rentabilidad (esperada y ya ganada) | Decisión del responsable al aprobar el plan de T-12 (2026-12-07) |
| 2026-12-07 | Entran los trabajadores (R-15, antes "cobradores, fase siguiente"): préstamos asignados a un trabajador con dos tasas (cliente 20 %, dueño 10 %, editables), reparto de la ganancia y módulo de consulta del trabajador; las rutas siguen fuera. Ajustados Para quién, Usuarios, Alcance y No entra | Decisión del responsable (OK explícito el 2026-12-07, T-13), con la opción A: el trabajador se queda con su parte y a la caja del dueño entra solo la suya. Riesgo legal: al 20 % mensual la tasa supera aún más la de usura (ver Restricciones) |
| 2026-12-09 | El panel pasa a ser el resumen de todo el negocio (deudores, próximos a vencer, trabajadores, caja y lo prestado invertido y con ganancia) y entran las metas de capital (R-17), con la primera: 10.000.000 al 1 de enero de 2027 | Pedido del responsable (2026-12-09), que lo fija como rumbo del proyecto; respondió cómo medir la meta (dos barras), que sea editable, qué es "próximo a vencer" y qué cifras de deudores ver |
| 2026-12-10 | El trabajador pide créditos (también para clientes nuevos) y el dueño los aprueba con la fecha de la transferencia o los rechaza; los pagos que registre el trabajador también los aprueba el dueño. La quincenal vence cada 15 días | Pedido del responsable (2026-12-10, T-14a/T-14b); OK explícito al plan ("si dale con lo que recomiendas, quincenal cada 15 días") |
| 2026-12-09 | Se quitan "Roles preparados para agregar cobradores después" del alcance y "cobradores y rutas" de la propuesta de valor: los trabajadores ya entraron (T-13) y las rutas siguen fuera | Hallazgo del revisor de T-13; OK del responsable el 2026-12-09 |
| 2026-12-10 | Entran los cierres de caja semanales, quincenales y mensuales y la liquidación de trabajadores (R-18). "No es contabilidad" pasa a "no es contabilidad formal". Cambia la opción A de T-13: todo el abono entra a la caja del dueño y la parte del trabajador queda como deuda hasta que el dueño le paga, cuando quiera. Los gastos del negocio quedan fuera | Decisión del responsable (OK explícito el 2026-12-10, T-17) |
| 2026-12-22 | El plazo del préstamo se elige en medios meses (1; 1,5; 2 … 12) con interés proporcional; con cuota mensual sigue siendo en meses enteros. Ajustado el Alcance (creación de préstamos y cálculo) | Pedido urgente del responsable (2026-12-22, T-29), con OK explícito a las opciones: medios meses, interés proporcional, mensual solo enteros, y a actualizar este contexto |
| 2026-12-28 | El trabajador también pide renovar, corregir datos de un cliente y anular un abono, siempre con aprobación del dueño; el dueño puede renovar con fecha, corregir la última renovación y eliminar del todo un crédito registrado por error. Ajustado el Alcance | Pedido del responsable (2026-12-24, T-31, T-32 y T-33); OK explícito a actualizar este contexto el 2026-12-28 |
