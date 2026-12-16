# 04 · Modelo de datos

Base de datos **SQLite** gestionada con **Drizzle ORM**. El esquema TypeScript (`financial-control-api/src/db/schema/`) es la fuente de verdad; las migraciones se generan con `drizzle-kit` (ver [base de datos de la API](../base-de-datos.md)).

## Reglas generales

| Regla | Detalle |
|-------|---------|
| Dinero | **Enteros en centavos** (`amount_cents INTEGER`). Nunca `REAL`/float. 12.50 → `1250` |
| Signo | Los montos se guardan **positivos**; el `type` del movimiento define si suma o resta |
| Moneda | Una moneda base configurable (`settings.base_currency`, p. ej. `USD`) |
| Tasas | En **puntos básicos** (`INTEGER`): 18.5 % anual → `1850` |
| Fechas | `TEXT` `YYYY-MM-DD` para fechas contables; `TEXT` ISO 8601 UTC para instantes (`created_at`) |
| Zona horaria | `APP_TIMEZONE` en `.env`; "hoy" y los cortes de mes se calculan en esa zona |
| IDs | `INTEGER PRIMARY KEY AUTOINCREMENT` |
| Borrado | Lógico en `transactions` y `debts` (`deleted_at`); físico en el resto |
| Auditoría | `created_at` y `updated_at` en todas las tablas |
| Nombres | Tablas y columnas en inglés, `snake_case`, tablas en plural |

## Diagrama de relaciones

```
accounts ──< transactions >── categories
   │             │  │
   │             │  └── recurring_rules ──> categories, accounts
   │             └──── detected_expenses ──> email_rules
   │
   └──< debts ──< debt_payments ──> transactions

budgets ──> categories            budget_alerts ──> budgets
wishes ──< wish_contributions      wishes ──> categories, transactions, debts
push_devices                      notifications
gmail_accounts                    settings (clave/valor)
```

## Tablas

### `accounts` — dónde está el dinero
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| name | text | "Banco X", "Efectivo" |
| type | text | `cash` · `bank` · `credit_card` · `wallet` · `savings` |
| initial_balance_cents | integer | Saldo al empezar a usar la app |
| credit_limit_cents | integer null | Solo para `credit_card` |
| color, icon | text | Presentación |
| include_in_total | integer (bool) | Si suma al patrimonio del dashboard |
| archived | integer (bool) | Oculta sin borrar historial |
| sort_order | integer | |

Saldo actual = `initial_balance_cents` + ingresos − gastos ± transferencias de esa cuenta. En tarjetas de crédito el saldo negativo representa lo adeudado.

### `categories`
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| name | text | |
| kind | text | `income` · `expense` |
| parent_id | integer null | Subcategorías opcionales (un nivel) |
| color, icon | text | |
| archived | integer (bool) | |

Se precargan categorías comunes con un *seed* (Comida, Transporte, Servicios, Salud, Entretenimiento, Suscripciones, Salario, etc.).

### `transactions` — movimientos
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| type | text | `income` · `expense` · `transfer` |
| amount_cents | integer | > 0 |
| account_id | integer FK | Cuenta origen (o única) |
| to_account_id | integer FK null | Solo en `transfer` |
| category_id | integer FK null | Obligatoria en `income`/`expense` |
| date | text | Fecha contable |
| budget_month | text null | Solo ingresos: mes `YYYY-MM` al que corresponde si no es el de `date` (**fondos iniciales**: el salario del 30 de noviembre que financia diciembre). Solo puede ser el mes siguiente; null = el mes de la fecha. No afecta saldos |
| description | text | Comercio o concepto |
| notes | text null | |
| source | text | `manual` · `recurring` · `debt_payment` · `gmail` |
| recurring_rule_id | integer FK null | |
| deleted_at | text null | Borrado lógico |

Índices: `(date)`, `(account_id, date)`, `(category_id, date)`.

### `debts` — deudas (nuevas o ya iniciadas)
Pensada para registrar tanto una deuda que nace hoy como una que **empezó hace meses o años** y de la que ya se pagó una parte.

| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| name | text | "Préstamo auto", "Tarjeta X a cuotas" |
| counterparty | text | Banco o persona |
| direction | text | `i_owe` (yo debo) · `owed_to_me` (me deben) |
| type | text | `loan` · `credit_card` · `personal` · `mortgage` · `other` |
| original_amount_cents | integer | Monto original del préstamo |
| original_start_date | text | Fecha en que se contrajo realmente |
| tracking_start_date | text | Fecha desde la que se lleva en la app |
| balance_at_tracking_start_cents | integer | Saldo pendiente a esa fecha (= original si es nueva) |
| annual_interest_rate_bp | integer null | Tasa anual en puntos básicos |
| installment_cents | integer null | Cuota pactada |
| frequency | text | `weekly` · `biweekly` (cada 14 días) · `semimonthly` (quincenal: 15 y fin de mes) · `monthly` · `single` |
| due_day | integer null | Día de pago (1–31) para mensuales |
| total_installments | integer null | Plazo total en cuotas |
| installments_paid_before | integer | Cuotas pagadas antes de registrarla (0 si es nueva) |
| default_account_id | integer FK null | Cuenta habitual de pago |
| status | text | `active` · `paid` · `cancelled` |
| notes | text null | |
| deleted_at | text null | |

