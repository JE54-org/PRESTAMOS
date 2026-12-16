# Despliegue: Préstamos en Vercel + Supabase (T-08)

Guía paso a paso para el responsable. Escrita el 2026-12-16 (T-08a) con la CLI de Supabase 3.5.0 y Next.js 16.5.0. Lo que no se pudo confirmar en la documentación oficial dice **(por confirmar)**. Las fuentes están al final, numeradas como [1], [2]…

**Qué se necesita:** una cuenta de GitHub con acceso al repo de trabajo `git@github.com:JE54-org/PRESTAMOS.git` (paso 0), una de Supabase y una de Vercel, las dos en plan gratis (R-13), y en este PC: Docker encendido y el repo con `npm ci`. Que `supabase db dump` necesite Docker es **(por confirmar)**: la ayuda de `npx supabase db dump --help` no lo dice; solo trae `--network-id` ("use the specified docker network") y `--dry-run` ("Prints the pg_dump script that would be executed"), lo que indica que corre `pg_dump` en un contenedor.

**Nunca se escribe en el repo** ninguna clave, contraseña ni cadena de conexión. Los valores de producción van en `.env.produccion` en este PC (está en `.gitignore`: todo `.env*` menos `.env.example`) y en el panel de Vercel.

---

## 0. Antes de empezar

1. **Repo de trabajo: `git@github.com:JE54-org/PRESTAMOS.git`** (remoto `origin` en este PC). El repo anterior, `jhogarciacu/PRESTAMOS`, quedó como remoto `personal` y es donde están hoy las ramas hasta T-07d. El repo de la organización **está vacío** y la cuenta `jhogarciacu` **todavía no puede escribir en él**: el responsable debe darle rol **Write** o **Admin** en la organización `JE54-org` (o en el repo).
2. Con el permiso, subir primero `main` y luego la rama de trabajo:

   ```bash
   git push -u origin main
   git push -u origin T-08a/preparar-despliegue
   ```

   Después, en GitHub (JE54-org), abrir el PR de `T-08a/preparar-despliegue` a `main`: todas las ramas están en una sola cadena y ese PR lleva todo. Vercel despliega a producción desde la rama principal.
3. Elegir el correo y una contraseña larga (12 caracteres o más) para el administrador de producción. **No reutilizar** la de la base local.

## 1. Crear el proyecto en Supabase

1. En https://supabase.com/dashboard → *New project*. Nombre: `prestamos`. Plan: **Free**.
2. **Contraseña de la base:** generar una larga y guardarla en un gestor de contraseñas. Se pide para enlazar la CLI y aparece en la cadena de conexión del respaldo.
3. **Región: East US (North Virginia), `us-east-1`.** Motivo: las funciones de Vercel corren por defecto en `iad1` (Washington, D. C.) y el plan Hobby usa una sola región [13]; poner la base al lado hace que cada consulta de una página sea corta. São Paulo (`sa-east-1`) también existe [7], pero dejaría cada consulta cruzando entre Washington y Brasil. **La región no se puede cambiar después** [7].
4. Límites del plan gratis que hay que conocer [3]: 500 MB de base, máximo 2 proyectos activos y **el proyecto se pausa tras 1 semana sin actividad** (con uso diario no pasa; si pasa, se reactiva desde el panel). **No hay respaldos automáticos en Free** [2]: por eso existe `npm run db:respaldo:produccion` (paso 9).

## 2. Cerrar el registro público (obligatorio)

En el panel del proyecto: **Authentication → Sign In / Providers → desactivar "Allow new users to sign up"** y guardar. Con eso, "solo los usuarios que ya existen pueden ingresar" [4]. (La ruta exacta de menús puede cambiar: la opción está en la página `/dashboard/project/<ref>/auth/providers` [4].)

