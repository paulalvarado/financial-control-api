# Endpoints de la API

Base: `/api/v1`. Todas las rutas requieren sesión salvo las marcadas con 🔓.

## Convenciones

- JSON en petición y respuesta; escrituras exigen `Content-Type: application/json`.
- Montos en **centavos enteros** (`amountCents`), fechas `YYYY-MM-DD`, instantes ISO 8601 UTC.
- Propiedades en `camelCase`.
- Lista paginada de movimientos: `?limit=30&cursor=<fecha_id>` → `{ "data": { "items": [...], "nextCursor": "2026-11-05_12" | null } }`.
- Objeto único: `{ "data": {...} }`.
- Errores:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "El monto debe ser mayor a 0", "details": { "amountCents": "..." } } }
  ```
  | HTTP | `code` |
  |------|--------|
  | 400 | `VALIDATION_ERROR` |
  | 401 | `UNAUTHORIZED` |
  | 404 | `NOT_FOUND` |
  | 409 | `CONFLICT` |
  | 429 | `TOO_MANY_REQUESTS` |
  | 500 | `INTERNAL_ERROR` |

## Sistema y autenticación
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET 🔓 | `/health` | Estado de la API y de la BD |
| POST 🔓 | `/auth/login` | `{ username, password }` → cookie de sesión |
| POST | `/auth/logout` | Borra la cookie |
| POST | `/auth/logout-all` | Invalida todas las sesiones |
| GET | `/auth/me` | `{ username }` si la sesión es válida |

## Dashboard
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/dashboard?month=2026-11` | Patrimonio, efectivo (`cashCents`), ingresos por confirmar (`incomeToConfirm`: ingresos en su ventana `nextDate − earlyDays ≤ hoy`), totales del mes (`incomeCents` por mes contable, `expenseCents`, `openingFundsCents` incluidos en los ingresos, `carriedOverCents` que pasan al mes siguiente), próximos pagos, deuda total, presupuestos en riesgo, pendientes de aprobar, deseo principal (`wishes`), últimos movimientos |

## Cuentas
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/accounts` | Lista con `balanceCents` calculado (`?archived=true` incluye archivadas) |
| POST | `/accounts` | Crear |
| GET | `/accounts/:id` | Detalle con saldo |
| PATCH | `/accounts/:id` | Editar / archivar |
| DELETE | `/accounts/:id` | Solo si no tiene movimientos (si tiene → 409, archivar) |
| POST | `/accounts/:id/adjust` | `{ realBalanceCents }` → crea movimiento de ajuste |

## Categorías
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/categories?kind=expense` | Lista |
| POST | `/categories` | Crear |
| PATCH | `/categories/:id` | Editar / archivar |
| DELETE | `/categories/:id` | Solo sin movimientos; `?reassignTo=<id>` para mover los existentes |

## Movimientos
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/transactions` | Filtros: `type`, `accountId`, `categoryId`, `from`, `to`, `q`, `source`; paginado |
| POST | `/transactions` | Crear ingreso, gasto o transferencia. `budgetMonth` opcional en ingresos (mes siguiente o null); si se omite, se asigna según `opening_funds` |
| GET | `/transactions/:id` | Detalle |
| PATCH | `/transactions/:id` | Editar |
| DELETE | `/transactions/:id` | Borrado lógico |
| POST | `/transactions/:id/restore` | Deshacer borrado |
| GET | `/transactions/suggest-category?q=uber` | Categoría sugerida por historial |
| GET | `/transactions/opening-funds?month=2026-12` | Fondos iniciales: ingresos del mes anterior (sin ajustes) con `counts`, `totalCents` de los que cuentan para `month` y `lastDays` del ajuste |
| PATCH | `/transactions/:id/budget-month` | `{ budgetMonth: 'YYYY-MM' \| null }` cambia solo el mes contable de un ingreso (también cobros de deudas). Solo el mes siguiente al de la fecha |
| POST | `/transactions/cash` | Retiro o depósito de efectivo `{ fromAccountId, toAccountId, amountCents, feeCents?, date, notes? }` → `{ transfer, fee }`. Una de las cuentas debe ser `cash`; la comisión va a "Comisiones bancarias" en la cuenta que no es de efectivo |

## Deudas
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/debts?status=active&direction=i_owe` | Lista con saldo pendiente y próxima fecha |
| POST | `/debts` | Crear (nueva o existente: incluye `balanceAtTrackingStartCents`, `installmentsPaidBefore`) |
| GET | `/debts/:id` | Detalle con pagos y proyección |
| PATCH | `/debts/:id` | Editar |
| DELETE | `/debts/:id` | Borrado lógico |
| POST | `/debts/:id/payments` | Registrar pago (crea movimiento) `{ date, amountCents, principalCents?, interestCents?, feesCents?, accountId }` |
| DELETE | `/debts/:id/payments/:paymentId` | Anular pago y su movimiento |
| GET | `/debts/:id/simulate?extraCents=5000` | Proyección con abono extra mensual |