Saldo pendiente = `balance_at_tracking_start_cents` − Σ `debt_payments.principal_cents`.

### `debt_payments`
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| debt_id | integer FK | |
| transaction_id | integer FK null | Movimiento de gasto (o ingreso si `owed_to_me`) generado |
| date | text | |
| amount_cents | integer | Total pagado |
| principal_cents | integer | Abono a capital |
| interest_cents | integer | Intereses |
| fees_cents | integer | Comisiones/seguros |

Si el usuario no conoce el desglose, todo el monto va a `principal_cents`.

### `recurring_rules` — ingresos y gastos fijos
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| name | text | "Salario", "Netflix", "Internet" |
| type | text | `income` · `expense` |
| amount_cents | integer | Monto estimado |
| account_id, category_id | integer FK | |
| frequency | text | `weekly` · `biweekly` (cada 14 días) · `semimonthly` (quincenal: 15 y fin de mes) · `monthly` · `yearly` |
| day_of_month | integer null | |
| next_date | text | Próxima ocurrencia |
| mode | text | `remind` (solo avisa) · `auto` (crea el movimiento) |
| early_days | integer | Días antes de `next_date` en que puede llegar (0–15; el salario del 15 que cae el 13). Desde ese día se pide confirmarlo |
| active | integer (bool) | |

### `budgets` y `budget_alerts`
| `budgets` | Tipo | Notas |
|-----------|------|-------|
| id | integer PK | |
| category_id | integer FK | Una categoría de gasto |
| amount_cents | integer | Límite mensual |
| thresholds | text | Porcentajes de alerta, p. ej. `"80,100"` |
| active | integer (bool) | |

`budget_alerts` (`budget_id`, `period` `YYYY-MM`, `threshold`, `sent_at`) evita repetir la misma alerta en el mismo mes.

### `push_devices`
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| fcm_token | text unique | |
| label | text | "iPhone", "Laptop" (derivado del user agent) |
| last_seen_at | text | |
| active | integer (bool) | Se desactiva si FCM reporta token inválido |

### `notifications` — historial
`id`, `type` (`debt_due`, `recurring_due`, `budget_threshold`, `detected_expense`, `monthly_summary`), `title`, `body`, `data` (JSON), `entity_type`, `entity_id`, `sent_at`, `read_at`.

### `gmail_accounts` (fase 5)
`id`, `email`, `refresh_token_enc` (cifrado AES-256-GCM con `ENCRYPTION_KEY`), `last_history_id`, `last_sync_at`, `active`.

### `email_rules` (fase 5)
`id`, `name`, `from_pattern`, `subject_pattern`, `amount_regex`, `merchant_regex`, `date_source` (`header`/`regex`), `default_category_id`, `default_account_id`, `active`.

### `detected_expenses` (fase 5)
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| gmail_message_id | text unique | Evita duplicados |
| email_rule_id | integer FK null | |
| from_address, subject, snippet | text | Contexto para decidir |
| received_at | text | |
| amount_cents | integer | |
| currency | text | Si difiere de la base, se avisa |
| merchant | text | |
| suggested_category_id, suggested_account_id | integer FK null | |
| status | text | `pending` · `approved` · `rejected` · `duplicate` |
| transaction_id | integer FK null | Movimiento creado al aprobar |
| resolved_at | text null | |

### `wishes` (fase 6) — cosas que el usuario quiere comprar
| Columna | Tipo | Notas |
|---------|------|-------|
| id | integer PK | |
| name | text | "Consola de videojuegos" |
| price_cents | integer | Precio al contado (> 0) |
| category_id | integer FK null | Categoría de gasto con la que se registrará la compra |
| priority | text | `high` · `medium` · `low` |
| annual_interest_rate_bp | integer null | Tasa si se compra a cuotas; null o 0 = sin intereses |
| target_date | text null | Fecha para la que se quiere tener |
| url, notes | text null | |
| status | text | `active` · `purchased` · `cancelled` |
| purchased_at | text null | Fecha contable de la compra |
| transaction_id | integer FK null | Gasto al contado (o de la prima) |
| debt_id | integer FK null | Deuda creada si se compró a cuotas |

Ahorrado = Σ `wish_contributions.amount_cents` (no se almacena).

### `wish_contributions` (fase 6)
`id`, `wish_id` (cascade), `date`, `amount_cents` (> 0), `notes`, `transaction_id` (set null). Si hay cuenta de ahorro (ajuste `wish_savings`) y el aporte sale de otra cuenta, `transaction_id` es la transferencia hacia la cuenta de ahorro; quitar el aporte la anula. Sin ella, el aporte es un **apartado virtual** (no mueve cuentas).

### `settings`
Clave/valor (`key` text PK, `value` JSON): moneda base, horario de alertas, días de anticipación, preferencias de notificación, versión de sesión, cuenta de ahorro de los deseos (`wish_savings: { accountId }`), fondos iniciales (`opening_funds: { lastDays }`: los ingresos de los últimos N días del mes pasan solos al siguiente; null = desactivado), etc.
