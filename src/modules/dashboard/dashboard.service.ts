/**
 * Servicio del dashboard: arma en una sola respuesta todo lo que muestra la pantalla de inicio.
 * Responde: ¿cuánto tengo?, ¿cuánto llevo este mes? y ¿qué tengo que pagar pronto?
 */
import { and, between, isNull, ne, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { transactions } from '../../db/schema/index.js';
import { diasEntre, hoy, mesAnterior, mesDe, rangoMes, sumarDias } from '../../lib/dates.js';
import { efectivoDisponible, patrimonioDisponible } from '../accounts/accounts.service.js';
import { totalesDeudas } from '../debts/debts.service.js';
import { listarMovimientos } from '../transactions/transactions.service.js';

/** Días hacia adelante que se consideran "próximos pagos". */
const DIAS_PROXIMOS_PAGOS = 15;

/** Elemento de la lista de próximos pagos (deudas y, desde la fase 3, recurrentes). */
export interface ProximoPago {
  kind: 'debt' | 'recurring';
  id: number;
  name: string;
  amountCents: number | null;
  dueDate: string;
  daysLeft: number;
  direction: 'out' | 'in';
}

/**
 * Totales de ingresos y gastos de un mes. Excluye transferencias (no son ingreso ni gasto) y
 * ajustes de saldo (corrigen cifras, no son movimientos reales).
 *
 * - Gastos: por su fecha.
 * - Ingresos: por su mes contable (`budget_month`, o el de su fecha si es null). Así el salario
 *   del 30 de noviembre que se pasó a diciembre cuenta como ingreso de diciembre.
 *
 * @returns `incomeCents` (incluye los fondos iniciales), `expenseCents`, `openingFundsCents`
 *   (ingresos del mes anterior que cuentan para este) y `carriedOverCents` (ingresos de este mes
 *   que cuentan para el siguiente; no están en `incomeCents`).
 */
export function totalesDelMes(db: Db, mes: string) {
  const { desde, hasta } = rangoMes(mes);
  // Un ingreso solo puede pasar al mes siguiente: basta leer desde el inicio del mes anterior.
  const desdeAnterior = rangoMes(mesAnterior(mes)).desde;
  const esIngreso = sql`${transactions.type} = 'income'`;
  const delMes = sql`${transactions.date} >= ${desde}`;
  const mesContable = sql`COALESCE(${transactions.budgetMonth}, substr(${transactions.date}, 1, 7))`;
  /** Suma de montos que cumplen la condición (0 si no hay). */
  const suma = (condicion: SQL) =>
    sql<number>`COALESCE(SUM(CASE WHEN ${condicion} THEN ${transactions.amountCents} END), 0)`.mapWith(Number);

  const fila = db
    .select({
      ingresos: suma(sql`${esIngreso} AND ${mesContable} = ${mes}`),
      fondosIniciales: suma(sql`${esIngreso} AND ${mesContable} = ${mes} AND NOT (${delMes})`),
      pasanAlSiguiente: suma(sql`${esIngreso} AND ${delMes} AND ${mesContable} > ${mes}`),
      gastos: suma(sql`${transactions.type} = 'expense' AND ${delMes}`),
    })
    .from(transactions)
    .where(
      and(
        isNull(transactions.deletedAt),
        ne(transactions.source, 'adjustment'),
        between(transactions.date, desdeAnterior, hasta),
      ),
    )
    .get();
  return {
    incomeCents: fila?.ingresos ?? 0,
    expenseCents: fila?.gastos ?? 0,
    openingFundsCents: fila?.fondosIniciales ?? 0,
    carriedOverCents: fila?.pasanAlSiguiente ?? 0,
  };
}

/** Fuentes adicionales de próximos pagos que agregan otras fases (recurrentes). */
export type ProveedorProximosPagos = (db: Db, desde: string, hasta: string) => ProximoPago[];
/** Fuente adicional de bloques del dashboard (presupuestos en riesgo, pendientes de aprobar…). */
export type ProveedorExtras = (db: Db, mes: string) => Record<string, unknown>;

/**
 * Arma el dashboard del mes indicado (por defecto el actual).
 *
 * @param proveedores Funciones de otros módulos que agregan datos (se inyectan para no acoplar).
 */
export function obtenerDashboard(
  db: Db,
  mes?: string,
  proveedores: { proximosPagos?: ProveedorProximosPagos[]; extras?: ProveedorExtras[] } = {},
) {
  const fechaHoy = hoy();
  const mesActual = mes ?? mesDe(fechaHoy);
  const limite = sumarDias(fechaHoy, DIAS_PROXIMOS_PAGOS);
  const deudas = totalesDeudas(db);

  const pagosDeudas: ProximoPago[] = deudas.activas
    .filter((d) => d.nextDueDate && d.nextDueDate <= limite)
    .map((d) => ({
      kind: 'debt',
      id: d.id,
      name: d.name,
      amountCents: d.installmentCents ? Math.min(d.installmentCents, d.balanceCents) : null,
      dueDate: d.nextDueDate as string,
      daysLeft: diasEntre(fechaHoy, d.nextDueDate as string),
      direction: d.direction === 'i_owe' ? 'out' : 'in',
    }));

  const otrosPagos = (proveedores.proximosPagos ?? []).flatMap((p) => p(db, fechaHoy, limite));
  const extras = Object.assign({}, ...(proveedores.extras ?? []).map((p) => p(db, mesActual)));

  return {
    month: mesActual,
    today: fechaHoy,
    netWorthCents: patrimonioDisponible(db),
    cashCents: efectivoDisponible(db),
    currentMonth: totalesDelMes(db, mesActual),
    previousMonth: totalesDelMes(db, mesAnterior(mesActual)),
    debts: { iOweCents: deudas.iOweCents, owedToMeCents: deudas.owedToMeCents, activeCount: deudas.activas.length },
    upcomingPayments: [...pagosDeudas, ...otrosPagos].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    recentTransactions: listarMovimientos(db, { limit: 8 }).items,
    budgetsAtRisk: [],
    pendingApprovals: 0,
    ...extras,
  };
}
