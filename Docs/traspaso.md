# Traspaso: estado del proyecto y cómo seguir

Última actualización: 2026-12-21 (T-28, mensaje de cómo entrar para el cliente: rama `T-28/mensaje-ingreso` desde `main` = `396f44a`, con PR para que el responsable lo fusione; T-27 sigue en construcción en la rama `T-27/cargar-cuaderno`). Antes: 2026-12-18 (T-26, app instalable: hecha en local en la rama `T-26/instalable`, que sale de `main` = `78bcc10`; cerrada con los 4 agentes; sin commit, falta la revisión del responsable en local y su OK para el commit; ese mismo día `main` de `origin` = `JE54-org/PRESTAMOS` quedó en `78bcc10` con todo hasta T-08a). Antes: 2026-12-16 (T-08a, preparar el despliegue, cerrada con los 4 agentes; antes, T-07d y T-25 cerradas con commit y push al repo anterior). Este documento es para que otro agente (o persona) retome el trabajo sin depender de la conversación. **Se actualiza al cerrar cada tarea.**

La fuente de verdad sigue siendo: `Docs/contexto.md` (Norte y alcance), `Docs/requisitos.md`, `Docs/plan.md` (tareas, verificación y propuestas), `Docs/pruebas.md` (requisito → prueba) y `Docs/decisiones.md`. Aquí solo va el resumen y lo que no está escrito en otro lado.

## 1. Dónde está el código (ramas)

Las ramas hasta T-08a están **apiladas** en una sola cadena: cada una sale de la anterior. **`main` de `origin` (`JE54-org/PRESTAMOS`) está en `78bcc10` y ya tiene todo hasta T-08a**: el 2026-12-18 el responsable autorizó subir `T-08a/preparar-despliegue` directo a `main` por avance rápido (*fast-forward*, sin PR; `main` solo tenía el esqueleto, así que quedó igual a esa rama). Las tareas nuevas salen de `main` y el responsable hace los merges en GitHub.

**Remotos (desde 2026-12-16):** el repo de trabajo es `git@github.com:JE54-org/PRESTAMOS.git` (remoto `origin`); el anterior, `jhogarciacu/PRESTAMOS`, quedó como remoto `personal`. **En la columna "¿En GitHub?" de abajo, "Sí" se refiere al repo anterior (`personal`), salvo que diga `origin`.** En `origin` están `main` (`78bcc10`) y `T-08a/preparar-despliegue` (mismo commit). **El `main` local está atrasado** (en `75ffee9`, el esqueleto): antes de usarlo, `git switch main && git merge --ff-only origin/main` (o `git pull`).

| Rama | Contenido | ¿En GitHub? (repo anterior, `personal`) |
|---|---|---|
| `T-01/base-proyecto` → `T-02/motor-calculo` → `T-09/diseno-marca` → `T-05/base-datos` → `T-06/ingreso` | Base, motor de cálculo, identidad visual, base de datos, ingreso | Sí (`personal`) |
| `T-07a/clientes` | Sobre T-06: commits T-03 (abonos y mora en el motor), T-09 (mejora visual), T-11 (alertas de cobro con datos de ejemplo) y T-07a (alta y lista de clientes) | Sí (desde 2026-12-07) |
| `T-07b/cliente-con-prestamo` | Sobre T-07a: alta de cliente con su préstamo | Sí (desde 2026-12-07) |
| `T-12/caja` | Sobre T-07b: caja y resumen financiero (commit "T-12: caja y resumen financiero") y este traspaso | Sí (desde 2026-12-07) |
| `T-13/trabajadores` | Sobre T-12 (rebasada sobre `T-12/caja`): trabajadores y reparto de la ganancia | Sí |
| `T-15/panel-principal` | Sobre T-13: panel principal con datos reales (cierra T-11) | Sí (desde 2026-12-15) |
| `T-16/metas` | Sobre T-15: metas de capital (commit "T-16: metas de capital") | Sí (desde 2026-12-15) |
| `revision/todo` | Sobre T-16: commits "T-17: cierres de caja…", "T-18: clientes por dueño" y "T-14a: módulo del trabajador…" (unión de las 3 sesiones paralelas, revisión conjunta) | Sí (desde 2026-12-15) |
| `T-17/cierres-caja`, `T-18/clientes-por-dueno`, `T-14/modulo-trabajador` | **Todavía en `fb90a5f` y abiertas en `../Prestamos-T17`, `-T18`, `-T14`** (carpetas de las sesiones paralelas, con sus cambios sin commit, ya incluidos en los commits de `revision/todo`). Falta, con OK del responsable: `git worktree remove --force` de las tres y mover cada rama a su commit | No (las carpetas ya no existen; falta borrar o mover estas 3 ramas, con OK) |
| `T-07c/abonos` | Sobre `revision/todo`: registrar y anular abonos | Sí (desde 2026-12-15) |
| `T-19/caja-ordenada` | Sobre T-07c: caja más clara | Sí (desde 2026-12-15) |
| `T-20/panel-filtros` | Sobre T-19: cifras del panel que llevan a la lista de clientes filtrada | Sí (desde 2026-12-15) |
| `T-21/ganancia-trabajadores` | Sobre T-20: ganancia de cada trabajador y pago solo de préstamos cerrados | Sí (desde 2026-12-15) |
| `T-22/ganancia-del-trabajador` | Sobre T-21: "Mi ganancia" y cierres en el área del trabajador | Sí (desde 2026-12-15) |
| `T-04/renovacion` | Sobre T-22: renovar y deshacer una renovación | Sí (desde 2026-12-16) |
| `T-23/pago-lo-cobrado` | Sobre T-04: al trabajador se le paga su parte de lo cobrado hasta la fecha (cambia T-21) | Sí (desde 2026-12-16) |
| `T-24/interes-trabajador-al-renovar` | Sobre T-23: al renovar, el interés del trabajador que el cliente no había pagado sigue siendo suyo en el ciclo nuevo | Sí (desde 2026-12-16) |
| `T-07d/ficha-cliente` | Sobre T-24: ficha del cliente y préstamo nuevo para un cliente que ya existe (T-07d) y, encima, cambiar el dueño de un cliente (T-25). Van en **commits separados** (`T-07d: …` y luego `T-25: …`) | Sí (desde 2026-12-16) |
| `T-08a/preparar-despliegue` | Sobre T-07d: preparar el despliegue (script del administrador para producción, `/api/salud`, encabezados de seguridad, respaldo, prueba de registro abierto y `Docs/despliegue.md`) | Sí, en `origin` (commits `6c90a79` y `78bcc10`); es lo que hoy tiene `main` de `origin` |
| `T-26/instalable` | Sale de `main` (`78bcc10`, ya con todo hasta T-08a): app instalable (manifiesto, íconos, botón "Instalar app"). Cierre con los 4 agentes hecho | No (sin commit): falta la revisión del responsable en local y su OK para el commit |