- Por qué: en Supabase alojado el registro viene abierto **(por confirmar** en el panel al crear el proyecto: la guía [4] describe la opción para desactivarlo, pero no dice explícitamente su valor por defecto) (en local está cerrado por `supabase/config.jsonc`, `auth.enable_signup = false`). Cualquiera que tenga la URL y la clave publicable podría crearse un usuario `authenticated`.
- Segunda barrera, ya probada: un usuario registrado sin perfil **no ve ni cambia nada** (prueba pgTAP `supabase/tests/database/registro_abierto.test.sql`: ninguna fila en ninguna tabla o vista, no se crea perfil de administrador, no cambia clientes y las funciones que se saltan RLS lo rechazan).
- **No usar `supabase config push`** para esto: subiría todo lo declarado en `supabase/config.jsonc`, que está pensado para local (por ejemplo `site_url` en 127.0.0.1 y contraseña mínima de 6) [ayuda de `npx supabase config push --help`].
- No hace falta configurar correos ni "Site URL": los usuarios los crea el administrador con el correo ya confirmado y el ingreso pasa por el servidor.

## 3. Subir el esquema (migraciones) a Supabase

Desde la carpeta del proyecto, en este PC:

```bash
npx supabase login                       # abre el navegador y guarda el token de acceso [5]
npx supabase link --project-ref <ref>    # <ref>: el identificador del proyecto (en la URL del panel); pide la contraseña de la base
npx supabase db push --remote --dry-run  # SOLO muestra qué migraciones subiría
npx supabase db push --remote            # las sube (pide confirmación)
npx supabase migration list --remote     # local y remoto deben coincidir
```

- **Ojo:** con la CLI 3.5, `db push` va contra la base **local** si no se pone `--remote` (ayuda de `npx supabase db push --help`: "Local by default. Pass --remote for the linked project").
- **El seed no se sube:** `db push` solo lo incluye con `--include-seed` (ayuda del comando y [5]). Nunca usar esa opción en producción: el seed son datos sintéticos de prueba.
- `--project-ref` está en la ayuda de `npx supabase link --help`; también se puede pasar el ref como argumento (`supabase link <ref>`).
- La carpeta `supabase/.temp/` que crea `link` está en `.gitignore`.

## 4. Crear el administrador de producción

1. Crear `.env.produccion` en la carpeta del proyecto (no se versiona) con:

   ```
   SUPABASE_URL=https://<ref>.supabase.co
   SUPABASE_SECRET_KEY=<clave secreta sb_secret_… del proyecto>
   ADMIN_CORREO=<correo del administrador>
   ADMIN_CONTRASENA=<contraseña de 12 caracteres o más>
   ADMIN_NOMBRE=<nombre que se muestra>
   RESPALDO_DB_URL=<cadena de conexión de la base, para el respaldo del paso 9>
   ```

   Las claves están en **Settings → API Keys**: la publicable empieza por `sb_publishable_` y la secreta por `sb_secret_` [6]. La URL del proyecto también está en el panel (**por confirmar** la pantalla exacta; suele mostrarse en *Connect* o en la página principal del proyecto).

2. Simulacro y creación:

   ```bash
   npm run db:admin:produccion -- --simulacro   # dice qué haría; no escribe
   npm run db:admin:produccion                  # crea el usuario y su perfil de administrador
   npm run db:admin:produccion                  # otra vez: "ya es administrador. No se hizo nada."
   ```

   - El script se niega a escribir en una base que no sea la local si no lleva `--produccion` (lo pone el script de npm), nunca imprime la contraseña ni las claves, muestra el correo enmascarado y deja una línea por corrida en `.registros/crear-admin.log` (no versionado).
   - Si el usuario ya es administrador, **no le cambia la contraseña** salvo con `-- --cambiar-contrasena`. Si existe en Auth **sin perfil**, el script se niega (no da rol de administrador a un usuario con una contraseña que no puso él) y pide correrlo con `-- --cambiar-contrasena`, que le pone la contraseña de `ADMIN_CONTRASENA` y crea el perfil. Si el correo es de un trabajador (rol cobrador), no lo convierte en administrador.

3. Después de crearlo, borrar `ADMIN_CONTRASENA` de `.env.produccion` (ya no hace falta).

