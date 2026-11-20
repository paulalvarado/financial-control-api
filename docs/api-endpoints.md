# Endpoints de la API

Base: `/api/v1`. Todas las rutas requieren sesión salvo las marcadas con 🔓.

## Convenciones

- JSON en petición y respuesta; escrituras exigen `Content-Type: application/json`.
- Montos en **centavos enteros** (`amountCents`), fechas `YYYY-MM-DD`, instantes ISO 8601 UTC.
- Propiedades en `camelCase`.
- Listas paginadas por cursor: `?limit=50&cursor=<id>` → `{ "data": [...], "nextCursor": "123" | null }`.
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
| GET | `/dashboard?month=2026-11` | Patrimonio, totales del mes, próximos pagos, deuda total, presupuestos en riesgo, pendientes de aprobar, últimos movimientos |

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
| POST | `/transactions` | Crear ingreso, gasto o transferencia |
| GET | `/transactions/:id` | Detalle |
| PATCH | `/transactions/:id` | Editar |
| DELETE | `/transactions/:id` | Borrado lógico |
| POST | `/transactions/:id/restore` | Deshacer borrado |
| GET | `/transactions/suggest-category?q=uber` | Categoría sugerida por historial |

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

## Recurrentes (fase 3)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET · POST | `/recurring` | Listar / crear |
| PATCH · DELETE | `/recurring/:id` | Editar / eliminar |
| POST | `/recurring/:id/register` | Registrar la ocurrencia actual como movimiento |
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
| GET | `/reports/by-category?from&to&kind=expense` | Totales por categoría |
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
| GET | `/notifications?unread=true` | Historial / centro de notificaciones |
| POST | `/notifications/:id/read` · `/notifications/read-all` | Marcar como leídas |

## Ajustes
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/settings` | Todas las preferencias |
| PATCH | `/settings` | Actualizar preferencias (moneda, alertas, silencio, etc.) |

## Gmail (fase 5)
Ver [docs/07-integracion-gmail.md](../../docs/07-integracion-gmail.md#endpoints-previstos).
