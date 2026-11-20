/**
 * Servicio de reportes: series mensuales de ingresos y gastos, gasto por categoría, evolución
 * de la deuda y exportación de movimientos a CSV.
 *
 * Criterio común: no cuentan los movimientos borrados, las transferencias (no son ingreso ni
 * gasto) ni los ajustes de saldo (corrigen cifras, no son movimientos reales).
 */
import { and, asc, between, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { Db } from '../../db/client.js';
import { accounts, categories, debtPayments, debts, transactions } from '../../db/schema/index.js';
import { hoy, mesDe, rangoMes, ultimosMeses } from '../../lib/dates.js';
import { totalesDelMes } from '../dashboard/dashboard.service.js';

/**
 * Ingresos, gastos y balance de los últimos `meses` meses (del más antiguo al actual).
 */
export function resumenMensual(db: Db, meses: number) {
  return ultimosMeses(meses, mesDe(hoy())).map((mes) => {
    const { incomeCents, expenseCents } = totalesDelMes(db, mes);
    return { month: mes, incomeCents, expenseCents, balanceCents: incomeCents - expenseCents };
  });
}

/**
 * Total por categoría en un rango. Las subcategorías se suman a su categoría madre para que la
 * gráfica no se fragmente.
 */
export function porCategoria(db: Db, desde: string, hasta: string, tipo: 'income' | 'expense') {
  const madre = alias(categories, 'madre');
  const filas = db
    .select({
      categoryId: sql<number>`COALESCE(${madre.id}, ${categories.id})`.mapWith(Number),
      name: sql<string>`COALESCE(${madre.name}, ${categories.name})`,
      icon: sql<string | null>`COALESCE(${madre.icon}, ${categories.icon})`,
      color: sql<string | null>`COALESCE(${madre.color}, ${categories.color})`,
      totalCents: sql<number>`SUM(${transactions.amountCents})`.mapWith(Number),
      count: sql<number>`COUNT(*)`.mapWith(Number),
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(madre, eq(categories.parentId, madre.id))
    .where(
      and(
        isNull(transactions.deletedAt),
        eq(transactions.type, tipo),
        ne(transactions.source, 'adjustment'),
        between(transactions.date, desde, hasta),
      ),
    )
    .groupBy(sql`COALESCE(${madre.id}, ${categories.id})`)
    .orderBy(desc(sql`SUM(${transactions.amountCents})`))
    .all();

  const total = filas.reduce((s, f) => s + f.totalCents, 0);
  return {
    totalCents: total,
    items: filas.map((f) => ({ ...f, percent: total > 0 ? Math.round((f.totalCents / total) * 1000) / 10 : 0 })),
  };
}

/**
 * Deuda total pendiente (lo que debo) al cierre de cada uno de los últimos `meses` meses.
 * Para cada deuda: saldo al empezar a seguirla − capital abonado hasta esa fecha. Las deudas
 * que todavía no se seguían en ese mes no cuentan.
 */
export function evolucionDeuda(db: Db, meses: number) {
  const lista = db
    .select()
    .from(debts)
    .where(and(isNull(debts.deletedAt), eq(debts.direction, 'i_owe'), ne(debts.status, 'cancelled')))
    .all();
  const pagos = db
    .select({ debtId: debtPayments.debtId, date: debtPayments.date, principalCents: debtPayments.principalCents })
    .from(debtPayments)
    .all();

  return ultimosMeses(meses, mesDe(hoy())).map((mes) => {
    const cierre = rangoMes(mes).hasta;
    const total = lista
      .filter((d) => d.trackingStartDate <= cierre)
      .reduce((suma, d) => {
        const abonado = pagos
          .filter((p) => p.debtId === d.id && p.date <= cierre)
          .reduce((s, p) => s + p.principalCents, 0);
        return suma + Math.max(0, d.balanceAtTrackingStartCents - abonado);
      }, 0);
    return { month: mes, iOweCents: total };
  });
}

/** Escapa un valor para CSV (comillas dobles si tiene separador, comillas o saltos). */
function celdaCsv(valor: string | number | null): string {
  if (valor === null) return '';
  const texto = String(valor);
  return /[",\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** Etiquetas en español para el CSV. */
const TIPOS: Record<string, string> = { income: 'Ingreso', expense: 'Gasto', transfer: 'Transferencia' };
const ORIGENES: Record<string, string> = {
  manual: 'Manual',
  recurring: 'Recurrente',
  debt_payment: 'Pago de deuda',
  gmail: 'Gmail',
  adjustment: 'Ajuste',
};

/**
 * Movimientos de un rango en CSV (separador coma, montos con punto decimal y BOM UTF-8 para que
 * Excel respete las tildes).
 */
export function exportarCsv(db: Db, desde: string, hasta: string): string {
  const destino = alias(accounts, 'destino');
  const filas = db
    .select({
      date: transactions.date,
      type: transactions.type,
      amountCents: transactions.amountCents,
      account: accounts.name,
      toAccount: destino.name,
      category: categories.name,
      description: transactions.description,
      notes: transactions.notes,
      source: transactions.source,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .leftJoin(destino, eq(transactions.toAccountId, destino.id))
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(and(isNull(transactions.deletedAt), between(transactions.date, desde, hasta)))
    .orderBy(asc(transactions.date), asc(transactions.id))
    .all();

  const encabezado = [
    'Fecha',
    'Tipo',
    'Monto',
    'Cuenta',
    'Cuenta destino',
    'Categoría',
    'Descripción',
    'Notas',
    'Origen',
  ];
  const lineas = filas.map((f) =>
    [
      f.date,
      TIPOS[f.type] ?? f.type,
      (f.type === 'expense' ? -f.amountCents / 100 : f.amountCents / 100).toFixed(2),
      f.account,
      f.toAccount,
      f.category,
      f.description,
      f.notes,
      ORIGENES[f.source] ?? f.source,
    ]
      .map(celdaCsv)
      .join(','),
  );
  return `﻿${[encabezado.join(','), ...lineas].join('\r\n')}\r\n`;
}
