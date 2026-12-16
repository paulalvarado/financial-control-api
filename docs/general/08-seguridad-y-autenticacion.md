# 08 · Seguridad y autenticación

## Un solo usuario: el administrador

No hay tabla de usuarios ni registro. Las credenciales viven en el `.env` de la API:

| Variable | Contenido |
|----------|-----------|
| `ADMIN_USERNAME` | Nombre de usuario (o correo) para iniciar sesión |
| `ADMIN_PASSWORD_HASH` | Hash **Argon2id** de la contraseña (no la contraseña en texto plano) |

El hash se genera con un script de la API dentro de Docker:

```bash
docker compose run --rm api npm run hash-password -- "mi-contraseña"
```

> ⚠️ Los hashes Argon2 contienen `$`. En el `.env` el valor va entre **comillas simples** para que Docker Compose no intente interpolarlo:
> `ADMIN_PASSWORD_HASH='$argon2id$v=19$m=19456,t=2,p=1$...'`

Para cambiar la contraseña: generar un hash nuevo, reemplazarlo en el `.env` y reiniciar la API.

## Sesión

- `POST /api/v1/auth/login` valida usuario y contraseña (comparación en tiempo constante para el usuario, `argon2.verify` para la contraseña).
- Si es correcto, emite un **JWT firmado** (HS256, `JWT_SECRET`) en una **cookie httpOnly**:
  - `HttpOnly; Secure; SameSite=Lax; Path=/`
  - Duración: 30 días (configurable con `SESSION_DAYS`), renovada de forma deslizante en cada uso.
  - `Domain=.<dominio>` en producción para que la cookie funcione entre `app.` y `api.`.
- El JWT incluye `sv` (versión de sesión guardada en `settings`). "Cerrar sesión en todos los dispositivos" incrementa la versión e invalida todos los tokens.
- `POST /api/v1/auth/logout` borra la cookie. `GET /api/v1/auth/me` indica si hay sesión.

## Protecciones

| Riesgo | Medida |
|--------|--------|
| Fuerza bruta en login | Límite de intentos por IP (p. ej. 5 por 15 min) y retardo progresivo |
| CSRF | Cookie `SameSite=Lax` + la API solo acepta `Content-Type: application/json` en escrituras + verificación del header `Origin` contra `APP_URL` |
| CORS | Solo el origen `APP_URL`, con `credentials: true` |
| XSS | React escapa por defecto; sin `dangerouslySetInnerHTML`; cabeceras de seguridad (`secureHeaders` de Hono) |
| Inyección SQL | Drizzle usa consultas parametrizadas |
| Validación | Zod en todas las entradas; montos enteros positivos, fechas válidas |
| Secretos | Solo en `.env` (fuera de git) y en el panel de variables de Dokploy |
| Tokens de Gmail | Cifrados en la base con AES-256-GCM (`ENCRYPTION_KEY`) |
| Transporte | HTTPS obligatorio en producción (Dokploy + Let's Encrypt) |
| Pérdida de datos | Respaldo diario de SQLite con retención (ver [09 · Entorno y despliegue](09-entorno-y-despliegue.md)) |

## Datos públicos vs secretos

- La configuración web de Firebase (`VITE_FIREBASE_*`) y la clave VAPID pública **son públicas por diseño**: van en el bundle de la app.
- La cuenta de servicio de Firebase, `JWT_SECRET`, `ENCRYPTION_KEY`, credenciales de Google OAuth y el hash del admin **solo** están en la API.
