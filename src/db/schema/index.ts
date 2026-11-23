/**
 * Punto único del esquema: reexporta todas las tablas y define sus relaciones para
 * las consultas relacionales de Drizzle (`db.query.*.findMany({ with })`).
 */
import { relations } from 'drizzle-orm';
import { accounts } from './accounts.js';
import { budgetAlerts, budgets } from './budgets.js';
import { categories } from './categories.js';
import { debtPayments, debts } from './debts.js';
import { recurringRules } from './recurring.js';
import { transactions } from './transactions.js';
import { wishContributions, wishes } from './wishes.js';

export * from './accounts.js';
export * from './budgets.js';
export * from './categories.js';
export * from './debts.js';
export * from './gmail.js';
export * from './notifications.js';
export * from './recurring.js';
export * from './settings.js';
export * from './transactions.js';
export * from './wishes.js';

export const accountsRelations = relations(accounts, ({ many }) => ({
  transactions: many(transactions, { relationName: 'origen' }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, { fields: [categories.parentId], references: [categories.id], relationName: 'jerarquia' }),
  children: many(categories, { relationName: 'jerarquia' }),
  transactions: many(transactions),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  account: one(accounts, { fields: [transactions.accountId], references: [accounts.id], relationName: 'origen' }),
  toAccount: one(accounts, { fields: [transactions.toAccountId], references: [accounts.id] }),
  category: one(categories, { fields: [transactions.categoryId], references: [categories.id] }),
}));

export const debtsRelations = relations(debts, ({ one, many }) => ({
  defaultAccount: one(accounts, { fields: [debts.defaultAccountId], references: [accounts.id] }),
  payments: many(debtPayments),
}));

export const debtPaymentsRelations = relations(debtPayments, ({ one }) => ({
  debt: one(debts, { fields: [debtPayments.debtId], references: [debts.id] }),
  transaction: one(transactions, { fields: [debtPayments.transactionId], references: [transactions.id] }),
}));

export const recurringRulesRelations = relations(recurringRules, ({ one }) => ({
  account: one(accounts, { fields: [recurringRules.accountId], references: [accounts.id] }),
  category: one(categories, { fields: [recurringRules.categoryId], references: [categories.id] }),
}));

export const budgetsRelations = relations(budgets, ({ one, many }) => ({
  category: one(categories, { fields: [budgets.categoryId], references: [categories.id] }),
  alerts: many(budgetAlerts),
}));

export const budgetAlertsRelations = relations(budgetAlerts, ({ one }) => ({
  budget: one(budgets, { fields: [budgetAlerts.budgetId], references: [budgets.id] }),
}));

export const wishesRelations = relations(wishes, ({ one, many }) => ({
  category: one(categories, { fields: [wishes.categoryId], references: [categories.id] }),
  contributions: many(wishContributions),
}));

export const wishContributionsRelations = relations(wishContributions, ({ one }) => ({
  wish: one(wishes, { fields: [wishContributions.wishId], references: [wishes.id] }),
}));