## Deseos (fase 6)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/wishes?status=active` | Lista con `savedCents`, `remainingCents`, `percentSaved` |
| GET | `/wishes/capacity` | `{ basis, months[], averageIncomeCents, averageExpenseCents, freeCents, suggestedPercent, suggestedMonthlyCents }` |
| GET | `/wishes/savings` | Cuenta de ahorro `{ account: { id, name, type, balanceCents } \| null, reservedCents, freeCents }` (apartado = aportes de deseos activos) |
| PUT | `/wishes/savings` | Elegir o quitar la cuenta de ahorro `{ accountId \| null }` (400 si es tarjeta de crédito, 409 si está archivada) |
| POST | `/wishes` | Crear `{ name, priceCents, categoryId?, priority?, annualInterestRateBp?, targetDate?, url?, notes? }` |
| GET | `/wishes/:id` | Detalle con `contributions[]` (cada uno con `transactionId`, `fromAccountId`, `fromAccountName`) |
| PATCH | `/wishes/:id` | Editar; `status` solo `active`/`cancelled` (409 si ya fue comprado) |
| DELETE | `/wishes/:id` | Elimina con sus aportes (las transferencias a la cuenta de ahorro se conservan) |
| GET | `/wishes/:id/plan?monthlyCents=` | Plan por frecuencia: `options[] { frequency, perPeriodCents, cash, installments, target }` y `recommendation { kind, frequency, interestAvoidedCents }`. Sin `monthlyCents` usa el sugerido |
| POST | `/wishes/:id/contributions` | Apartar `{ amountCents, date?, notes?, fromAccountId? }` (solo deseos activos). Con `fromAccountId` distinta de la cuenta de ahorro crea la transferencia hacia ella; 400 si no hay cuenta de ahorro |
| DELETE | `/wishes/:id/contributions/:contributionId` | Quitar un aporte y anular su transferencia |
| POST | `/wishes/:id/purchase` | `{ mode: 'none' }` · `{ mode: 'cash', accountId, categoryId?, amountCents? }` · `{ mode: 'installments', frequency, installments, installmentCents, annualInterestRateBp?, downPaymentCents?, accountId?, categoryId?, counterparty? }` |

## Recurrentes (fase 3)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET · POST | `/recurring` | Listar / crear. `frequency`: `weekly` · `biweekly` · `semimonthly` (15 y fin de mes; `nextDate` se ajusta al 15 o fin de mes) · `monthly` · `yearly`. `earlyDays` (0–15): días antes en que puede llegar |
| PATCH · DELETE | `/recurring/:id` | Editar / eliminar |
| POST | `/recurring/:id/register` | Registrar (confirmar) la ocurrencia actual `{ amountCents?, date?, accountId? }`. Sin `date`: hoy si es antes de `nextDate` (llegó antes), si no `nextDate`. La regla avanza a su siguiente fecha programada |
| POST | `/recurring/:id/skip` | Saltar la ocurrencia actual |

## Presupuestos (fase 3)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/budgets?month=2026-11` | Presupuestos con gastado y porcentaje |
| POST | `/budgets` | Crear |
| PATCH · DELETE | `/budgets/:id` | Editar / eliminar |

## Reportes (fase 4)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/reports/by-category?from&to&kind=expense` | `{ totalCents, items[] }` (subcategorías sumadas a su madre) |
| GET | `/reports/monthly?months=12` | Ingresos vs gastos por mes |
| GET | `/reports/debt-evolution?months=12` | Deuda total por mes |
| GET | `/reports/export.csv?from&to` | Exportación CSV |

## Push y notificaciones (fase 3)
| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/push/devices` | `{ token, label }` registrar/actualizar dispositivo |
| GET | `/push/devices` | Dispositivos registrados |
| DELETE | `/push/devices/:id` | Revocar |
| POST | `/push/test` | Enviar notificación de prueba |
| GET | `/push/status` | `{ configured }`: si la API tiene la cuenta de servicio de Firebase |
| GET | `/notifications?unread=true` | `{ items, unreadCount }` (máx. 50) |
| POST | `/notifications/:id/read` · `/notifications/read-all` | Marcar como leídas |

## Ajustes
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/settings` | Todas las preferencias |
| PATCH | `/settings` | `{ debtReminderDays?, quietHours?, notificationTypes?, openingFunds?: { lastDays: 1–15 \| null } }` |

## Respaldos (fase 4)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/backups` | Respaldos disponibles `{ name, date, sizeBytes }` |
| POST | `/backups` | Crea (o reemplaza) el respaldo de hoy |
| GET | `/backups/:nombre` | Descarga el `.db` (nombre validado contra el patrón) |

## Jobs
| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/jobs/daily` | Ejecuta ahora las alertas diarias (cuotas, recurrentes, resumen) |

## Gmail (fase 5)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/gmail/status` | `{ configured, connected, email, lastSyncAt, pendingCount }` |
| GET | `/gmail/connect-url` | URL de consentimiento de Google (con `state` firmado, 10 min) |
| GET | `/gmail/callback` | Google vuelve aquí; guarda el token cifrado y redirige a `APP_URL/ajustes/gmail?gmail=…` |
| POST | `/gmail/sync` | Sincroniza ahora → `{ checked, detected }` |
| DELETE | `/gmail` | Desconecta (revoca y borra el token) |
| GET · POST | `/email-rules` | Reglas por remitente |
| PATCH · DELETE | `/email-rules/:id` | Editar / eliminar |
| POST | `/email-rules/test` | `{ amountRegex, merchantRegex?, subject?, text }` → `{ matched, amountCents, merchant }` |
| GET | `/detected-expenses?status=pending` | Gastos detectados |
| POST | `/detected-expenses/:id/approve` | `{ amountCents?, categoryId?, accountId?, date?, description? }` → crea el movimiento (origen `gmail`) |
| POST | `/detected-expenses/:id/reject` | Descarta |
| POST | `/detected-expenses/approve-all` | Aprueba los que tienen categoría y cuenta sugeridas y no parecen duplicados |
