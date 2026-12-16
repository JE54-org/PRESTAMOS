# Prestamos

Plataforma web instalable para administrar una cartera de préstamos de dinero: clientes, préstamos, cuotas, abonos, renovaciones y consulta del cliente

**Capas del arnés activas:** software. Las reglas generales están en `~/.claude/CLAUDE.md` y las de cada capa llegan al empezar la sesión. **Lo que diga este archivo manda** sobre las reglas generales. Para cambiar las capas: `/arnes:capas`.

## Contexto del proyecto
- **Para retomar el trabajo, leer primero `Docs/traspaso.md`** (ramas, qué se hizo, qué falta y cómo probar en local); se actualiza al cerrar cada tarea.
- El corazón del proyecto está en `Docs/contexto.md`; su bloque **Norte** dice qué es, para quién y qué **no** es. Se lee antes de planear o proponer algo.
- Toda tarea de `Docs/plan.md` cita el requisito de `Docs/requisitos.md` al que sirve. Si una idea no sirve a ninguno, o choca con el Norte o con lo que no entra en el alcance, se avisa y va a "Propuestas"; no se hace.
- El contexto solo cambia con el OK del responsable, y el cambio se anota en su historial y en `Docs/decisiones.md`.

## Reglas propias del proyecto
<!-- Lo que vale solo aquí: estilo, librerías permitidas o prohibidas, límites, convenciones. -->
- Stack: Next.js 16 (App Router) + TypeScript; base de datos en Supabase; despliegue en Vercel. Ver `Docs/decisiones.md`.
- El dinero se maneja en pesos enteros (COP, sin decimales); nada de números con decimales para montos guardados.
- Se trabaja y se revisa en local (`npm run dev`). **No se despliega hasta que el responsable lo diga.**
- Next.js 16 cambia APIs: antes de escribir código de Next, leer la guía en `node_modules/next/dist/docs/` (ver `AGENTS.md`).
- **Toda pantalla se ve bien en PC y en celular:** se diseña primero para el celular (desde 360 px de ancho, sin desplazamiento horizontal, botones de al menos 44 px) y se aprovecha el ancho en PC (desde 900 px). Una pantalla no está terminada si no se revisó en los dos tamaños.
- `CLAUDE.md`, `AGENTS.md` y `Docs/` no pasan por Prettier (están en `.prettierignore`).

