# Arquitectura y convenciones (API)

## Estructura de carpetas

```
financial-control-api/
├── src/
│   ├── server.ts               # Arranque: migraciones → servidor HTTP → (jobs en fase 3) + cierre ordenado
│   ├── app.ts                  # crearApp({ db, sqlite }): middlewares globales y rutas /api/v1
│   ├── config/
│   │   └── env.ts              # Variables validadas con Zod (falla al arrancar si falta alguna)
│   ├── db/
│   │   ├── client.ts           # abrirBaseDeDatos(): better-sqlite3 + drizzle (WAL, foreign_keys)
│   │   ├── schema/             # Modelos: un archivo por tabla + index.ts (reexporta y define relaciones)
│   │   │   ├── _columnas.ts     # id, created_at, updated_at y helper booleano
│   │   │   ├── accounts.ts  categories.ts  transactions.ts  debts.ts  settings.ts
│   │   │   └── index.ts
│   │   ├── migrate.ts          # aplicarMigraciones(db) desde ./drizzle
│   │   └── seed.ts             # sembrar(db): categorías por defecto y ajustes (idempotente)
│   ├── modules/                # Un directorio por funcionalidad: <modulo>.routes / .service / .schemas
│   │   ├── auth/  health/  settings/                                  fase 1
│   │   ├── accounts/  categories/  transactions/  debts/  dashboard/   fase 2
│   │   ├── recurring/  budgets/  notifications/ (incluye /push)       fase 3
│   │   ├── reports/  backups/                                          fase 4
│   │   └── gmail/ (gmail, email-rules, detected-expenses)              fase 5
│   ├── jobs/
│   │   ├── index.ts            # registrarJobs(db, extras): Croner con APP_TIMEZONE y protect
│   │   ├── alertas.job.ts      # cuotas por vencer, recurrentes y resumen mensual
│   │   └── backup.job.ts       # VACUUM INTO + retención; listar/descargar respaldos
│   ├── middlewares/
│   │   ├── auth.ts             # requerirSesion(db): cookie JWT + versión de sesión + renovación deslizante
│   │   ├── origin-guard.ts     # Anti-CSRF: Origin permitido y escrituras solo en JSON
│   │   ├── rate-limit.ts       # Límite por IP en memoria (login: 5 intentos / 15 min)
│   │   └── error-handler.ts    # Errores → { error: { code, message, details } } y 404 de rutas
│   ├── lib/
│   │   ├── errors.ts           # AppError y atajos: noAutorizado, noEncontrado, conflicto…
│   │   ├── validation.ts       # validar(objetivo, esquema): zValidator con el formato de error del proyecto
│   │   └── logger.ts           # Logs con nivel; JSON por línea en producción
│   └── scripts/                # Comandos de consola (entradas propias en el build)
│       ├── migrate.ts          # npm run db:migrate
│       ├── seed.ts             # npm run db:seed
│       └── hash-password.ts    # npm run hash-password -- "contraseña"
├── drizzle/                    # Migraciones SQL generadas (versionadas en git)
├── tests/                      # Vitest con SQLite en memoria (setup.ts, helpers.ts, *.test.ts)
├── data/                       # SQLite local de desarrollo (en .gitignore)
├── biome.json                  # Lint + formato
├── drizzle.config.ts
├── tsup.config.ts              # Build a dist/ (server + scripts)
├── vitest.config.ts
├── Dockerfile                  # Multi-etapa: deps / dev / build / prod-deps / prod
├── docker-compose.yml          # Solo desarrollo (Compose Watch)
├── .env                        # Único archivo de entorno (en .gitignore)
├── .dockerignore  .gitignore
├── package.json
└── tsconfig.json
```

Otras librerías en `lib/`: `dates.ts` (fechas contables y zona horaria), `schemas.ts` (Zod comunes), `money.ts` (formato), `debt-math.ts` (calendario y proyección de deudas), `google-auth.ts` (token de cuenta de servicio), `fcm.ts` (push HTTP v1), `crypto.ts` (AES-256-GCM), `gmail.ts` (OAuth y Gmail REST) y `email-parse.ts` (extracción de montos de correos). Las que son lógica pura tienen pruebas en `tests/`.

## Documentación del código

