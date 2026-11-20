/**
 * Modelo `accounts`: cuentas de dinero (efectivo, bancos, tarjetas, billeteras, ahorro).
 */
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { booleano, columnasBase } from './_columnas.js';

/** Tipos de cuenta soportados. */
export const TIPOS_CUENTA = ['cash', 'bank', 'credit_card', 'wallet', 'savings'] as const;

/** Dónde está el dinero. El saldo se calcula desde los movimientos. */
export const accounts = sqliteTable('accounts', {
  ...columnasBase,
  name: text('name').notNull(),
  type: text('type', { enum: TIPOS_CUENTA }).notNull(),
  initialBalanceCents: integer('initial_balance_cents').notNull().default(0),
  creditLimitCents: integer('credit_limit_cents'),
  color: text('color'),
  icon: text('icon'),
  includeInTotal: booleano('include_in_total').notNull().default(true),
  archived: booleano('archived').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
});

export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
