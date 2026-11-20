/**
 * Modelos de la integración con Gmail (fase 5):
 * - `gmail_accounts`: cuenta conectada (refresh token cifrado).
 * - `email_rules`: reglas por remitente para extraer monto y comercio de los correos.
 * - `detected_expenses`: gastos detectados que esperan aprobación del usuario.
 *
 * Regla del proyecto: un gasto detectado NUNCA se registra sin aprobación.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { ahoraIso, booleano, columnasBase } from './_columnas.js';
import { accounts } from './accounts.js';
import { categories } from './categories.js';
import { transactions } from './transactions.js';

export const gmailAccounts = sqliteTable('gmail_accounts', {
  ...columnasBase,
  email: text('email').notNull(),
  /** Refresh token cifrado con AES-256-GCM (ENCRYPTION_KEY). Nunca se guarda en claro. */
  refreshTokenEnc: text('refresh_token_enc').notNull(),
  lastSyncAt: text('last_sync_at'),
  active: booleano('active').notNull().default(true),
});

export const emailRules = sqliteTable('email_rules', {
  ...columnasBase,
  name: text('name').notNull(),
  /** Texto que debe contener el remitente (varios separados por coma). */
  fromPattern: text('from_pattern').notNull(),
  /** Texto que debe contener el asunto (opcional). */
  subjectPattern: text('subject_pattern'),
  /** Expresión regular cuyo primer grupo captura el monto. */
  amountRegex: text('amount_regex').notNull(),
  /** Expresión regular cuyo primer grupo captura el comercio (opcional). */
  merchantRegex: text('merchant_regex'),
  defaultCategoryId: integer('default_category_id').references(() => categories.id, { onDelete: 'set null' }),
  defaultAccountId: integer('default_account_id').references(() => accounts.id, { onDelete: 'set null' }),
  active: booleano('active').notNull().default(true),
});

/** Estados de un gasto detectado. */
export const ESTADOS_DETECTADO = ['pending', 'approved', 'rejected'] as const;

export const detectedExpenses = sqliteTable(
  'detected_expenses',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Id del mensaje en Gmail: evita procesar el mismo correo dos veces. */
    gmailMessageId: text('gmail_message_id').notNull(),
    emailRuleId: integer('email_rule_id').references(() => emailRules.id, { onDelete: 'set null' }),
    fromAddress: text('from_address').notNull(),
    subject: text('subject').notNull(),
    /** Fragmento corto del correo (no se guarda el cuerpo completo). */
    snippet: text('snippet'),
    receivedAt: text('received_at').notNull(),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('USD'),
    merchant: text('merchant'),
    suggestedCategoryId: integer('suggested_category_id').references(() => categories.id, { onDelete: 'set null' }),
    suggestedAccountId: integer('suggested_account_id').references(() => accounts.id, { onDelete: 'set null' }),
    /** Movimiento manual parecido (mismo monto ±1 día): posible duplicado. */
    possibleDuplicateId: integer('possible_duplicate_id').references(() => transactions.id, { onDelete: 'set null' }),
    status: text('status', { enum: ESTADOS_DETECTADO }).notNull().default('pending'),
    transactionId: integer('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
    createdAt: text('created_at').notNull().default(ahoraIso),
    resolvedAt: text('resolved_at'),
  },
  (t) => [uniqueIndex('detected_gmail_message_unique').on(t.gmailMessageId), index('detected_status_idx').on(t.status)],
);

export type EmailRule = typeof emailRules.$inferSelect;
export type DetectedExpense = typeof detectedExpenses.$inferSelect;
