# Base de datos (API)

- Motor: **SQLite** con `better-sqlite3`.
- ORM y migraciones: **Drizzle ORM** + **drizzle-kit**.
- Archivo: `DATABASE_PATH` (en Docker `/data/financial-control.db`).
- Modelo completo y reglas del dinero: [docs/04-modelo-de-datos.md](../../docs/04-modelo-de-datos.md).

## Conexión

Al abrir la conexión se aplican:

```sql
PRAGMA journal_mode = WAL;     -- lecturas y escrituras concurrentes, más rápido
PRAGMA foreign_keys = ON;      -- SQLite no las aplica por defecto
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;   -- seguro con WAL y más veloz
```

## Esquema (modelos)

- Un archivo por tabla en `src/db/schema/` (`accounts.ts`, `transactions.ts`, ...) y un `index.ts` que reexporta todo.
- Las relaciones se declaran con `relations()` de Drizzle para poder usar `db.query.*.findMany({ with: ... })`.
- Columnas comunes (`id`, `createdAt`, `updatedAt`) en un helper reutilizable.
- Los tipos se infieren del esquema: `typeof accounts.$inferSelect` / `$inferInsert`.

## Flujo de migraciones

1. Modificar el esquema en `src/db/schema/`.
2. Generar la migración **dentro del contenedor**:
   ```bash
   docker compose exec api npm run db:generate -- --name agregar_presupuestos
   ```
   Se crea un `.sql` en `drizzle/` (carpeta montada, aparece en el repo del host).
3. Revisar el SQL generado (en SQLite, algunos cambios de columnas recrean la tabla).
4. Aplicar:
   ```bash
   docker compose exec api npm run db:migrate
   ```
5. Hacer commit del esquema **y** de la migración juntos.

Reglas:
- **Nunca** editar una migración ya aplicada en producción; crear una nueva.
- No usar `drizzle-kit push` (salta el historial de migraciones).
- En producción las migraciones se aplican automáticamente al arrancar el contenedor (`server.ts` llama a `migrate()` antes de escuchar).

## Migraciones existentes

| Migración | Contenido |
|-----------|-----------|
| `0000_inicial` | accounts, categories, transactions, debts, debt_payments, settings |
| `0001_planificacion_y_alertas` | recurring_rules, budgets, budget_alerts, push_devices, notifications |
| `0002_gmail` | gmail_accounts, email_rules, detected_expenses |
| `0003_deseos` | wishes, wish_contributions |
| `0004_salario_quincenal` | `recurring_rules.early_days`; recurrentes `biweekly` → `semimonthly` (datos) |
| `0005_ahorro_deseos` | `wish_contributions.transaction_id` (transferencia a la cuenta de ahorro) |

## Seeds

El seed corre solo al arrancar la API y también con `npm run db:seed`; es idempotente (usa `INSERT ... ON CONFLICT DO NOTHING`) y carga:
- Categorías de gasto: Comida, Supermercado, Transporte, Vivienda, Servicios, Salud, Educación, Entretenimiento, Suscripciones, Ropa, Regalos, Pago de deudas, Otros.
- Categorías de ingreso: Salario, Freelance, Ventas, Reembolsos, Otros ingresos.
- Categoría de sistema: Ajuste de saldo.
- `settings` iniciales: moneda base, hora de alertas, días de anticipación, versión de sesión.

## Consultas de saldos

Los saldos se calculan, no se guardan. Consulta base por cuenta:

```sql
SELECT a.id,
       a.initial_balance_cents
     + COALESCE(SUM(CASE
         WHEN t.type = 'income'   AND t.account_id    = a.id THEN  t.amount_cents
         WHEN t.type = 'expense'  AND t.account_id    = a.id THEN -t.amount_cents
         WHEN t.type = 'transfer' AND t.account_id    = a.id THEN -t.amount_cents
         WHEN t.type = 'transfer' AND t.to_account_id = a.id THEN  t.amount_cents
       END), 0) AS balance_cents
FROM accounts a
LEFT JOIN transactions t
  ON (t.account_id = a.id OR t.to_account_id = a.id) AND t.deleted_at IS NULL
GROUP BY a.id;
```

## Respaldos

- Job `backup`: `VACUUM INTO '/data/backups/financial-control-YYYY-MM-DD.db'` (copia consistente sin detener la API).
- Retención: `BACKUP_RETENTION_DAYS`.
- Restaurar: detener la API, reemplazar el archivo de la base, eliminar `-wal`/`-shm` si existen, arrancar.

## Explorar la base en desarrollo

```bash
docker compose exec api npm run db:studio   # abre https://local.drizzle.studio (puerto 4983 expuesto)
```