Regla del proyecto: **todo el código lleva comentarios en español**.
- Cada archivo empieza con un comentario que explica su responsabilidad.
- Cada función, ruta, modelo, servicio y middleware exportado lleva JSDoc (`/** … */`) con qué hace y, cuando no es obvio, sus parámetros y retorno.
- Los comentarios explican el **porqué** (decisiones, restricciones), no repiten el código.

## Capas

```
HTTP (routes) ──▶ services ──▶ db (Drizzle)
     │                │
  Zod valida      reglas de negocio, transacciones SQL,
  entrada/salida  disparo de notificaciones
```

- **Routes**: sin lógica de negocio. Validan con `zValidator`, llaman al service y responden.
- **Services**: funciones puras de negocio que reciben datos validados. Las operaciones que tocan varias tablas (p. ej. pago de deuda + movimiento) van en `db.transaction()`.
- **Jobs**: llaman a services; nunca contienen SQL directo.

## Jobs programados (Croner)

| Job | Cron por defecto | Qué hace |
|-----|------------------|----------|
| `debt-due` | `ALERTS_CRON` (08:00) | Cuotas próximas a vencer → notificaciones |
| `recurring` | `ALERTS_CRON` (08:00) | Crea movimientos `auto` y avisa los `remind` |
| `monthly-summary` | día 1, 08:00 | Resumen del mes anterior |
| `backup` | `BACKUP_CRON` (03:00) | `VACUUM INTO` + limpieza por retención |
| `gmail-sync` | `GMAIL_SYNC_CRON` (cada 15 min) | Fase 5 |

- Todos usan la zona `APP_TIMEZONE`.
- `protect: true` en Croner para que no se solapen ejecuciones.
- Los jobs deben ser **idempotentes** (si se reinicia el contenedor y corre dos veces, no duplica alertas ni movimientos): se verifica en `notifications`/`budget_alerts` antes de enviar.

## Convenciones de código

- TypeScript estricto (`strict: true`), módulos ESM.
- Archivos en `kebab-case`; sufijos `.routes.ts`, `.service.ts`, `.schemas.ts`, `.job.ts`.
- Variables y funciones en `camelCase`; tipos en `PascalCase`; columnas de BD en `snake_case` (Drizzle mapea a `camelCase`).
- Montos siempre en centavos (`amountCents: number`), nunca `float`. Validar con `z.number().int().positive()`.
- Fechas contables como `string` `YYYY-MM-DD`.
- Nada de `console.log` suelto: usar `logger`.
- Pruebas con **Vitest** sobre SQLite en memoria; se ejecutan dentro del contenedor (`docker compose exec api npm test`).
- Lint/format con **Biome** (rápido, una sola herramienta).

## Scripts de `package.json` (previstos)

| Script | Uso |
|--------|-----|
| `dev` | `tsx watch src/server.ts` |
| `build` | Compila a `dist/` con `tsup` |
| `start` | `node dist/server.js` |
| `db:generate` | `drizzle-kit generate` (crea migración desde el esquema) |
| `db:migrate` | Aplica migraciones pendientes (`src/scripts/migrate.ts`) |
| `db:seed` | Datos iniciales (`src/scripts/seed.ts`) |
| `db:studio` | `drizzle-kit studio --host 0.0.0.0` (explorador de la BD) |
| `hash-password` | Genera el hash Argon2id del admin |
| `test` · `typecheck` · `lint` · `format` | Calidad (Vitest, tsc, Biome) |

## Seguridad implementada (fase 1)

| Pieza | Detalle |
|-------|---------|
| Login | Usuario comparado en tiempo constante; Argon2id siempre se ejecuta (mismo tiempo de respuesta con usuario incorrecto) |
| Sesión | JWT HS256 en cookie `fc_session` httpOnly, SameSite=Lax, Secure en producción; 30 días, se reemite si tiene más de 1 día |
| Cerrar todas | `logout-all` incrementa `settings.session_version` → todos los JWT anteriores dejan de valer |
| Fuerza bruta | 5 intentos por IP cada 15 min (429 + `Retry-After`); un login correcto reinicia el contador |
| CSRF | Cookie Lax + `origin-guard` (Origin debe ser APP_URL/API_URL; escrituras solo `application/json`) |
| Cabeceras | `secureHeaders()` de Hono; CORS solo para APP_URL con credenciales |