Próximo PR: `T-26/instalable` → `main` en `origin`, cuando el responsable dé el OK para el commit y el push. Push y PR solo cuando el responsable lo pida (sin PR abiertos todavía; T-15 a T-22 se subieron a `personal` el 2026-12-15, T-04, T-23, T-24 y T-07d el 2026-12-16, y T-08a a `origin` y a su `main` el 2026-12-18).

**Trabajo en paralelo (2026-12-10, terminado el 2026-12-11):** varias sesiones, una por tarea, cada una en su worktree (`../Prestamos-T14`, `../Prestamos-T17`, `../Prestamos-T18`) y rama desde `fb90a5f`. La sesión de la carpeta principal coordina y hace todos los commits; las demás no hacen commit ni push. Base local compartida: nadie la reinicia; cada migración se aplica con psql en una transacción y su fila en `supabase_migrations.schema_migrations` (la CLI no sirve porque cada carpeta tiene solo sus migraciones). Fechas: T-16 120000, T-17 160000, T-14 180000 (quincenal 15 días: NO se deja aplicada hasta unir T-14) y 220000, T-18 200000. Orden de unión: T-16 → T-17 → T-18 → T-14. Procesos pesados y datos manuales dentro de `flock /tmp/prestamos-pesado.lock`. Puertos: 3000 del responsable, 3100 (T-16), 3114, 3117, 3120. Ya no hay sesiones paralelas: el código de las tres está en `revision/todo`.

**Varios agentes en la misma carpeta:** si otro agente tiene cambios sin commit en la carpeta del proyecto, no se cambia de rama ahí. Para tocar otra rama se usa una copia aparte (`git worktree add <carpeta> <rama>`), se hace el commit allí y se borra la copia con `git worktree remove <carpeta>`.

## 2. Qué se hizo

### T-28 · Mensaje de cómo entrar para el cliente (R-07) — Hecha (2026-12-21), cierre corto

- En la pestaña "Soy cliente" del ingreso (`src/app/ingreso.tsx`), recuadro destacado: usuario = cédula, clave (PIN) = últimos 4 números de la cédula. Estilo `.comoEntrar` en `src/app/ingreso.module.css` (antes `.pendiente`, sin uso).
- Cierre corto (solo texto y estilo): lint y formato en verde; revisado en local por el responsable. Falta verlo en producción y en un celular real.

### T-26 · App instalable (R-11) — Hecha en local (2026-12-18); cerrada con los 4 agentes; sin commit (falta la revisión del responsable y su OK)
- Rama `T-26/instalable` (sale de `main` = `78bcc10`). Sigue siendo web; además se instala en Android, iPhone/iPad y PC (Chrome/Edge) y abre sin barra del navegador, con nombre "Préstamos JE" y el ícono del monograma.
- `src/app/manifest.ts` (`/manifest.webmanifest`), íconos con `next/og` en `src/app/iconos/` (192, 512 y maskable 512; dibujo en `dibujo.tsx`) y `src/app/apple-icon.tsx` (180 px); `appleWebApp` en `src/app/layout.tsx`.
- Botón "Instalar app" debajo del formulario de ingreso (`src/app/instalar-app.tsx`; lógica en `src/lib/instalable.ts`). Sin service worker ni modo sin conexión.
- **Cómo probar en local:** `npm run build` y `npx next start -p 3026`; `curl -s localhost:3026/manifest.webmanifest` y los íconos (`/iconos/192.png`, `/iconos/512.png`, `/iconos/maskable-512.png`, `/apple-icon`). En Chrome de PC, `localhost` cuenta como seguro: DevTools → Application → Manifest muestra el manifiesto y el botón aparece si Chrome ofrece instalar. Para ver el botón de iPhone sin un iPhone: DevTools → modo dispositivo con un iPhone. **En el celular solo se puede instalar tras el despliegue (HTTPS)**: pasos en la fila R-11 de `Docs/pruebas.md`.
- Verificado y no verificado: ver la fila T-26 de `Docs/plan.md`.

### T-08a · Preparar el despliegue (R-13, R-12, R-10) — Hecha en local (2026-12-16), cerrada con los 4 agentes; sin commit
- Pedido del responsable: "haz los cambios necesarios para el despliegue". No se creó ninguna cuenta ni se desplegó; todo se probó contra la base local.
- **Guía para el responsable: `Docs/despliegue.md`** (Supabase en `us-east-1`, cerrar el registro público, `db push --remote` con `--dry-run` primero, administrador, Vercel con variables solo en Production y `SESION_SECRETO` nuevo, salud, celular y R-10, respaldo, restaurar y volver atrás, con fuentes). `CLAUDE.md` ya tiene los comandos de desplegar, vuelta atrás, salud y entornos.
- `scripts/crear-admin.mjs`: local (`npm run db:admin`) y producción (`npm run db:admin:produccion`, lee `.env.produccion`). Si ya es administrador no hace nada; la contraseña solo cambia con `-- --cambiar-contrasena`; un usuario de Auth sin perfil se rechaza salvo con esa opción (entonces cambia la contraseña y crea el perfil); rechaza cobradores y URLs no locales sin `--produccion`; registro en `.registros/crear-admin.log`.
- `scripts/respaldo.mjs`: `npm run db:respaldo` (local) y `npm run db:respaldo:produccion` (`RESPALDO_DB_URL` de `.env.produccion`); deja `roles.sql`, `schema.sql`, `data.sql` y `LEEME.txt` en `respaldos/<origen>-<fecha>/`. `.registros/` y `respaldos/` están en `.gitignore`.
- `GET /api/salud` (`src/app/api/salud/route.ts`, lógica en `src/lib/servidor/salud.ts`): 200 `ok` / 503 `sin-base`, sin sesión ni datos.
- `next.config.ts`: encabezados de seguridad para todas las rutas (sin CSP: propuesta).
- pgTAP `supabase/tests/database/registro_abierto.test.sql` (12): un usuario registrado sin perfil no ve ni cambia nada.
- Verificado y no verificado: ver la fila T-08a de `Docs/plan.md`. **Lo que falta lo hace el responsable con sus cuentas** (pasos de `Docs/despliegue.md`).

