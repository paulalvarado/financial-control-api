# Entorno y Docker (API)

## Regla de ejecución

La API **solo** se ejecuta dentro de Docker: servidor, migraciones, seeds, pruebas y scripts. En el host solo se usan `git` y la CLI de `docker`.

## Archivo `.env`

Un **único** `.env` en la raíz del repo (en `.gitignore`). No existen archivos de ejemplo ni variantes por entorno. En producción, estas mismas variables se cargan en el panel *Environment* de Dokploy.

| Variable | Ejemplo de valor | Descripción |
|----------|------------------|-------------|
| `NODE_ENV` | `development` / `production` | Entorno |
| `PORT` | `3000` | Puerto interno |
| `APP_URL` | `http://localhost:5173` | Origen permitido en CORS y verificación de `Origin` |
| `API_URL` | `http://localhost:3000` | URL pública de la API (callbacks OAuth) |
| `COOKIE_DOMAIN` | vacío en dev · `.midominio.com` en prod | Dominio de la cookie de sesión |
| `APP_TIMEZONE` | `America/El_Salvador` | Zona para "hoy", cortes de mes y jobs |
| `DATABASE_PATH` | `/data/financial-control.db` | Ruta del archivo SQLite |
| `ADMIN_USERNAME` | `admin` | Usuario del administrador |
| `ADMIN_PASSWORD_HASH` | `'$argon2id$v=19$...'` | Hash Argon2id **entre comillas simples** (la API también acepta el valor sin comillas o con comillas literales, como las deja `docker run --env-file`) |
| `JWT_SECRET` | 64+ caracteres aleatorios | Firma de la sesión |
| `SESSION_DAYS` | `30` | Duración de la sesión |
| `ENCRYPTION_KEY` | 32 bytes en base64 | Cifrado de tokens de Gmail |
| `FIREBASE_PROJECT_ID` | `financial-control-xxxx` | Cuenta de servicio de Firebase |
| `FIREBASE_CLIENT_EMAIL` | `firebase-adminsdk-...@...iam.gserviceaccount.com` | Cuenta de servicio |
| `FIREBASE_PRIVATE_KEY` | `"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"` | Clave privada con `\n` escapados, entre comillas dobles |
| `ALERTS_CRON` | `0 8 * * *` | Hora de alertas diarias |
| `BACKUP_CRON` | `0 3 * * *` | Hora del respaldo |
| `BACKUP_RETENTION_DAYS` | `30` | Días de respaldos a conservar |
| `GOOGLE_CLIENT_ID` | — | OAuth Gmail (fase 5) |
| `GOOGLE_CLIENT_SECRET` | — | OAuth Gmail (fase 5) |
| `GMAIL_SYNC_CRON` | `*/15 * * * *` | Frecuencia de sync (fase 5) |

`src/config/env.ts` valida todo con Zod al arrancar; si falta o es inválida una variable obligatoria, la API no inicia y muestra cuál es.

Generar secretos (dentro del contenedor):

```bash
docker compose run --rm api node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # JWT_SECRET
docker compose run --rm api node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"      # ENCRYPTION_KEY
docker compose run --rm api npm run hash-password -- "contraseña"                                           # ADMIN_PASSWORD_HASH
```

## Dockerfile (multi-etapa)

Base: **`node:24-slim`** (Node 24 LTS, la misma versión mayor que usa la app en la PC).

| Etapa | Base | Uso |
|-------|------|-----|
| `deps` | `node:24-slim` + `python3 make g++` | `npm ci`. `better-sqlite3` 13 no publica binario para esta versión de Node y se **compila** aquí |
| `dev` | `deps` | Desarrollo con `tsx watch` |
| `build` | `deps` | `npm run build` → `dist/` |
| `prod-deps` | `deps` | `npm prune --omit=dev` (dependencias de producción ya compiladas) |
| `prod` | `node:24-slim` | Solo `node_modules` de producción, `dist/` y `drizzle/`; usuario `node`; `HEALTHCHECK` a `/api/v1/health`; `CMD ["node", "dist/server.js"]`. Sin toolchain (~410 MB) |

> El npm de Node 24 instala dependencias con scripts de instalación (compilación nativa). Por eso `package-lock.json` se genera **dentro de Docker** y nunca con el npm del host.

`.dockerignore` excluye `node_modules`, `dist`, `data` y `.env` (las variables entran por `env_file` en desarrollo y por el panel de Dokploy en producción; nunca se copian a la imagen).

## docker-compose.yml (solo desarrollo)

Se usa **Compose Watch** en lugar de montar todo el código: en Windows los bind mounts son lentos y no siempre propagan eventos de cambio; `sync` copia los cambios al contenedor y `tsx watch` reinicia al instante.

```yaml
services:
  api:
    build:
      context: .
      target: dev
    env_file: .env
    ports:
      - "3000:3000"
      - "4983:4983"   # drizzle studio
    volumes:
      - ./data:/data            # SQLite de desarrollo
      - ./drizzle:/app/drizzle  # migraciones generadas vuelven al host
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src
        - action: sync
          path: ./tests
          target: /app/tests
        - action: rebuild
          path: package.json
        - action: rebuild
          path: package-lock.json
```

## Primera puesta en marcha

```bash
docker compose up --build --watch              # construye la imagen y levanta la API (aplica migraciones y datos iniciales)
# El seed corre solo al arrancar (es idempotente); npm run db:seed sigue disponible a mano.
curl http://localhost:3000/api/v1/health       # {"data":{"status":"ok","database":"ok",...}}
```

## Comandos frecuentes

```bash
docker compose up --build --watch              # levantar con recarga
docker compose exec api npm run db:generate    # nueva migración
docker compose exec api npm run db:migrate     # aplicar migraciones
docker compose exec api npm run db:seed        # datos iniciales
docker compose exec api npm test               # pruebas
docker compose exec api npm run typecheck
docker compose logs -f api                     # logs
docker compose down                            # detener
```

Sin la API levantada, un comando suelto necesita el código actual montado (la imagen trae el código del último build):

```bash
docker compose run --rm --no-deps -v ./src:/app/src -v ./tests:/app/tests api npm test
```

### Instalar una dependencia

Compose Watch solo sincroniza del host al contenedor, así que la instalación se hace en un contenedor temporal con el repo montado (y `node_modules` aislado en un volumen anónimo para no ensuciar el host con binarios de Linux):

```bash
docker compose run --rm -v ./:/app -v /app/node_modules api npm install <paquete>
```

Esto actualiza `package.json` y `package-lock.json` en el host; Compose Watch detecta el cambio y reconstruye la imagen.

## Limpieza de almacenamiento

Al terminar periodos de trabajo o tras cambios de dependencias:

```bash
docker compose down --remove-orphans
docker image prune -f          # imágenes huérfanas de rebuilds
docker builder prune -f        # caché de build acumulada
```

## Despliegue en Dokploy

- *Application* desde git, build type **Dockerfile**, *Docker build stage* = `prod`.
- Variables: las de esta tabla con valores de producción (`NODE_ENV=production`, URLs `https://`, `COOKIE_DOMAIN=.<dominio>`).
- **Mount** tipo volumen en `/data` (obligatorio).
- Dominio `api.<dominio>`, puerto `3000`, HTTPS con Let's Encrypt.
- Health check: `GET /api/v1/health`.
