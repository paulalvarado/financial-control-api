/**
 * Modelo `recurring_rules`: ingresos y gastos fijos (salario, suscripciones, servicios).
 * En modo `remind` solo avisan; en modo `auto` el job diario crea el movimiento en su fecha.
 */
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { booleano, columnasBase } from './_columnas.js';
import { accounts } from './accounts.js';
import { categories } from './categories.js';

/**
 * Frecuencias de repetición. `biweekly` = cada 14 días; `semimonthly` = quincenal, los días 15 y
 * fin de mes (como se paga el salario en El Salvador).
 */
export const FRECUENCIAS_RECURRENTE = ['weekly', 'biweekly', 'semimonthly', 'monthly', 'yearly'] as const;
/** remind = solo recordar; auto = registrar el movimiento automáticamente. */
export const MODOS_RECURRENTE = ['remind', 'auto'] as const;

export const recurringRules = sqliteTable(
  'recurring_rules',
  {
    ...columnasBase,
    name: text('name').notNull(),
    type: text('type', { enum: ['income', 'expense'] }).notNull(),
    /** Monto estimado (en modo remind se puede ajustar al registrarlo). */
    amountCents: integer('amount_cents').notNull(),
    accountId: integer('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    frequency: text('frequency', { enum: FRECUENCIAS_RECURRENTE }).notNull().default('monthly'),
    /** Día del mes preferido (mensual/anual); se ajusta en meses cortos. */
    dayOfMonth: integer('day_of_month'),
    /** Próxima ocurrencia pendiente. */
    nextDate: text('next_date').notNull(),
    mode: text('mode', { enum: MODOS_RECURRENTE }).notNull().default('remind'),
    /**
     * Días antes de `nextDate` en que la ocurrencia puede llegar (p. ej. el salario que cae el 13
     * en lugar del 15). Desde ese día se puede confirmar y se pide confirmación.
     */
    earlyDays: integer('early_days').notNull().default(0),
    active: booleano('active').notNull().default(true),
    notes: text('notes'),
  },
  (t) => [
    index('recurring_next_date_idx').on(t.active, t.nextDate),
    check('recurring_amount_positive', sql`${t.amountCents} > 0`),
  ],
);

export type RecurringRule = typeof recurringRules.$inferSelect;
export type NewRecurringRule = typeof recurringRules.$inferInsert;