## Comandos
<!-- Rellenar con los comandos reales del proyecto: los usa el agente verificador. -->
- Instalar: `npm ci`
- Desarrollo local: `npm run dev` (http://localhost:3000)
- Compilar: `npm run build`
- Pruebas: `npm test`
- Lint y formato: `npm run lint` y `npm run format:check` (corregir formato: `npm run format`)
- Tipos: `npm run typecheck`
- Base de datos local (Docker): `npm run db:iniciar` · `npm run db:reiniciar` (migraciones + datos de prueba) · `npm run db:probar` (pgTAP) · `npm run db:parar` · `npm run db:admin` (crea el administrador local con los datos de `.env.local`; `-- --simulacro` para ver qué haría) · `npm run db:respaldo` (respaldo de la base local en `respaldos/`; `-- --simulacro`)
- Producción (solo con OK, guía en `Docs/despliegue.md`; lee `.env.produccion`, no versionado): `npm run db:admin:produccion` · `npm run db:respaldo:produccion` (ambos con `-- --simulacro`)

## Definición de terminado
- Pruebas según `Docs/pruebas.md`, con la tabla requisito → prueba al día; lint y formato en verde.
- Estado y verificación de la tarea actualizados en `Docs/plan.md`; requisitos cubiertos marcados en `Docs/requisitos.md`; decisiones nuevas en `Docs/decisiones.md`.
- Cierre con los agentes del arnés: probador → verificador → simplificador → revisor.

## Carpetas que no se tocan
<!-- Por ejemplo: código de terceros, archivos generados, drivers del fabricante. -->
- `node_modules/`, `.next/` y `package-lock.json` (este último lo regenera npm, no se edita a mano).

## Revisión: software

### Comandos de software
<!-- Rellenar: los usa el agente verificador. Migrar o desplegar solo con OK del responsable. -->
- Pruebas: `npm test`
- Lint y formato: `npm run lint` y `npm run format:check`
- Tipos (si aplica): `npm run typecheck`
- Base de datos de pruebas (cómo se levanta y se borra): Supabase local en Docker. Levantar: `npm run db:iniciar`; dejarla limpia con migraciones y datos sintéticos: `npm run db:reiniciar`; apagar: `npm run db:parar` (`npx supabase stop --no-backup` borra sus datos)
- Migraciones (subir / bajar, solo con OK fuera de pruebas): archivos en `supabase/migrations/`; subir en local: `npx supabase migration up --local`; bajar: el script de `supabase/rollback/` con el mismo nombre (y borrar su fila de `supabase_migrations.schema_migrations`). Pruebas de base: `npm run db:probar`
- Desplegar (solo con OK; pasos en `Docs/despliegue.md`): base → respaldo, `npx supabase db push --remote --dry-run` y luego `npx supabase db push --remote`; app → merge a `main` (rama de producción en Vercel; confirmarlo en Settings al crear el proyecto) · Vuelta atrás: app → *Instant Rollback* en Vercel (Hobby: solo al despliegue anterior) o `npx vercel promote <despliegue>`; base → script de `supabase/rollback/` con psql + `npx supabase migration repair --status reverted <versión> --remote`, o restaurar un respaldo en un proyecto nuevo · Chequeo de salud: `curl -s https://<dominio>/api/salud` → 200 `{"estado":"ok"}` (503 `sin-base` si la base no responde)
- Entornos y a qué base apunta cada uno: **local** → Supabase en Docker (API 127.0.0.1:54321, Postgres 127.0.0.1:54322, panel 127.0.0.1:54323). **producción** (cuando exista, T-08) → Vercel (variables solo en *Production*) contra el proyecto de Supabase alojado (región `us-east-1`); los scripts de producción leen `.env.produccion`. Las vistas previas de Vercel no llevan claves y no ven ninguna base.

### Lista de revisión
- **Datos:** el SQL destructivo tiene `WHERE` y se dijo contra qué base corre; los cambios de esquema van en una migración nueva, con su vuelta atrás; ninguna migración ya aplicada se editó.
- **Secretos:** nada de claves, tokens ni contraseñas en el código, el repo, los logs ni los errores; `.env.example` al día y sin valores.
- **Entradas:** lo que llega de afuera se valida en el borde; SQL con parámetros, nunca armado con texto.
- **Errores:** manejados donde se pueden resolver, sin excepciones tragadas en silencio; los procesos fallan sin quedar a medias.
- **Procesos de empresa:** tienen simulacro (`--dry-run`) y son idempotentes; registran qué hicieron.
- **Concurrencia:** condiciones de carrera, transacciones y bloqueos, recursos (conexiones, archivos) cerrados.
- **Dependencias:** justificadas, con versión fijada y archivo de bloqueo versionado; lo generado no se editó a mano.
- **Rendimiento:** optimizaciones con medición antes y después y el comando para repetirla; consultas N+1 y planes de consulta en los caminos calientes.
- **Portabilidad:** funciona en Linux x86 y ARM64, salvo que el proyecto diga otra cosa.

### Reglas para los agentes
- **Verificador:** corre pruebas, lint, formato y tipos con los comandos de arriba, con la base de pruebas. Nunca migra fuera de pruebas ni despliega. Lo que no se probó contra el entorno real se reporta como "no verificado en <entorno>".
- **Simplificador:** no toca migraciones ya aplicadas, archivos de bloqueo, código generado ni configuración de despliegue sin OK del responsable.
- **Revisor:** los puntos *Datos* y *Secretos* de la lista se marcan como importantes.