### T-25 · Cambiar el dueño de un cliente (R-15, R-01, R-16, R-02) — Hecha en local (2026-12-16), cerrada con los 4 agentes y con commit
- Decisión del responsable (2026-12-16): desde la ficha, el administrador pasa el cliente a sí mismo o a otro trabajador activo. Los préstamos viejos siguen siendo del trabajador anterior; los nuevos, del dueño nuevo. Así un cliente de un trabajador inactivo vuelve a recibir préstamos.
- Migración `supabase/migrations/20261216120000_cambiar_dueno_cliente.sql` (vuelta atrás con el mismo nombre en `supabase/rollback/`; aplicada en la base local): `cambiar_dueno_cliente(cliente, trabajador o null, dueño visto)`; registro `cambios_dueno_cliente` (trigger de `clientes`); `crear_prestamo_de_cliente` (préstamo nuevo con el dueño visto); triggers de `solicitudes_credito` que revisan el dueño al guardar y al aprobar; política "trabajador ve los clientes de sus préstamos".
- Reglas del agente: no se cambia el dueño con una solicitud pendiente; el trabajador anterior sigue viendo el cliente de sus préstamos viejos (solo lectura) pero no le pide créditos.
- App: sección "Cambiar dueño" en `src/app/admin/clientes/[id]/` (`cambiar-dueno.tsx`, `acciones.ts`); `cambiarDuenoCliente` y `crearPrestamoDeCliente` (ahora con el dueño visto) en `src/lib/servidor/clientes.ts`; `leerDueno` y `textoConfirmarCambioDueno` en `src/lib/ficha-cliente.ts`; `listarMisClientes` filtra por `trabajador_id`; aprobar una solicitud con el cliente de otro da el motivo `cliente-de-otro`.
- Verificado: `npm test` 1152, lint, formato, tipos y build en verde; pgTAP `cambiar_dueno_cliente.test.sql` 45/45 y la batería completa solo con las 5 fallas conocidas; subir → bajar → subir la migración; Chromium a 360 y 1366 px (puerto 3126) de la ficha y el paso de confirmar, sin guardar. **No verificado:** confirmar el cambio en pantalla, el aviso del trabajador inactivo en pantalla, el área del trabajador tras un cambio, la carrera real con dos sesiones, celular y producción.

### T-07d · Ficha del cliente y préstamo nuevo para un cliente (R-01, R-02, R-03, R-04, R-05, R-15) — Hecha en local (2026-12-16), cerrada con los 4 agentes y con commit
- `/admin/clientes/[id]` (`src/app/admin/clientes/[id]/page.tsx`): datos, de quién es, "Debe en total", Llamar, "Nuevo préstamo" y la lista de sus préstamos (activos primero) con estado, saldo del ciclo vigente, próxima cuota y atajos Abonar / Renovar. Id inválido o inexistente: "Cliente no encontrado" (el inválido sin consultar la base). La lista de clientes enlaza cada cliente a su ficha.
- `/admin/clientes/[id]/nuevo-prestamo`: mismos campos y resumen del alta (componente `src/app/admin/clientes/campos-prestamo.tsx`, que ahora usa también el alta), paso de revisar y confirmar, acción `crearPrestamoAccion` que lee el cliente de la base y guarda con `crearPrestamoDeCliente` → `crear_prestamo`. **El préstamo es del dueño del cliente** (si es de un trabajador, 20 % / 10 % por defecto). Cliente de un trabajador inactivo: bloqueado con aviso (decisión pendiente del responsable, en Propuestas).
- Lógica pura en `src/lib/ficha-cliente.ts`; lecturas en `src/lib/servidor/clientes.ts` (`leerFichaCliente`, `leerClienteParaPrestamo`); `resumenDelPrestamo` en `src/lib/nuevo-prestamo.ts`. Sin migraciones; pgTAP nueva `supabase/tests/database/ficha_cliente.test.sql` (9).
- `<Navegacion />` ahora va en `<Suspense>` en el layout de `/admin` (respaldo `EnlacesNavegacion` sin sección activa): sin eso, la ruta dinámica rompe la compilación.
- **Cargar el cuaderno:** un cliente con varios préstamos se carga con el alta (primer préstamo) y luego "Nuevo préstamo" en su ficha con la fecha real de cada desembolso; lo ya pagado, con abonos de fecha pasada.
- Verificado: `npm test` (1083), lint, formato, tipos y build en verde; pgTAP solo con las 5 fallas de conteo conocidas; Chromium a 360 y 1366 px (puerto 3125) de la lista, la ficha (cliente del dueño y de trabajador), "no encontrado" y el préstamo nuevo hasta el paso de revisar, sin guardar. **No verificado:** guardar desde la pantalla, la ficha con préstamos pagados, anulados o en mora en pantalla, celular real y producción.
- Cierre con los 4 agentes (2026-12-16): probador (+30 pruebas, páginas renderizadas en el servidor con `react-dom/static`, 20 mutaciones detectadas), verificador (todo en verde; pgTAP solo con las 5 fallas conocidas), simplificador (`ResumenPrestamo` compartido, `enfocarPrimero`, sin el mapa `TONO`) y revisor (sin importantes). Correcciones del revisor: formatear el monto al salir del campo va por `alFormatear` (`montoAlSalir` en `src/lib/nuevo-prestamo.ts`) y no borra el error del monto en el alta ni en el préstamo nuevo; `esUuid` único en `src/lib/uuid.ts` (ficha, abono, renovación, sesión del cliente; solo minúsculas, como antes); el cliente del préstamo nuevo va atado a la acción con `crearPrestamoAccion.bind(null, cliente.id)` y la acción lo valida con `esUuid` (ya no hay campo oculto `cliente`). Al final: `npm test` 1120 en verde, lint, formato, tipos y `npm run build` en verde.

