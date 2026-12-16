# 07 · Integración con Gmail (fase 5)

## Objetivo

Detectar gastos hechos con **otras herramientas** (tarjetas, bancos, PayPal, tiendas en línea, apps de transporte o comida, suscripciones) leyendo los correos de confirmación que llegan a Gmail, y **preguntar al administrador si ese gasto realmente lo hizo** antes de registrarlo.

Principio: **el sistema nunca registra un gasto de Gmail por su cuenta**. Solo propone; el usuario aprueba o rechaza.

## Flujo completo

```
Gmail ──(job cada 15 min)──▶ Lectura de correos nuevos de remitentes configurados
                                   │
                                   ▼
                     Reglas de extracción (monto, comercio, fecha)
                                   │
                     ┌─────────────┴──────────────┐
                     ▼                            ▼
          detected_expense (pending)      No coincide ninguna regla → se ignora
                     │
         ¿Posible duplicado de un movimiento manual? → se marca y se pregunta
                     │
                     ▼
     Push: "¿Gastaste $12.50 en Uber hoy?"  [Sí]  [No]
                     │
        ┌────────────┴────────────┐
        ▼                         ▼
   Aprobado: se crea el      Rechazado: queda como
   movimiento (source=gmail)  rejected y no se vuelve
   con categoría/cuenta       a preguntar
   sugeridas (editables)
```

## Conexión con la cuenta de Google

**Opción recomendada: OAuth2 con la Gmail API y alcance `https://www.googleapis.com/auth/gmail.readonly`.**

1. Crear un proyecto en Google Cloud, habilitar **Gmail API** y configurar la pantalla de consentimiento (tipo *External*).
2. Crear credenciales **OAuth client ID** tipo *Web application* con redirect URI `https://api.<dominio>/api/v1/gmail/callback` (y la de localhost para desarrollo).
3. En la app: **Ajustes → Gmail → Conectar** → la API redirige a Google con `access_type=offline` y `prompt=consent`.
4. En el callback la API guarda el **refresh token cifrado** (AES-256-GCM con `ENCRYPTION_KEY`) en `gmail_accounts`.

> ⚠️ **Caducidad de tokens**: mientras la app de Google Cloud esté en estado *Testing*, los refresh tokens **caducan a los 7 días**. Para uso personal, cambiar el estado de publicación a *In production* sin pasar verificación: Google mostrará la pantalla de "app no verificada" (se acepta una vez) y los tokens dejan de caducar. El límite de 100 usuarios no afecta a una app personal.

**Plan B: IMAP con contraseña de aplicación** (requiere verificación en dos pasos en la cuenta de Google). Es más simple de configurar y no caduca, pero da acceso completo al buzón. Solo si la opción OAuth resulta problemática.

## Sincronización

- Job cada 15 minutos (configurable con `GMAIL_SYNC_CRON`).
- Consulta con filtros de Gmail construidos desde las reglas activas, por ejemplo:
  `from:(alertas@banco.com OR service@paypal.com OR noreply@uber.com) newer_than:2d`
- Deduplicación por `gmail_message_id` (único en `detected_expenses`).
- Se guarda `last_sync_at`; en una mejora posterior se puede usar `history.list` con `last_history_id` para lectura incremental.

## Reglas de extracción (`email_rules`)

Cada remitente tiene su regla porque cada correo tiene un formato distinto:

| Campo | Ejemplo |
|-------|---------|
| `from_pattern` | `alertas@banco.com` |
| `subject_pattern` | `Compra aprobada` |
| `amount_regex` | `Monto:\s*(?:USD|\$)\s*([\d.,]+)` |
| `merchant_regex` | `Comercio:\s*(.+)` |
| `default_category_id` | Comida |
| `default_account_id` | Tarjeta X |

Detalles:
- Se usa la parte `text/plain` del correo; si solo hay HTML, se limpia a texto.
- Normalización de montos: soportar `1,234.56` y `1.234,56`.
- Si la moneda detectada difiere de la base, se muestra en la aprobación para confirmar el monto convertido.
- Pantalla para **probar una regla** contra un correo real antes de activarla.
- Mejora futura opcional: extracción asistida por IA para correos sin regla (evaluando privacidad antes).

## Detección de duplicados

Si ya existe un movimiento manual con el **mismo monto** y fecha **±1 día**, el gasto detectado se marca como posible duplicado y la pregunta cambia a: *"¿Este cargo de $12.50 en Uber es el mismo que ya registraste?"*.

## Aprobación en la app

- Pantalla **Por aprobar** con tarjetas apiladas: deslizar a la derecha = aprobar, a la izquierda = rechazar (gesto `drag` de Motion), o botones.
- Antes de aprobar se puede ajustar monto, categoría, cuenta y descripción.
- Aprobar en lote los que estén correctos.
- Desde la notificación (Android/escritorio) los botones **Sí / No** resuelven sin abrir la app.

## Privacidad

- Solo lectura; la API nunca envía, borra ni modifica correos.
- Solo se guardan remitente, asunto, un fragmento corto y los datos extraídos; **no** el cuerpo completo.
- Los correos no se envían a servicios de terceros.
- Desconectar Gmail revoca el token en Google y lo borra de la base.

## Endpoints previstos

| Método | Ruta | Uso |
|--------|------|-----|
| GET | `/api/v1/gmail/connect` | Inicia OAuth |
| GET | `/api/v1/gmail/callback` | Recibe el código y guarda el token |
| DELETE | `/api/v1/gmail` | Desconecta y revoca |
| POST | `/api/v1/gmail/sync` | Sincronización manual |
| GET/POST/PUT/DELETE | `/api/v1/email-rules` | Gestión de reglas |
| POST | `/api/v1/email-rules/:id/test` | Prueba una regla |
| GET | `/api/v1/detected-expenses?status=pending` | Lista por aprobar |
| POST | `/api/v1/detected-expenses/:id/approve` | Aprueba (crea movimiento) |
| POST | `/api/v1/detected-expenses/:id/reject` | Rechaza |
