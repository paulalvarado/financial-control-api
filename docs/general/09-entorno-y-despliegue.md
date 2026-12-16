# 09 · Entorno y despliegue

## Variables de entorno: un solo `.env` por repositorio

- Cada repositorio tiene **un único archivo `.env`** en su raíz. No hay archivos de ejemplo, plantillas ni variantes por entorno.
- El `.env` **nunca se sube a git** (está en el `.gitignore` de cada repo).
- En producción no se crea otro archivo: las **mismas variables** se cargan en el panel *Environment* de Dokploy, cambiando solo los valores que difieren (URLs, `NODE_ENV`).
- La lista de variables de cada repo y su significado está documentada en:
  - API → [financial-control-api/docs/entorno-docker.md](../entorno-docker.md)
  - App → [financial-control-app/docs/desarrollo.md](https://github.com/paulalvarado/financial-control-app/blob/main/docs/desarrollo.md)

## Desarrollo local

| Proyecto | Cómo corre | Puerto |
|----------|-----------|--------|
| API | `docker compose up` dentro de `financial-control-api/` (código montado, recarga con `tsx watch`, SQLite en `./data`) | `3000` |
| App | `npm run dev` dentro de `financial-control-app/` con el Node/npm de la PC | `5173` |

- La app en desarrollo hace proxy de `/api` → `http://localhost:3000`, así la cookie de sesión y las peticiones funcionan sin CORS.
- `localhost` es contexto seguro: el service worker y las notificaciones push funcionan en desarrollo.
- Las migraciones, el hash de contraseña y cualquier comando de la API se ejecutan **dentro del contenedor** (`docker compose exec api ...`).

## Producción en Dokploy

### Configuración actual (desde 2026-11-20)

| Pieza | Valor |
|-------|-------|
| Proyecto | **FINANCIAL CONTROL** en Dokploy (VPS propio), entorno `production` |
| API | App `API` → repo `paulalvarado/financial-control-api`, rama `main`, Dockerfile target `prod`, volumen `financial_control_data` en `/data` |
| App | App `APP` → repo `paulalvarado/financial-control-app`, rama `main`, Dockerfile target `prod`, build args `VITE_*` |
| Proveedor Git | GitHub App de Dokploy |
| Auto-deploy | Sí: cada `git push` a `main` vuelve a desplegar |
| Dominios | `https://finanzas-app.paulperez.dev` (puerto 80) · `https://finanzas-api.paulperez.dev` (puerto 3000), Let's Encrypt |
| DNS | Cloudflare, registros A con proxy hacia el servidor; SSL de la zona en modo *Full* |
| Cookie de sesión | Sin `COOKIE_DOMAIN` (host-only en la API); app y API son *same-site* (`paulperez.dev`), así que `SameSite=Lax` funciona |

Las variables de la API se cargaron desde el `.env` local cambiando solo `NODE_ENV`, `APP_URL`, `API_URL`, `COOKIE_DOMAIN` y `DATABASE_PATH`, con un script que no imprime los secretos.

### Esquema general

Dos aplicaciones dentro de un mismo proyecto de Dokploy:

### `financial-control-api`
- Tipo: *Application* desde el repositorio git, build con **Dockerfile** (target `prod`).
- Variables: las del `.env` de la API en el panel *Environment*.
- **Volumen persistente** montado en `/data` (base SQLite y respaldos). Sin este volumen se pierden los datos en cada despliegue.
- Dominio: `finanzas-api.paulperez.dev` con HTTPS (Let's Encrypt), puerto interno `3000`.
- Al arrancar: aplica migraciones pendientes y luego levanta el servidor.
- Health check: `GET /api/v1/health`.

### `financial-control-app`
- Tipo: *Application* desde el repositorio git, build con **Dockerfile** multi-etapa (build con Node → archivos estáticos servidos por `nginx:alpine`).
- Las variables `VITE_*` se pasan como **build arguments** (Vite las incrusta en el build).
- Dominio: `finanzas-app.paulperez.dev` con HTTPS.
- nginx: *fallback* de SPA a `index.html`; `Cache-Control: no-cache` para `index.html`, `sw.js` y `manifest.webmanifest`; caché larga (`immutable`) para `/assets/*`.

## Respaldos

- Job diario (`BACKUP_CRON`, por defecto 03:00) ejecuta `VACUUM INTO '/data/backups/financial-control-YYYY-MM-DD.db'`.
- Retención configurable (`BACKUP_RETENTION_DAYS`, por defecto 30).
- Recomendado: copia fuera del servidor (respaldo de volúmenes de Dokploy hacia S3 o similar).
- Restaurar: detener la API, reemplazar `/data/financial-control.db` por el respaldo y arrancar.

## Checklist de primer despliegue
- [ ] Dominio y registros DNS `app.` y `api.` apuntando al servidor de Dokploy.
- [ ] Proyecto de Firebase creado, app web registrada, clave VAPID y cuenta de servicio.
- [ ] Variables de la API cargadas en Dokploy (incluye `COOKIE_DOMAIN=.<dominio>`).
- [ ] Volumen `/data` montado en la API.
- [ ] Build args `VITE_*` cargados en la app.
- [ ] Login correcto, instalar PWA en el teléfono, activar notificaciones y enviar una prueba.