### T-24 · Interés del trabajador al renovar (R-06, R-15) — Hecha en local (2026-12-15), cerrada con los 4 agentes y con commit
- Decisión del responsable del 2026-12-15: al renovar el préstamo de un trabajador, su interés que el cliente no había pagado pasa al ciclo nuevo como suyo y se le paga a medida que el cliente pague. Ejemplo: 300.000 al 20 %/10 %, pagó 180.000 (15.000 del trabajador), renueva con 120.000 → ciclo nuevo con 30.000 del dueño y 30.000 + 15.000 = 45.000 del trabajador.
- Base: migración `20261215140000_interes_trabajador_arrastrado.sql` (vuelta atrás en `supabase/rollback/`, probada subir → bajar → subir comparando el esquema). Columna `prestamos.interes_trabajador_arrastrado` (0 por defecto y siempre 0 sin trabajador). **El interés del trabajador del ciclo vigente es `interes − interes_dueno + interes_trabajador_arrastrado`**: lo usan `ciclos_caja`, `renovar_prestamo`, `src/lib/servidor/area-trabajador.ts` y `src/lib/servidor/renovaciones.ts`. Si algo nuevo necesita ese interés, que lea la vista o use esa suma.
- `renovar_prestamo` (misma firma y mismo retorno) calcula lo arrastrado con el reparto de R-15 y lo guarda en el préstamo y en el evento (`interes_trabajador` con el arrastre, `interes_trabajador_arrastrado`, y `anterior.interes_trabajador_arrastrado`). `anular_renovacion` lo devuelve (0 si la renovación es de antes de T-24).
- App: `interesTrabajadorPendiente` en `src/lib/reparto.ts`; `PrestamoParaRenovar.interesTrabajadorPendiente`; la pantalla de renovar muestra el reparto con el arrastre y la frase "Incluye X del interés de <trabajador> que el cliente no ha pagado…". Caja, cierres y "Mi ganancia" no cambiaron: leen la vista.
- Verificado: `npm test` (1029), lint, formato, tipos y build en verde; pgTAP nueva (22) y de renovación en verde, batería completa solo con las 5 fallas de conteo conocidas; pantalla de renovar en Chromium a 360 y 1366 px sin guardar (préstamo PRUEBA del trabajador: 10.000 pendientes).
- **No verificado:** guardar una renovación de trabajador desde la pantalla, "Mis clientes" y "Mi ganancia" del trabajador en pantalla, celular real y producción. Las renovaciones hechas antes de esta migración no se recalcularon (en local solo hay datos de prueba).

### T-23 · Al trabajador se le paga lo cobrado hasta la fecha (R-15, R-18) — Hecha (2026-12-15)
- Decisión del responsable del 2026-12-15 (en `Docs/decisiones.md`): la deuda con el trabajador es su parte (reparto de `src/lib/reparto.ts`) de cada abono que entró a la caja − lo pagado, aunque el préstamo siga abierto o se haya renovado. Reemplaza la regla de T-21 (solo préstamos cerrados) y vuelve a la de T-17.
- `src/lib/caja.ts`: se quitaron `cicloCerrado`, `ultimosCiclos` y `guardadoTrabajadores`; efectivo = disponible + deuda (el disponible no cambia). `ResumenTrabajador`: en vez de `gananciaTrabajadorEspera`/`Ganada`, `gananciaTrabajadorPorCobrar` (= esperada − cobrada); "ya ganó" es `gananciaTrabajadorCobrada`.
- `src/lib/cierres.ts`: se quitaron `debido`, `debidoTrabajadores` y el día de cierre de cada ciclo; la deuda de un día = (cobrado − parte del dueño) acumulado del trabajador − sus pagos. En cada periodo: deuda al inicio + su parte de lo cobrado − pagado = deuda al cierre.
- `src/lib/cuentas-trabajador.ts`: `porGanar` (antes `esperaGanar`) y `yaGano` = lo cobrado; sin `guardado`.
- Pantallas: caja ("Le falta ganar" / "Ya ganó", sin "guardado", "Cómo se calcula" sin el renglón de lo guardado), cierres del dueño y "Mi ganancia" ("+ Su/Tu parte de lo cobrado"; en las cuentas del trabajador se quitó el "De eso, la parte del trabajador" para no repetir la cifra), aviso del formulario de pago.
- Sin cambios de base. `/admin/trabajadores` no cambió (usa `gananciaTrabajador` y `gananciaTrabajadorCobrada`).
- Ajustes del revisor: en la caja, un adelanto a los trabajadores (deuda < 0) se explica en la tarjeta "Disponible para prestar" y en "Cómo se calcula" se lee "+ Les adelantaste" con la cifra positiva. Lo que el trabajador ganó antes de abrir la caja está en "Ya ganó" pero no en la deuda: `resumenTrabajadores` da `gananciaTrabajadorAntesDeCaja` y `cuentasTrabajador` da `antesDeLaCaja` (ya ganó = eso + pagado + deuda, con pruebas); la caja ("Ya ganó") y "Mi ganancia" lo aclaran como ya saldado por fuera cuando es mayor que cero.
- Verificado: pantallas del administrador revisadas en Chromium a 360 y 1366 px (caja y cierres; sin desborde) y, con un abono temporal de 60.000 al préstamo PRUEBA del trabajador (borrado después), las cifras cuadraron: efectivo 260.000 = disponible 255.000 + deuda 5.000; Le falta ganar 25.000 + Ya ganó 5.000 = 30.000; cierre 0 + 5.000 − 0 = 5.000. pgTAP: solo las 5 fallas de conteo conocidas; `caja.test.sql` corrida aparte sin el ingreso manual: 36/39, las 3 fallas son los conteos de los 2 préstamos PRUEBA.
- **No verificado:** "Mi ganancia" del trabajador en pantalla (sin su contraseña; su lógica tiene pruebas de paridad con la del dueño), celular real y producción. Los ajustes del revisor en pantalla (nota de adelanto y "saldado por fuera") solo se verificaron con pruebas unitarias, tipos y build.

