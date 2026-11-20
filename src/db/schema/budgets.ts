/**
 * Modelos `budgets` (límite mensual por categoría de gasto) y `budget_alerts` (registro de las
 * alertas ya enviadas, para no repetir la misma alerta en el mismo mes).
 */
import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { ahoraIso, booleano, columnasBase } from './_columnas.js';
import { categories } from './categories.js';

export const budgets = sqliteTable(
  'budgets',
  {
    ...columnasBase,
    /** Una categoría de gasto solo puede tener un presupuesto. */
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
    /** Límite mensual en centavos. */
    amountCents: integer('amount_cents').notNull(),
    /** Porcentajes que disparan alerta, p. ej. [80, 100]. */
    thresholds: text('thresholds', { mode: 'json' }).$type<number[]>().notNull().default(sql`'[80,100]'`),
    active: booleano('active').notNull().default(true),
  },
  (t) => [
    uniqueIndex('budgets_category_unique').on(t.categoryId),
    check('budgets_amount_positive', sql`${t.amountCents} > 0`),
  ],
);

export const budgetAlerts = sqliteTable(
  'budget_alerts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    budgetId: integer('budget_id')
      .notNull()
      .references(() => budgets.id, { onDelete: 'cascade' }),
    /** Mes `YYYY-MM` al que corresponde la alerta. */
    period: text('period').notNull(),
    threshold: integer('threshold').notNull(),
    sentAt: text('sent_at').notNull().default(ahoraIso),
  },
  (t) => [uniqueIndex('budget_alerts_unique').on(t.budgetId, t.period, t.threshold)],
);

export type Budget = typeof budgets.$inferSelect;
