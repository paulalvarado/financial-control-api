# 06 · Notificaciones push (Firebase Cloud Messaging)

## Piezas

| Lado | Pieza | Uso |
|------|-------|-----|
| Firebase | Proyecto con app web registrada | Configuración web pública + clave VAPID |
| Firebase | Cuenta de servicio | Credenciales para `firebase-admin` en la API |
| App | `firebase/messaging` | Pedir permiso, obtener token, mensajes en primer plano |
| App | Service worker propio | Mensajes en segundo plano y clic en notificación |
| API | `firebase-admin` | Envío a todos los tokens activos |
| API | Jobs (Croner) | Disparan alertas programadas |

## Flujo de registro del dispositivo
1. En **Ajustes → Notificaciones** el usuario toca "Activar en este dispositivo" (el permiso **solo** se pide tras un gesto del usuario, nunca al cargar).
2. La app obtiene el token con `getToken(messaging, { vapidKey, serviceWorkerRegistration })` usando el SW de la PWA.
3. `POST /api/v1/push/devices` guarda el token (si ya existe, actualiza `last_seen_at`).
4. En cada apertura de la app se refresca el token y `last_seen_at`.
5. Al enviar, si FCM responde `registration-token-not-registered` o `invalid-registration-token`, el dispositivo se marca inactivo.

## Service worker único

La PWA y Firebase deben compartir **un solo service worker** (si se registran dos con el mismo alcance, uno reemplaza al otro). Se usa `vite-plugin-pwa` con estrategia `injectManifest`: el SW propio incluye el precache de Workbox y atiende el evento `push` directamente (sin el SDK de Firebase en el SW, ver D-025). Detalle en [la doc de PWA de la app](https://github.com/paulalvarado/financial-control-app/blob/main/docs/pwa-y-notificaciones.md).

## Tipos de alerta

| Tipo | Disparador | Ejemplo | Acción al tocar |
|------|-----------|---------|-----------------|
| `debt_due` | Job diario: cuota a N días (por defecto 3 y el mismo día) | "Mañana vence la cuota del Préstamo auto: $185.00" | Abre la deuda con "Registrar pago" |
| `recurring_due` | Job diario: recurrente en modo `remind` | "Hoy toca pagar Internet ($35.00)" | Abre el alta precargada |
| `recurring_created` | Job diario: recurrente `auto` creado | "Se registró tu salario: $1,200.00" | Abre el movimiento |
| `budget_threshold` | Al guardar un gasto que cruza un umbral | "Llevas 80 % del presupuesto de Comida" | Abre presupuestos |
| `detected_expense` | Sync de Gmail (fase 5) | "¿Gastaste $12.50 en Uber hoy?" + botones Sí / No | Abre la aprobación |
| `monthly_summary` | Día 1 de cada mes | "Noviembre: ingresaste $X, gastaste $Y" | Abre reportes |
| `weekly_digest` (opcional) | Domingo | Resumen de la semana | Dashboard |

Cada tipo se puede activar/desactivar en Ajustes. Hay una **franja de silencio** configurable (p. ej. 22:00–07:00): las alertas programadas se envían a la hora configurada del resumen.

## Formato del mensaje

Se envían mensajes **solo con `data`** (sin bloque `notification`). Si el mensaje trae `notification`, el SDK de Firebase la muestra por su cuenta y no permite personalizar acciones; con `data` el service worker construye siempre la notificación y el comportamiento es el mismo para todos los tipos.

```json
{
  "data": {
    "type": "debt_due",
    "title": "Cuota por vencer",
    "body": "Mañana vence Préstamo auto: $185.00",
    "url": "/debts/4",
    "notificationId": "128"
  },
  "webpush": { "headers": { "Urgency": "high", "TTL": "86400" } }
}
```

- Con la app abierta o cerrada, el evento `push` del SW llama a `self.registration.showNotification(title, { body, icon, badge, tag, data })`. El `tag` usa `type + entityId` para reemplazar avisos repetidos en lugar de apilarlos.
- Para `detected_expense` se agregan acciones `[{ action: 'approve', title: 'Sí' }, { action: 'reject', title: 'No' }]`; al tocar una acción, el SW llama a la API (`fetch` con `credentials: 'include'`) y muestra una confirmación.
- `notificationclick` enfoca una ventana abierta de la app o abre una nueva en `data.url`.
- Además el SW envía `PUSH_RECIBIDO` a las ventanas abiertas; `PushListener` invalida las queries afectadas (`notifications`, `dashboard` y, si es un gasto detectado, `detected-expenses`).

## Consideraciones de plataforma

- **iOS/iPadOS**: el push web solo funciona si la PWA está **instalada en la pantalla de inicio** (Safari 16.4+). Los botones de acción en la notificación no se muestran en iOS → al tocar, se abre la pantalla de aprobación.
- **Android/Chrome y escritorio**: soporte completo, incluidas acciones.
- Todas las notificaciones quedan en `notifications` para verlas dentro de la app (centro de notificaciones), aunque el push no llegue.