### T-04 · Renovar y deshacer una renovación (R-06) — Hecha (2026-12-15)
- Reglas del responsable: solo préstamos activos con saldo (uno pagado es un préstamo nuevo), siempre con dinero nuevo, con fecha de hoy (no hay renovación con fecha pasada: los préstamos del cuaderno se cargan con sus fechas). Deshacer: solo el administrador, con motivo; criterio del agente: solo la del ciclo vigente y sin abonos.
- Base: migración `20261215120000_renovacion.sql` (vuelta atrás en `supabase/rollback/`, probada subir → bajar → subir). `renovar_prestamo(prestamo, entregado, meses, frecuencia, tasa, tasa_dueno, saldo_visto, total_visto)` calcula todo como el motor y guarda el evento `renovacion` con `ciclo`, `saldo_anterior`, `entregado`, `capital_nuevo`, `desembolso`, `interes_trabajador` y `anterior` (copia del ciclo viejo, para deshacer). `anular_renovacion(prestamo, motivo)` deja un evento `anulacion` (objeto `renovacion`), borra las cuotas del ciclo y vuelve el préstamo a `anterior`; el trigger `validar_avance_ciclo` deja bajar el ciclo solo con la marca `prestamos.deshacer_renovacion` de la transacción. La vista `ciclos_caja` no cambió: toma el último evento de renovación de cada ciclo.
- App: lógica en `src/lib/renovacion.ts` (reutiliza `validarPrestamo` con capital = saldo + entregado), acceso en `src/lib/servidor/renovaciones.ts`, pantalla `src/app/admin/renovar/`. Atajos: botón "Renovar" en la ficha de Abonar y en cada renglón de "Préstamos que terminan".
- La prueba en Chromium renovó y deshizo el préstamo `d3f290ff…` de "PRUEBA Cliente Trabajador": quedó como estaba, pero con un evento `renovacion` y uno `anulacion` más (datos de prueba, se van con ellos).
- Pendiente (propuestas): "Nuevo préstamo" para un cliente existente, para cargar clientes con varios préstamos del cuaderno; aviso de caja al renovar.

### T-19 · Caja más clara (R-14) — Hecha (2026-12-11); cierre corto (verificador y revisor)
- Pedido del responsable antes de desplegar: "la caja está muy desordenada". Solo cambió la pantalla (`src/app/admin/caja/page.tsx` y `caja.module.css`); las cuentas de `src/lib/caja.ts` siguen iguales.
- Orden: tarjeta "Disponible para prestar" (sin ingresos, botón "Registrar el efectivo de hoy" que lleva al monto) → "Tu dinero" como cuenta (Disponible en caja + Prestado = Lo que tienes hoy; + Interés que esperas cobrar = Lo que tendrás al cobrar todo) → Ganancia y rentabilidad (el capital previo va en "Cómo se calcula") → Registrar dinero y Movimientos. "Pagarles a tus trabajadores" solo aparece si algún trabajador tiene préstamos.
- Revisor: sumas comprobadas como identidades de `caja.ts` (valen con deuda a trabajadores y disponible negativo); se corrigieron sus menores (nombre "Disponible en caja", signos leídos por lector de pantalla, sangría a 360 px, error de liquidación con su título).

### T-20 · Panel con cifras que llevan a su lista (R-09, R-01, R-04) — Hecha (2026-12-11); cierre corto
- Las cifras de "Quién te debe" abren `/admin/clientes?estado=deben|mora|activos`; las de "Tu dinero", la caja. La lista suma la pestaña "Todos", filtros por estado, saldo y mora de cada cliente y botón Abonar.
- Lógica en `src/lib/estado-clientes.ts` (mismas reglas que `resumenPanel`, con prueba de paridad). `leerPrestamosActivos` (`src/lib/servidor/panel.ts`, con `cache`) lo comparten el panel, el contador del menú y la lista.

### T-22 · "Mi ganancia" del trabajador (R-15, R-16, R-18) — Hecha (2026-12-11)
- Base: migración `20261211140000_cuentas_del_trabajador.sql` (vuelta atrás en `supabase/rollback/`; probada subir → bajar → subir). `cuentas_del_trabajador()` devuelve en jsonb, solo del trabajador de la sesión: sus ciclos (sin anulados), sus abonos, sus pagos y la fecha de apertura de la caja; null para quien no es trabajador activo.
- Lógica: `src/lib/cuentas-trabajador.ts` (`cuentasTrabajador`, `calculadoraDelTrabajador`) reutiliza `resumenTrabajadores`, `deudasConTrabajadores` y los cierres del dueño, así que cuadra con lo que el dueño ve. Lectura en `leerCuentasDelTrabajador` (`src/lib/servidor/area-trabajador.ts`).
- Pantalla `/trabajador/ganancia` con su botón "Mi ganancia" en el menú (4 botones; caben a 360 px).
- **La batería pgTAP completa tiene 5 fallas de conteo (`caja`, `esquema`, `integridad_y_roles`) solo por los datos de prueba agregados a mano** (2 préstamos, 1 cliente, 6 cuotas y el ingreso de 500.000). Con `npm run db:reiniciar` vuelven a pasar, pero se borran esos datos.
- Siguiente: T-08 (despliegue).

### T-21 · Ganancia de cada trabajador; se le paga solo lo de préstamos cerrados (R-15, R-18) — Hecha (2026-12-11)
- Regla nueva (cambia T-17): la deuda con el trabajador es su parte de lo cobrado en caja en ciclos **cerrados** (préstamo pagado o ciclo renovado) − lo pagado; lo de ciclos abiertos queda `guardadoTrabajadores`. `cicloCerrado` en `src/lib/caja.ts`; en `src/lib/cierres.ts` la deuda nace el día del cierre del ciclo (`debido` por periodo).
- Caja: sección "Tus trabajadores" (Espera ganar, Ya ganó, Le debes / Le adelantaste + Pagarle), con `gananciaTrabajadorEspera` y `gananciaTrabajadorGanada` de `resumenTrabajadores`.
- Módulo del trabajador probado de punta a punta (2026-12-11, agente con Chromium): solicitud de cliente nuevo, aprobación, cliente en "Mis clientes" y segunda solicitud eligiendo al cliente existente. **Datos de prueba en la base local:** trabajador "PRUEBA Trabajador" (acceso `trabajador.prueba@prestamos.local`), cliente "PRUEBA Cliente Trabajador" (cédula 90000101) con 2 préstamos, y un ingreso de 500.000 del 2026-12-11. Detalles de usabilidad encontrados, en Propuestas: "Mis clientes" repite al cliente por préstamo; la tarjeta "Por aprobar" no dice que el cliente ya existe ni cuánto debe; el correo del trabajador se parte a 360 px.
- Siguiente: T-22, "Mi ganancia" y cierres en el área del trabajador (pedido del responsable); después T-08.

