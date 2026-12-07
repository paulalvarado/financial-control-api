/**
 * Modelo `transactions`: ingresos, gastos y transferencias entre cuentas.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { columnasBase } from './_columnas.js';
import { accounts } from './accounts.js';
import { categories } from './categories.js';

/** Tipos de movimiento. */
export const TIPOS_MOVIMIENTO = ['income', 'expense', 'transfer'] as const;
/** De dónde vino el movimiento (manual, recurrente, pago de deuda, Gmail o ajuste). */
export const ORIGENES_MOVIMIENTO = ['manual', 'recurring', 'debt_payment', 'gmail', 'adjustment'] as const;

/** Ingresos, gastos y transferencias. Montos siempre positivos en centavos. */
export const transactions = sqliteTable(
  'transactions',
  {
    ...columnasBase,
    type: text('type', { enum: TIPOS_MOVIMIENTO }).notNull(),
    amountCents: integer('amount_cents').notNull(),
    accountId: integer('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    toAccountId: integer('to_account_id').references(() => accounts.id, { onDelete: 'restrict' }),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'restrict' }),
    date: text('date').notNull(),
    /**
     * Mes (`YYYY-MM`) al que corresponde un ingreso cuando no es el de su fecha: el salario del 30
     * de noviembre que financia diciembre ("fondos iniciales"). null = el mes de `date`.
     * Solo afecta los totales mensuales, no los saldos. Ver `lib/budget-month.ts`.
     */
    budgetMonth: text('budget_month'),
    description: text('description'),
    notes: text('notes'),
    source: text('source', { enum: ORIGENES_MOVIMIENTO }).notNull().default('manual'),
    recurringRuleId: integer('recurring_rule_id'),
    deletedAt: text('deleted_at'),
  },
  (t) => [
    index('transactions_date_idx').on(t.date),
    index('transactions_account_date_idx').on(t.accountId, t.date),
    index('transactions_category_date_idx').on(t.categoryId, t.date),
    check('transactions_amount_positive', sql`${t.amountCents} > 0`),
    check(
      'transactions_transfer_target',
      sql`(${t.type} = 'transfer' AND ${t.toAccountId} IS NOT NULL AND ${t.toAccountId} <> ${t.accountId}) OR (${t.type} <> 'transfer' AND ${t.toAccountId} IS NULL)`,
    ),
  ],
);

export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
