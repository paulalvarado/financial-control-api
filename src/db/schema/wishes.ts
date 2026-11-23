/**
 * Modelos `wishes` (cosas que el usuario quiere comprar, p. ej. una consola) y
 * `wish_contributions` (aportes: dinero que el usuario aparta para un deseo).
 *
 * Si el usuario eligió una cuenta de ahorro para los deseos, cada aporte desde otra cuenta crea
 * una transferencia hacia ella (`transaction_id`); si no, el aporte es un apartado virtual.
 * Lo ahorrado para un deseo se calcula sumando sus aportes (no se almacena).
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { columnasBase } from './_columnas.js';
import { categories } from './categories.js';
import { debts } from './debts.js';
import { transactions } from './transactions.js';

/** active = lo quiero; purchased = ya lo compré; cancelled = ya no lo quiero. */
export const ESTADOS_DESEO = ['active', 'purchased', 'cancelled'] as const;
/** Prioridad para ordenar la lista de deseos. */
export const PRIORIDADES_DESEO = ['high', 'medium', 'low'] as const;

export const wishes = sqliteTable(
  'wishes',
  {
    ...columnasBase,
    name: text('name').notNull(),
    /** Precio al contado en centavos. */
    priceCents: integer('price_cents').notNull(),
    /** Categoría de gasto con la que se registrará la compra (opcional). */
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    priority: text('priority', { enum: PRIORIDADES_DESEO }).notNull().default('medium'),
    /** Tasa anual si se compra a cuotas (puntos básicos); null o 0 = cuotas sin intereses. */
    annualInterestRateBp: integer('annual_interest_rate_bp'),
    /** Fecha para la que se quiere tenerlo (opcional). */
    targetDate: text('target_date'),
    /** Enlace a la tienda o al producto. */
    url: text('url'),
    notes: text('notes'),
    status: text('status', { enum: ESTADOS_DESEO }).notNull().default('active'),
    /** Fecha contable de la compra. */
    purchasedAt: text('purchased_at'),
    /** Gasto registrado al comprarlo al contado (o la prima si fue a cuotas). */
    transactionId: integer('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
    /** Deuda creada al comprarlo a cuotas. */
    debtId: integer('debt_id').references(() => debts.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('wishes_status_idx').on(t.status),
    check('wishes_price_positive', sql`${t.priceCents} > 0`),
    check('wishes_rate_non_negative', sql`${t.annualInterestRateBp} IS NULL OR ${t.annualInterestRateBp} >= 0`),
  ],
);

export const wishContributions = sqliteTable(
  'wish_contributions',
  {
    ...columnasBase,
    wishId: integer('wish_id')
      .notNull()
      .references(() => wishes.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    amountCents: integer('amount_cents').notNull(),
    notes: text('notes'),
    /** Transferencia hacia la cuenta de ahorro creada por el aporte (null = apartado virtual). */
    transactionId: integer('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('wish_contributions_wish_date_idx').on(t.wishId, t.date),
    check('wish_contributions_amount_positive', sql`${t.amountCents} > 0`),
  ],
);

export type Wish = typeof wishes.$inferSelect;
export type NewWish = typeof wishes.$inferInsert;
export type WishContribution = typeof wishContributions.$inferSelect;