### T-07c · Registrar y anular abonos (R-04) — Hecha (2026-12-11); sin probador ni simplificador por el despliegue
- Base: migración `20261211120000_abonos.sql` (vuelta atrás en `supabase/rollback/`). **La app ya no escribe en `abonos`**: solo las funciones `registrar_abono(prestamo, valor, fecha)` y `anular_abono(abono, motivo)`, `security definer` con `es_admin()` y `search_path = ''`. Errores para el usuario con código `PR001` (la app los muestra tal cual; los demás se registran sin mostrarse).
- `registrar_abono` bloquea el préstamo (`for update`), exige activo, valor de 1 al saldo del ciclo vigente y fecha entre el desembolso y hoy en Colombia; guarda abono y evento `abono` (con `saldo_anterior`) y deja el préstamo `pagado` al llegar a cero.
- `anular_abono`: solo ciclo vigente y préstamo no anulado; copia del abono y motivo en un evento `anulacion` (`datos.objeto = 'abono'`), borra la fila; `pagado` vuelve a `activo`.
- Pantalla `/admin/abonar` (`src/app/admin/abonar/`; lógica en `src/lib/abono.ts`, acceso en `src/lib/servidor/abonos.ts`): buscar, revisar, confirmar, historial con Anular. Acepta `?prestamo=<id>` y `?buscar=<texto>`. Atajos: "Registrar abono" en el panel y "Abonar" en cada renglón de Para cobrar y de Préstamos que terminan.
- **Cargar un préstamo del cuaderno:** alta con su fecha real de desembolso y luego un abono con fecha pasada por lo que ya pagó. Para la caja, abrirla con un ingreso de hoy por el efectivo que hay; así lo cobrado antes no la infla.

### T-17, T-18 y T-14a — Hechas (2026-12-11) con revisión conjunta; con commit en `revision/todo`
- Detalle en `Docs/plan.md` (filas y verificación) y `Docs/decisiones.md` (2026-12-10 y 2026-12-11). Hallazgos menores del revisor en Propuestas.
- `caja.test.sql` (T-12) fallaba al azar: sus filtros por id dejaban colar el préstamo con id aleatorio que crea la prueba. Arreglado en el commit de T-17.

### T-16 · Metas de capital (R-17) — Hecha y cerrada con los 4 agentes (2026-12-10); con commit
- Base: migración `supabase/migrations/20261210120000_metas.sql` (vuelta atrás en `supabase/rollback/`), tabla `metas` (nombre ≤ 60, monto 1–1.000.000.000, fecha límite no antes de hoy en Colombia salvo que no cambie; solo el administrador lee, crea y edita; nadie borra). Ya aplicada en la base local.
- Lógica pura en `src/lib/meta.ts` (`metaVigente`, `avanceMeta`, `validarMeta`); acceso en `src/lib/servidor/metas.ts`; acción `src/app/admin/metas/acciones.ts` (crea o, con `id`, edita).
- Pantalla `/admin/metas` (lista con su avance, Editar en cada una y formulario de nueva meta; no está en la barra, se llega desde el panel) y tarjeta "Tu meta" en el panel debajo de "Tu dinero" (componente `src/components/avance-meta.tsx`, comparte la lectura de la caja).
- **La primera meta real (10.000.000 al 1 de enero de 2027) la crea el responsable desde `/admin/metas`**: la base local no tiene metas.

### T-14a · Módulo del trabajador con solicitudes de crédito (R-16, R-12, R-03) — Hecha en local; cierre con los 4 agentes en curso; sin commit
- **Quincenal cada 15 días** (decisión del 2026-12-10): motor (`src/lib/prestamo.ts`), textos, `seed.sql` y `crear_prestamo` (migración `20261210180000_quincenal_15_dias`, solo cambia la regla de fechas). Los préstamos que ya existen conservan su calendario. Mientras las otras ramas sigan en 14 días, esa migración solo se sube en la base compartida cuando la orquestadora lo dice.
- **Base** (migración `20261210220000_modulo_trabajador`, después de la `20261210200000` de T-18): `perfiles.trabajador_id` (un usuario `cobrador` siempre tiene trabajador, uno por trabajador), función `trabajador_de_la_sesion()` (solo si el trabajador está activo), políticas de **solo lectura** del trabajador (sus clientes por `clientes.trabajador_id`, préstamos, cuotas, abonos y su ficha), tabla `solicitudes_credito` (pendiente → aprobada o rechazada; el trabajador solo inserta las columnas de lo que pide, para un cliente suyo o uno nuevo), `aprobar_solicitud` (crea el cliente nuevo con el trabajador y el préstamo con `crear_prestamo` y la fecha de la transferencia, en una transacción con `FOR UPDATE`) y `rechazar_solicitud` (con motivo).
- **Ingreso:** la pestaña "Administrador" ahora es "Equipo"; `ingresarAdministrador` manda a `/admin` o `/trabajador` según el rol. El proxy protege `/trabajador` con rol cobrador; la capa de acceso tiene `trabajadorDeLaSesion` y `requerirTrabajador` (`src/lib/servidor/sesion.ts`).
- **Área del trabajador** (`src/app/trabajador/`): Mis clientes (`carteraTrabajador` en `src/lib/cartera-trabajador.ts`), Solicitudes (formulario y estado) y Simulador (el del admin con `tasaInicial` del 20 %). Lecturas en `src/lib/servidor/area-trabajador.ts`.
- **Administrador:** en `/admin/trabajadores`, la sección "Por aprobar" (`tarjeta-solicitud.tsx`, acciones en `acciones-solicitudes.ts`) y el acceso de cada trabajador (`formulario-acceso.tsx`, `acciones-acceso.ts`, `src/lib/servidor/accesos.ts`: usa la clave secreta solo después de `requerirAdministrador`). Franja de pendientes en todas las pantallas de `/admin` (`src/components/aviso-solicitudes.tsx`).
- **Para T-14b (pagos con aprobación):** necesita la función de guardar abonos de T-07. Idea: tabla de pagos pendientes del trabajador; al aprobar, el abono se guarda con la misma función del abono rápido; mostrarlos en "Por aprobar" y contarlos en la franja.