## 5. Crear el proyecto en Vercel

1. En https://vercel.com/new → importar el repo de GitHub **`JE54-org/PRESTAMOS`** (no el anterior `jhogarciacu/PRESTAMOS`). Para verlo, la cuenta de GitHub enlazada a Vercel necesita acceso a la organización y la app de Vercel instalada en `JE54-org`. Vercel reconoce Next.js. Plan **Hobby** (gratis); ver el punto 5 sobre repos de organización.
2. **Variables de entorno** (Settings → Environment Variables), **solo en el entorno Production** [11]:

   | Variable | Valor |
   |---|---|
   | `SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `SUPABASE_PUBLISHABLE_KEY` | la clave `sb_publishable_…` |
   | `SUPABASE_SECRET_KEY` | la clave `sb_secret_…` (márcala como sensible si Vercel lo ofrece) |
   | `SESION_SECRETO` | **uno nuevo**, no el de local: `openssl rand -base64 48` |

   - `ADMIN_*` y `RESPALDO_DB_URL` **no** van en Vercel: solo los usan los scripts de este PC.
   - **No ponerlas en Preview:** cada push a una rama crea un despliegue de vista previa; si tuviera las claves, esa URL abriría los datos reales. Sin ellas, la vista previa compila pero manda todo al ingreso y `/api/salud` responde 503. (No se confirmó si Vercel protege las vistas previas por defecto [14].)
   - Las variables solo aplican a los despliegues **nuevos**: si se cambian, hay que volver a desplegar (*Redeploy*) [11].
3. Node: Vercel usa por defecto la LTS más nueva (hoy 26.x) y soporta 24.x [16]; el proyecto pide `>=24` (`package.json`), así que sirve cualquiera de las dos.
4. Desplegar. La rama de producción debe ser `main` (**por confirmar** en *Settings → Git* al crear el proyecto; los push a otras ramas crean vistas previas).
5. **Hobby y repos de una organización (por confirmar; decisión pendiente del responsable, choca con R-13):** el plan Hobby es para uso personal y no comercial, y no permitiría desplegar repos **privados** de una organización de GitHub (eso pediría Pro, con costo). Revisar en la documentación de Vercel las secciones **"Git integrations"** (GitHub, repos de organizaciones) y **"Plans → Hobby"** [12] antes de crear el proyecto. Si se confirma, las salidas son: pagar Pro, desplegar desde un repo personal (por ejemplo el remoto `personal`) o hacer público el repo; lo decide el responsable.

## 6. Dominio

- Cada despliegue recibe una dirección `*.vercel.app` [15]; con esa basta para empezar.
- Dominio propio (opcional, con costo del dominio): **Settings → Domains → Add** y seguir las instrucciones de DNS [15].

## 7. Verificar

1. Chequeo de salud: `curl -s https://<dominio>/api/salud` → `{"estado":"ok"}` con código 200. Si dice `{"estado":"sin-base"}` (503), revisar las variables de Vercel y que el proyecto de Supabase no esté pausado. La ruta no necesita sesión y no devuelve datos.
2. Abrir `https://<dominio>/admin` sin sesión → debe llevar al ingreso.
3. Ingresar con el administrador del paso 4.

## 8. Primeras pruebas en el celular (R-10)

1. Abrir la dirección en el celular, ingresar y recorrer: panel, clientes, caja, abonar.
2. Cargar lo real en este orden: trabajadores → caja (un ingreso de hoy con el efectivo que hay) → clientes del cuaderno con su préstamo y fecha real → abonos ya pagados con su fecha → la meta.
3. **Medición del abono < 30 s (R-10):** con la sesión abierta en el celular, cronometrar 5 veces desde tocar "Registrar abono" hasta ver el mensaje de abono registrado. Anotar los 5 tiempos en `Docs/plan.md` (T-08). Si alguno pasa de 30 s, se anota como hallazgo.
4. Llevar el cuaderno en paralelo 1–2 semanas y comparar saldos (decisión del 2026-12-11).

## 9. Respaldo periódico

