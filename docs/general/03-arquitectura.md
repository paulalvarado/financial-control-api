# 03 · Arquitectura

## Vista general

```
┌──────────────────────────────┐          HTTPS (JSON)          ┌───────────────────────────────────┐
│  financial-control-app (PWA) │  ───────────────────────────▶  │  financial-control-api (Docker)    │
│  React + Vite + Motion       │  ◀───────────────────────────  │  Hono + Drizzle                    │
│  Service Worker (caché+FCM)  │      cookie de sesión          │  ┌─────────────┐  ┌──────────────┐ │
└──────────────┬───────────────┘                                │  │ SQLite (WAL)│  │ Jobs (Croner)│ │
               │ token FCM                                      │  │  /data/*.db │  │ alertas,     │ │
               ▼                                                │  └─────────────┘  │ gmail, backup│ │
┌──────────────────────────────┐   firebase-admin (envío)       │                   └──────────────┘ │
│  Firebase Cloud Messaging    │  ◀──────────────────────────── │                                    │
└──────────────────────────────┘                                └───────────────┬───────────────────┘
                                                                                │ OAuth2 (solo lectura)
                                                                                ▼
                                                                ┌───────────────────────────────────┐
                                                                │  Gmail API (fase 5)                │
                                                                └───────────────────────────────────┘
```

## Componentes

### App (PWA)
- SPA en React servida como archivos estáticos.
- Habla con la API por `fetch` con `credentials: 'include'` (cookie de sesión httpOnly).
- Service worker único: precache de la app (Workbox) + recepción de mensajes de Firebase en segundo plano.
- TanStack Query cachea las respuestas y las persiste en IndexedDB para consultar datos sin conexión.

### API
- Un solo proceso Node con Hono que expone una API REST bajo `/api/v1`.
- Capas: `routes` (HTTP) → `services` (reglas de negocio) → `db` (Drizzle).
- **Jobs programados en el mismo proceso** (Croner): alertas de vencimientos, presupuestos, generación de recurrentes, sincronización de Gmail y respaldo de la base.
- SQLite en un volumen persistente (`/data`). Las migraciones se aplican al arrancar el contenedor.

### Servicios externos
- **Firebase Cloud Messaging**: entrega de notificaciones push a los dispositivos registrados.
- **Gmail API** (fase 5): lectura de correos de gastos con OAuth2 y alcance `gmail.readonly`.

## Flujos principales

### 1. Registrar un gasto
1. El usuario toca el botón flotante **+** → hoja inferior animada con el formulario.
2. `POST /api/v1/transactions` con monto en centavos, cuenta, categoría y fecha.
3. La API valida y guarda el movimiento. Los saldos no se almacenan: se calculan desde los movimientos (con SQLite y un solo usuario es instantáneo y evita descuadres).
4. La app invalida las queries de dashboard, cuentas y movimientos; el saldo se anima al nuevo valor.
5. Si el gasto cruza un umbral de presupuesto, la API encola una alerta push.

### 2. Alertas programadas
1. Cada mañana un job revisa deudas y recurrentes con vencimiento próximo.
2. Por cada alerta, se crea un registro en `notifications` y se envía a todos los dispositivos activos vía FCM.
3. Los tokens inválidos que devuelve FCM se desactivan automáticamente.

### 3. Gasto detectado en Gmail (fase 5)
1. Job cada N minutos consulta correos nuevos de remitentes configurados.
2. Las reglas de extracción obtienen monto, comercio y fecha → se guarda un `detected_expense` en estado `pending`.
3. Push: *"¿Gastaste $12.50 en Uber hoy?"* con acciones **Sí** / **No**.
4. Al aprobar se crea el movimiento (se puede ajustar categoría y cuenta); al rechazar queda marcado y no se vuelve a preguntar.

## Comunicación y dominios

- Producción: `app.<dominio>` (app) y `api.<dominio>` (API), mismo dominio base → la cookie de sesión es *same-site* y funciona con `SameSite=Lax`.
- Desarrollo: Vite hace proxy de `/api` hacia la API en Docker (`http://localhost:3000`), evitando problemas de CORS y cookies.
- CORS en la API restringido al origen definido en `APP_URL`, con `credentials: true`.

## Formato de la API

- JSON, rutas en inglés y en plural (`/transactions`, `/debts`).
- Montos siempre como **enteros en centavos** (`amount: 1250` = 12.50).
- Fechas en ISO 8601 (`2026-11-20` para fechas, `2026-11-20T15:30:00Z` para instantes).
- Errores con forma uniforme: `{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details": {...} } }`.
- El contrato detallado vive en [financial-control-api/docs/api-endpoints.md](../api-endpoints.md).