### T-15 · Panel principal con datos reales (R-09, R-05, R-15; cierra T-11) — Hecha y cerrada con los 4 agentes (2026-12-10); sin commit
- `/admin` muestra, cada bloque con su propio aviso si falla su lectura: **Tu dinero** (en caja, prestado = capital en la calle, prestado con ganancia = por cobrar, de `leerResumenCaja`), **Quién te debe** (clientes con saldo, clientes en mora con el valor vencido, préstamos activos), **Para cobrar** (alertas de T-11 con datos reales y botón Llamar), **Préstamos que terminan** en 7 días y **Trabajadores** (de `listarTrabajadoresConResumen`).
- Lógica pura en `src/lib/panel.ts` (`resumenPanel`); lectura en `src/lib/servidor/panel.ts` (`leerResumenPanel`: `requerirAdministrador`, por páginas con `leerTodas`, solo el ciclo vigente, hoy en Colombia tras `connection()`, envuelta en `cache` para compartirla con el contador del menú en la misma petición).
- Contador del menú en `src/components/contador-cobros.tsx` (atrasados + hoy, uno por préstamo), pasado a `<Navegacion contador>` desde el layout.
- Se borraron los datos de ejemplo (`ejemplo-cobros.ts`, `use-cobros.ts`) y la tarjeta de caja vieja. El tarifario pasó al simulador (`src/app/admin/simulador/referencia.tsx`).
- Bajo 420 px, las cifras de dinero del panel van en una columna (ver decisiones del 2026-12-10).
- **Para el abono rápido (T-07):** su acción debe llamar a `refresh()` para que el contador del menú y el panel se actualicen (ver propuestas del revisor de T-15).

### Sesión del 2026-12-07

### T-07b · Alta de cliente con su préstamo (R-01, R-02, R-03) — Hecha, con commit
- `/admin/clientes/nuevo`: casilla **"Crear el préstamo ahora"** (marcada por defecto). Campos: monto, plazo (1–12), frecuencia, tasa (10 % editable), desembolso (hoy por defecto, nunca futuro). Resumen en vivo con el motor.
- Todo se guarda en **una transacción**: función SQL `crear_cliente_con_prestamo`, que usa `crear_prestamo` (migración `supabase/migrations/20261207120000_alta_con_prestamo.sql`, `security invoker`: RLS exige administrador). La base rechaza cálculos distintos al motor, cuotas que no siguen la frecuencia y desembolsos futuros.
- Archivos: `src/lib/nuevo-prestamo.ts` (validación), `src/app/admin/clientes/acciones.ts`, `src/lib/servidor/clientes.ts`, `src/app/admin/clientes/nuevo/formulario-cliente.tsx`.
- **`crear_prestamo(cliente_id, …)` ya sirve para dar un préstamo a un cliente existente**: falta solo la pantalla.

### T-12 · Caja y resumen financiero (R-14) — Hecha, con commit y en GitHub
- **Cómo se llegó al modelo actual:** la primera versión restaba de la caja todo lo prestado. Con la cartera del seed y un ingreso de 1.000.000 daba −1.172.100 disponibles, porque los préstamos se hicieron con dinero que nunca se registró. El responsable decidió que la caja empieza con su primer ingreso (abajo). El revisor revisó ese ajuste y no encontró nada importante. Se corrigieron sus hallazgos menores: solo un ingreso abre la caja, y los eventos de creación del seed llevan `desembolso` (antes la fecha salía un día antes por la zona horaria UTC de la base local). Pendiente como propuesta: avisar al registrar un ingreso con fecha anterior al inicio.
- Pantalla `/admin/caja` (en la navegación), cifras de la caja en el panel (desde T-15, franja "Tu dinero" de `src/app/admin/page.tsx`) y aviso no bloqueante al prestar más de lo disponible (en el alta de cliente).
- **La caja empieza el día del primer ingreso** (decisión del responsable; un retiro solo no la abre): lo prestado antes es capital previo y no sale de la caja; los abonos de antes ya están en ese ingreso. Desde ese día, préstamos y renovaciones restan lo entregado y los abonos suman. La vista `ciclos_caja` da `desembolso`, `en_caja` y `abonado_en_caja`. Al guardar una renovación, el evento debe llevar también `desembolso` (fecha) para que los ciclos viejos sepan su fecha.
- Cifras: disponible para prestar, total con ganancia, total sin ganancia, capital en la calle (invertido), por cobrar, rentabilidad esperada y ya ganada. Reglas exactas en el encabezado de `src/lib/caja.ts` y en `Docs/decisiones.md` (2026-12-07).
- Base: migración `supabase/migrations/20261207160000_caja.sql`, con la tabla `movimientos_caja` (ingresos y retiros, sin update ni delete; un error se corrige con el movimiento contrario) y la vista `ciclos_caja` (total, abonado y entregado de cada ciclo de cada préstamo, `security_invoker`).
- Archivos: `src/lib/caja.ts` (lógica pura), `src/lib/servidor/caja.ts` (lecturas y guardado), `src/app/admin/caja/` (página, formulario, acción).
- **Ojo al leer tablas enteras:** PostgREST corta cada respuesta en 1000 filas sin avisar. Para totales de dinero, usar `leerTodas` de `src/lib/servidor/caja.ts`, que lee por páginas con conteo exacto y orden fijo, o sumar en SQL.
- Estilos de campo compartidos en `src/components/campos.module.css` (alta de clientes y caja).

### T-13 · Trabajadores y reparto de la ganancia (R-15) — Hecha y cerrada con los 4 agentes (2026-12-09); con commit
- Tabla `trabajadores` (nombre único sin importar mayúsculas, teléfono, `activo`; sin borrado) y en `prestamos`: `trabajador_id`, `tasa_dueno` e `interes_dueno` (**columna calculada por la base**: capital × tasa del dueño × meses, redondeado como el motor). Migración `supabase/migrations/20261207180000_trabajadores.sql` con vuelta atrás.
- Préstamo de un trabajador: las cuotas salen de la tasa del cliente (20 % por defecto); el dueño gana su tasa (10 %, no mayor que la del cliente). La parte del dueño de cada abono es abonado × (total − interés del trabajador) / total, hacia abajo; pagado completo da exacto. Lógica pura en `src/lib/reparto.ts`.
- `crear_prestamo` y `crear_cliente_con_prestamo` reciben `p_trabajador_id` y `p_tasa_dueno` (y exigen trabajador activo). La vista `ciclos_caja` da `trabajador_id` e `interes_trabajador` por ciclo; la caja (`src/lib/caja.ts`) aplica sus reglas de T-12 **solo a la parte del dueño** y muestra aparte el interés de los trabajadores.
- Pantallas: `/admin/trabajadores` (crear y ver lo que lleva cada uno) y, en el alta de cliente, "¿De quién es el préstamo?" con tasas 20/10 editables y el reparto en el resumen. La barra de abajo tiene ahora 5 secciones (letra de 11 px bajo 420 px).
- **Para la renovación (T-04):** el evento `renovacion` de un préstamo de trabajador debe guardar `interes_trabajador`, y al cambiar capital, meses o tasa hay que actualizar `tasa_dueno` (ver propuestas del plan).
- `Docs/contexto.md` ajustado (2026-12-09, OK del responsable): ya no habla de "cobradores después" ni de rutas en la propuesta de valor.

