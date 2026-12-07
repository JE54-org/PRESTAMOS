# Contexto: Prestamos

<!-- El corazón del proyecto. Todo requisito, tarea y decisión se tiene que poder explicar desde aquí.
     Si algo nuevo no encaja, primero se discute y se cambia este archivo (con el OK del responsable y una
     línea en el historial de abajo); nunca se deja que el proyecto se desvíe en silencio. -->

## Norte
<!-- Máximo 8 líneas. Claude lo lee al empezar cada sesión: que sea concreto. -->
- **Tipo:** Propio, en construcción
- **Qué es:** Plataforma web instalable para administrar una cartera de préstamos de dinero: clientes, préstamos, cuotas, abonos, renovaciones y consulta del cliente
- **Para quién:** El prestamista dueño de una cartera pequeña de préstamos de dinero en Colombia (hoy un solo administrador, más adelante con cobradores) y sus clientes deudores.
- **Problema que resuelve:** Llevar la cartera en cuaderno o Excel produce errores en cuotas, saldos y renovaciones, no deja ver la cartera al día y obliga al cliente a preguntar cuánto debe.
- **Qué NO es:** No es un banco ni una pasarela de pagos: no hace pagos en línea, estudio de crédito, consulta a centrales de riesgo, contabilidad ni facturación electrónica, y no se publica en tiendas de apps.
- **Sale bien si:** Los cálculos coinciden al 100% con los casos de referencia, toda la cartera vive en la plataforma sin cuaderno paralelo, cada cliente consulta solo su cuenta con cédula y PIN, y un abono se registra desde el celular en menos de 30 s.

## Problema
<!-- Qué pasa hoy, a quién le duele y cuánto. Cómo se resuelve hoy sin este proyecto. -->
La cartera se llevaría en cuaderno o Excel: los cálculos de cuotas, saldos y renovaciones se hacen a mano y con errores, no hay una vista al día de lo prestado, lo cobrado y la mora, y el cliente depende del prestamista para saber cuánto debe.

## Usuarios
<!-- Quién lo usa, quién paga y quién decide (si no son los mismos). -->
Administrador (el dueño de la cartera; hoy único operador). Clientes deudores, que consultan su cuenta. Más adelante, cobradores con rutas asignadas por el administrador. Paga y decide el dueño de la cartera.

## Propuesta de valor
<!-- Por qué esto y no la alternativa de hoy. -->
Frente al cuaderno o Excel: cálculos siempre correctos, cartera al día en un vistazo, transparencia para el cliente sin llamadas y una base que crece con cobradores y rutas sin cambiar de sistema.

## Alcance
### Entra
- Registro de clientes con cédula única
- Creación de préstamos: monto, plazo en meses, frecuencia semanal/quincenal/mensual y tasa mensual (10% por defecto, editable)
- Cálculo automático: interés simple sobre el capital por mes de plazo; cuotas = meses × 4 (semanal), × 2 (quincenal) o × 1 (mensual)
- Calendario de cuotas con fechas de vencimiento
- Abonos libres que cubren la cuota más antigua primero, con saldo e historial
- Marcar mora (cuotas vencidas y días de atraso) sin recargo
- Renovación sobre el mismo préstamo: capital nuevo = saldo pendiente + dinero entregado
- Portal del cliente con cédula + PIN (el PIN son los últimos 4 dígitos de la cédula): una o varias cuentas, saldo, cuotas e historial
- Panel de cartera: prestado, cobrado, por cobrar, cuotas del día y clientes en mora
- Caja: ingresos y retiros de dinero del prestamista; se ve el efectivo disponible, el capital en la calle (invertido), el total sin y con ganancia y la rentabilidad sobre lo prestado (esperada y ya ganada). Es un control de efectivo de la cartera, no contabilidad
- Web instalable en el celular (PWA)
- Roles preparados para agregar cobradores después

### No entra
<!-- Lo que alguien podría esperar y no se va a hacer. Es la defensa contra el desvío. -->
- Cobradores y rutas (fase siguiente, fuera de esta v1)
- Recargos o intereses de mora
- Pagos en línea (PSE, tarjetas)
- Estudio de crédito o consulta a centrales de riesgo
- Contabilidad y facturación electrónica
- Envío de SMS o WhatsApp
- Apps publicadas en Play Store o App Store

## Restricciones
<!-- Presupuesto, plazos, tecnología obligada, normas, hardware disponible, equipo. -->
- Opera en Colombia, en pesos colombianos (COP) sin decimales
- Alojamiento con costo $0/mes (planes gratuitos)
- Núcleo para operar listo en una semana; el resto de la v1 después
- Datos personales de clientes sujetos a la Ley 1581 de 2012 (protección de datos)
- Riesgo legal: una tasa del 10% mensual supera la tasa de usura certificada por la Superintendencia Financiera (art. 305 Código Penal); el responsable lo consultará con un abogado. La tasa es editable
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