El plan gratis no trae respaldos automáticos [2]; la guía de Supabase recomienda exportar con `supabase db dump` [1][2].

1. En `.env.produccion`, `RESPALDO_DB_URL` es la cadena de conexión de la base (con la contraseña del paso 1). Está en el botón **Connect** del panel (**por confirmar** cuál de sus opciones conviene; si la conexión directa falla desde este PC, usar la del *Session pooler*).
2. Con Docker encendido:

   ```bash
   npm run db:respaldo:produccion -- --simulacro   # muestra los 3 comandos, sin la cadena de conexión
   npm run db:respaldo:produccion                  # crea respaldos/produccion-<fecha>/
   ```

   Deja `roles.sql`, `schema.sql`, `data.sql` y un `LEEME.txt` en `respaldos/produccion-<fecha y hora>/` (carpeta no versionada, solo legible por el usuario del PC), cada corrida en una carpeta nueva, y una línea en `.registros/respaldo.log`. Son los tres archivos de la guía oficial [1].
3. **Frecuencia sugerida:** una vez por semana y antes de cada `db push`. Copiar la carpeta a un lugar privado fuera del PC (tiene datos personales de los clientes).
4. La cadena de conexión viaja como argumento de la CLI mientras corre el respaldo (se ve en la lista de procesos del PC); el script no la imprime y la tapa si la CLI la repite en un error.

### Restaurar un respaldo

Nunca encima de la base en uso: se restaura en un **proyecto de Supabase nuevo** y luego se cambian las variables de Vercel. Procedimiento de la guía oficial [1]:

```bash
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file roles.sql --file schema.sql \
  --command 'SET session_replication_role = replica' \
  --file data.sql --dbname "<cadena de conexión del proyecto nuevo>"
```

- Este PC no tiene `psql`; se puede usar el del contenedor local: `docker cp` de los tres archivos a `supabase_db_Prestamos:/tmp/resp/` y `docker exec -w /tmp/resp supabase_db_Prestamos psql …` con el mismo comando. El nombre del contenedor se comprobó el 2026-12-16 con `docker ps --format '{{.Names}}'` (la base local debe estar encendida: `npm run db:iniciar`).
- `SET session_replication_role = replica` apaga los triggers mientras se cargan los datos [1]. Es necesario: sin eso, los préstamos renovados chocan con la regla "el préstamo nace en el ciclo 1" (propuesta de T-08 en el plan).
- El respaldo no lleva el historial de migraciones (`supabase_migrations`). En el proyecto restaurado, marcarlas como aplicadas para que `db push` no las repita: `npx supabase migration repair --status applied <versión> … --remote` con las versiones de `supabase/migrations/` (ayuda de `npx supabase migration repair --help`).
- **Probado en local el 2026-12-16** (T-08a): respaldo de la base local, restauración con ese comando en una base aparte del mismo contenedor (preparada con los esquemas de Supabase sin `public`) y los conteos de clientes, préstamos (incluido el renovado), cuotas, abonos, eventos, caja, perfiles, trabajadores, credenciales, usuarios y las sumas de abonos e interés del dueño iguales a la base original. La base de prueba se borró después. **No probado contra un proyecto alojado.**

## 10. Volver atrás

**La app (Vercel):** en el panel, *Deployments* → el despliegue anterior → **Instant Rollback**. En Hobby solo se puede volver al despliegue **inmediatamente anterior** [9]. Para dejar como actual cualquier otro despliegue: `npx vercel promote <url-o-id-del-despliegue>` [10] (la CLI de Vercel no está instalada en el proyecto; `npx vercel` la descarga). Si una variable de entorno estaba mal, corregirla y *Redeploy* [11].