## 3. Lo que falta (en orden sugerido)

Cada tarea nueva se explica al responsable y espera su OK antes de construirla (reglas en `~/.claude/CLAUDE.md` y `CLAUDE.md`).

**Rumbo fijado por el responsable el 2026-12-09:** primero el panel principal (T-15, **hecha** el 2026-12-10) y las metas (T-16, **hecha** el 2026-12-10); después lo demás, en este orden (**lo siguiente es el resto de T-07**, espera el OK). Detalle en la sección "Rumbo" de `Docs/plan.md`.

1. **Resto de T-07 (R-04, R-10):** (la renovación quedó hecha en T-04)
   - ~~Abono rápido~~ **Hecho en T-07c** (registrar y anular). Falta, si se quiere, un abono más rápido desde la lista de clientes.
   - ~~Ficha del cliente y "Nuevo préstamo" para un cliente existente~~ **Hecho en T-07d** (cerrada con los 4 agentes el 2026-12-16). Queda la edición de los datos del cliente.
   - ~~Cambiar el dueño de un cliente~~ **Hecho en T-25** (2026-12-16, cerrada con los 4 agentes).
   - ~~Renovación (T-04 + pantalla)~~ **Hecha en T-04** (ver arriba).
2. **T-14b:** pagos del trabajador que el dueño aprueba, y cuadre por trabajador (R-16; T-14a ya está, ver arriba). **Orden confirmado por el responsable el 2026-12-11:** primero cerrar T-17, T-18 y T-14a; después el abono rápido de T-07 (su función de guardar abonos la usa la confirmación de T-14b); después T-14b. Criterios en `Docs/decisiones.md` (2026-12-11).
3. **T-10:** portal del cliente completo en `/mi-cuenta`.
4. ~~R-11 (PWA)~~ **Hecha en local en T-26** (falta instalarla en un celular tras el despliegue) y **T-08 (despliegue en Vercel)**: T-08 solo cuando el responsable lo diga. El repo ya está listo (T-08a); faltan las cuentas y seguir `Docs/despliegue.md`.

## 4. Decisiones pendientes del responsable

- **Vercel Hobby con un repo de organización (T-08):** Hobby es para uso personal no comercial y no permitiría desplegar repos privados de una organización de GitHub (pediría Pro, con costo); choca con R-13 (costo $0). Por confirmar en la documentación de Vercel ("Git integrations" y "Plans → Hobby"). Salidas: Pro, desplegar desde un repo personal o hacer público el repo. Ver `Docs/despliegue.md`, paso 5.

- Límite hacia atrás de la fecha de desembolso (hoy no tiene; un año mal escrito deja todas las cuotas en mora). Ver propuestas del plan.
- Cédulas con ceros a la izquierda ("0012345" y "12345" son clientes distintos).
- Qué pasa en la caja si se anula un préstamo ya entregado. Hoy los anulados no cuentan.

## 5. Problemas conocidos

- En `npm run dev`, todas las rutas de `/admin` muestran "1 Issue": Next ve `Date.now()` durante el prerender. Es anterior a T-07b y `npm run build` pasa. Está en propuestas.
- No hay herramienta de pruebas de componentes: las pantallas se prueban a mano o con Chromium sin interfaz (ver abajo).
- `supabase/tests/database/caja.test.sql` #34 (T-12) y otros conteos pgTAP (esquema #31, integridad_y_roles #30/#31/#35, trabajadores #19) fallan si en la base local hay datos de prueba de otra sesión: cuentan las filas del seed. Causa confirmada el 2026-12-10 con los datos "PRUEBA T-17". Regla: los datos manuales se crean, revisan y borran dentro de `flock /tmp/prestamos-pesado.lock`. Propuesta: que esas pruebas filtren por sus propios ids.
- **Nada se ha probado en un celular real ni en producción**, que todavía no existe.

## 6. Cómo trabajar en local

- Base: `npm run db:iniciar` (Docker). `npm run db:reiniciar` deja la base limpia con migraciones y datos **sintéticos** de `supabase/seed.sql` (5 préstamos, uno renovado). `npm run db:admin` crea el administrador con `ADMIN_CORREO` y `ADMIN_CONTRASENA` de `.env.local` (no versionado).
- App: `npm run dev` en http://localhost:3000. A menudo el responsable ya lo tiene abierto: no levantar otro.
- Verificar: `npm test`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npx supabase test db` (pgTAP) y `npm run build`. **Un comando pesado a la vez: el PC se cuelga.**
- Migración nueva: archivo en `supabase/migrations/`, su vuelta atrás en `supabase/rollback/` y pruebas en `supabase/tests/database/`. Se prueba en local con `npx supabase migration up --local`; para bajarla, se ejecuta el script de rollback con `docker exec -i supabase_db_Prestamos psql -U postgres` y se borra su fila de `supabase_migrations.schema_migrations`; luego se vuelve a subir.
- Pantallas en el navegador: se usó el Chromium que trae la caché de Playwright (`~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome --headless=new --remote-debugging-port=…`), manejado por DevTools (CDP) con un script de Node. El script ingresa con las variables de `.env.local` sin imprimirlas, llena formularios y toma capturas a 360, 390 y 1366 px, en claro y oscuro. También comprueba que no haya desborde horizontal ni objetivos de menos de 44 px. Los scripts quedaron en el scratchpad de la sesión, que no es durable: se rehacen así.
- Datos de prueba creados a mano en la base local: se borran al terminar, con `WHERE` y diciendo contra qué base corre. Las cédulas `9000000x` y las notas "PRUEBA T-12" se usaron como marca.

## 7. Cierre de cada tarea

Probador → verificador → simplificador → revisor (agentes `arnes:*`). Luego se actualizan el plan (estado y verificación), los requisitos, las pruebas, las decisiones **y este documento**. El commit va solo cuando el responsable lo pide (`T-xx: descripción`), en una rama `T-xx/descripcion`.