**La base (Supabase):**
1. Antes de cualquier `db push`, respaldo (paso 9).
2. Para deshacer una migración: correr su script de `supabase/rollback/` (mismo nombre) contra la base de producción con `psql` y marcarla como revertida: `npx supabase migration repair --status reverted <versión> --remote`. Sin `psql` en este PC, con el del contenedor local (igual que al restaurar):

   ```bash
   docker exec -i supabase_db_Prestamos psql --single-transaction --variable ON_ERROR_STOP=1 \
     --dbname "<cadena de conexión de producción>" < supabase/rollback/<nombre>.sql
   ```

   El archivo entra por la entrada estándar (`-i` y `<`), así que no hace falta copiarlo al contenedor. En local se usa así mismo, sin `--dbname` y con `-U postgres` (ver `Docs/traspaso.md`). **No verificado contra un proyecto alojado** (conexión desde el contenedor a Supabase, versión de `psql`); hacer antes el respaldo del paso 9.
3. Si los datos quedaron mal: restaurar el último respaldo en un proyecto nuevo (arriba) y apuntar Vercel a él.

## 11. Pendientes conocidos para producción

- Límite de intentos del administrador: el ingreso pasa por el servidor, así que Supabase ve las IP de Vercel. El límite por IP de Supabase para ingresar con contraseña es de 150 peticiones cada 5 minutos [8]; con un equipo pequeño alcanza, pero no frena a alguien que pruebe contraseñas de un solo correo. Queda en Propuestas.
- Content-Security-Policy no se agregó (ver `next.config.ts`); sí van X-Frame-Options, X-Content-Type-Options, Referrer-Policy y Permissions-Policy.
- La app todavía no es instalable (R-11, PWA).

## Fuentes

Consultadas el 2026-12-16.

1. Supabase, "Backup and restore using CLI": https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
2. Supabase, "Database Backups" (Free sin respaldos automáticos; exportar con `db dump`): https://supabase.com/docs/guides/platform/backups y https://supabase.com/pricing
3. Supabase, precios (Free: 500 MB, 2 proyectos activos, pausa tras 1 semana inactiva): https://supabase.com/pricing
4. Supabase, "General configuration" (Allow new users to sign up): https://supabase.com/docs/guides/auth/general-configuration
5. Supabase, "Database migrations" (`login`, `link`, `db push`, seed con `--include-seed`): https://supabase.com/docs/guides/deployment/database-migrations
6. Supabase, "API keys" (`sb_publishable_…`, `sb_secret_…`; Settings → API Keys): https://supabase.com/docs/guides/api/api-keys
7. Supabase, "Regions" (`us-east-1`, `sa-east-1`; no se cambia después): https://supabase.com/docs/guides/platform/regions
8. Supabase, "Rate limits": https://supabase.com/docs/guides/auth/rate-limits
9. Vercel, "Instant Rollback" (Hobby: solo al despliegue inmediatamente anterior): https://vercel.com/docs/instant-rollback
10. Vercel CLI, `vercel promote`: https://vercel.com/docs/cli/promote
11. Vercel, "Environment variables" (Production/Preview/Development; solo aplican a despliegues nuevos): https://vercel.com/docs/environment-variables
12. Vercel, plan Hobby y "Git integrations" (uso personal no comercial; repos privados de organizaciones: por confirmar): https://vercel.com/docs/plans/hobby y https://vercel.com/docs/git
13. Vercel, región de las funciones (por defecto `iad1`; Hobby, una sola región): https://vercel.com/docs/functions/configuring-functions/region
14. Vercel, "Deployment Protection" (no confirma si las vistas previas de Hobby vienen protegidas; por eso no se ponen las claves en Preview): https://vercel.com/docs/deployment-protection
15. Vercel, dominios: https://vercel.com/docs/domains/working-with-domains/add-a-domain
16. Vercel, versiones de Node.js (26.x por defecto; 24.x soportada): https://vercel.com/docs/functions/runtimes/node-js/node-js-versions

Ayuda de la CLI de Supabase 3.5.0 (`npx supabase <comando> --help`): `db push`, `db dump`, `link`, `login`, `config push`, `migration list`, `migration repair`. Next.js 16.5.0: `node_modules/next/dist/docs/app/getting-started/route-handlers.md` (rutas con Cache Components), `.../functions/connection.md` y `.../config/next-config-js/headers.md`.
