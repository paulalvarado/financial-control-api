/**
 * Servicio de recurrentes: reglas de ingresos y gastos fijos, registro de sus ocurrencias y el
 * proceso diario que crea los automáticos y recuerda los manuales.
 */
import { and, asc, desc, eq, getTableColumns, lte } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { accounts, categories, type RecurringRule, recurringRules, transactions } from '../../db/schema/index.js';
import { diasEntre, hoy, sumarDias, sumarMeses } from '../../lib/dates.js';
import { errorValidacion, noEncontrado } from '../../lib/errors.js';
import { formatearDinero } from '../../lib/money.js';
import { exigirCuentaActiva } from '../accounts/accounts.service.js';
import { obtenerCategoria } from '../categories/categories.service.js';
import type { ProximoPago } from '../dashboard/dashboard.service.js';
import { notificar } from '../notifications/notifications.service.js';
import type { DatosActualizarRecurrente, DatosCrearRecurrente } from './recurring.schemas.js';

/** Máximo de ocurrencias atrasadas que se registran de una vez (evita bucles si la app estuvo apagada). */
const MAX_OCURRENCIAS_ATRASADAS = 24;

/**
 * Fecha de la siguiente ocurrencia según la frecuencia.
 *
 * @param diaDelMes Día preferido en mensual/anual (se ajusta a meses cortos).
 */
export function siguienteFecha(fecha: string, frecuencia: RecurringRule['frequency'], diaDelMes?: number | null) {
  switch (frecuencia) {
    case 'weekly':
      return sumarDias(fecha, 7);
    case 'biweekly':
      return sumarDias(fecha, 14);
    case 'yearly':
      return sumarMeses(fecha, 12, diaDelMes ?? undefined);
    default:
      return sumarMeses(fecha, 1, diaDelMes ?? undefined);
  }
}

/** Valida cuenta activa y que la categoría corresponda al tipo. */
function validarRegla(db: Db, datos: { type: string; accountId: number; categoryId: number }) {
  exigirCuentaActiva(db, datos.accountId);
  const categoria = obtenerCategoria(db, datos.categoryId);
  if (categoria.kind !== datos.type) {
    throw errorValidacion('La categoría no corresponde al tipo', { categoryId: 'Tipo incorrecto' });
  }
}

/** Reglas con nombres de cuenta y categoría: activas primero y luego por próxima fecha. */
export function listarRecurrentes(db: Db) {
  return db
    .select({
      ...getTableColumns(recurringRules),
      accountName: accounts.name,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
    })
    .from(recurringRules)
    .innerJoin(accounts, eq(recurringRules.accountId, accounts.id))
    .innerJoin(categories, eq(recurringRules.categoryId, categories.id))
    .orderBy(desc(recurringRules.active), asc(recurringRules.nextDate))
    .all();
}

/** Devuelve una regla o lanza 404. */
export function obtenerRecurrente(db: Db, id: number) {
  const regla = db.select().from(recurringRules).where(eq(recurringRules.id, id)).get();
  if (!regla) throw noEncontrado('El recurrente no existe');
  return regla;
}

/** Crea una regla recurrente. */
export function crearRecurrente(db: Db, datos: DatosCrearRecurrente) {
  validarRegla(db, datos);
  return db
    .insert(recurringRules)
    .values({ ...datos, dayOfMonth: datos.dayOfMonth ?? Number(datos.nextDate.slice(8, 10)) })
    .returning()
    .get();
}

/** Edita una regla (valida el resultado combinado). */
export function actualizarRecurrente(db: Db, id: number, cambios: DatosActualizarRecurrente) {
  const actual = obtenerRecurrente(db, id);
  validarRegla(db, { ...actual, ...cambios });
  return db.update(recurringRules).set(cambios).where(eq(recurringRules.id, id)).returning().get();
}

/** Elimina una regla (los movimientos ya registrados se conservan). */
export function eliminarRecurrente(db: Db, id: number) {
  obtenerRecurrente(db, id);
  db.delete(recurringRules).where(eq(recurringRules.id, id)).run();
}

/**
 * Registra la ocurrencia pendiente como movimiento y avanza la regla a la siguiente fecha.
 *
 * @param ajustes Monto, fecha o cuenta de esta ocurrencia si difieren de la regla.
 */
export function registrarOcurrencia(
  db: Db,
  id: number,
  ajustes: { amountCents?: number; date?: string; accountId?: number } = {},
) {
  const regla = obtenerRecurrente(db, id);
  const cuenta = ajustes.accountId ?? regla.accountId;
  exigirCuentaActiva(db, cuenta);

  const movimiento = db.transaction((tx) => {
    const creado = tx
      .insert(transactions)
      .values({
        type: regla.type,
        amountCents: ajustes.amountCents ?? regla.amountCents,
        accountId: cuenta,
        categoryId: regla.categoryId,
        date: ajustes.date ?? regla.nextDate,
        description: regla.name,
        source: 'recurring',
        recurringRuleId: regla.id,
      })
      .returning({ id: transactions.id, date: transactions.date })
      .get();
    tx.update(recurringRules)
      .set({ nextDate: siguienteFecha(regla.nextDate, regla.frequency, regla.dayOfMonth) })
      .where(eq(recurringRules.id, id))
      .run();
    return creado;
  });
  return { transactionId: movimiento.id, rule: obtenerRecurrente(db, id) };
}

/** Salta la ocurrencia pendiente sin registrar movimiento. */
export function saltarOcurrencia(db: Db, id: number) {
  const regla = obtenerRecurrente(db, id);
  return db
    .update(recurringRules)
    .set({ nextDate: siguienteFecha(regla.nextDate, regla.frequency, regla.dayOfMonth) })
    .where(eq(recurringRules.id, id))
    .returning()
    .get();
}

/**
 * Proveedor de "próximos pagos" para el dashboard: recurrentes activos con ocurrencia hasta
 * `hasta` (incluye atrasados, con días negativos).
 */
export function proximosRecurrentes(db: Db, desde: string, hasta: string): ProximoPago[] {
  return db
    .select()
    .from(recurringRules)
    .where(and(eq(recurringRules.active, true), lte(recurringRules.nextDate, hasta)))
    .all()
    .map((r) => ({
      kind: 'recurring' as const,
      id: r.id,
      name: r.name,
      amountCents: r.amountCents,
      dueDate: r.nextDate,
      daysLeft: diasEntre(desde, r.nextDate),
      direction: r.type === 'income' ? ('in' as const) : ('out' as const),
    }));
}

/**
 * Proceso diario:
 * - Modo `auto`: registra todas las ocurrencias con fecha ≤ hoy y avisa cada una.
 * - Modo `remind`: avisa el día anterior y el mismo día de la ocurrencia.
 *
 * Es idempotente: los avisos llevan `dedupeKey` y las reglas avanzan al registrarse.
 */
export async function procesarRecurrentes(db: Db, fechaHoy = hoy()) {
  const activas = db.select().from(recurringRules).where(eq(recurringRules.active, true)).all();

  for (const regla of activas) {
    if (regla.mode === 'auto') {
      for (let i = 0; i < MAX_OCURRENCIAS_ATRASADAS; i++) {
        const actual = obtenerRecurrente(db, regla.id);
        if (actual.nextDate > fechaHoy) break;
        const fecha = actual.nextDate;
        registrarOcurrencia(db, regla.id);
        await notificar(db, {
          type: 'recurring_created',
          title: regla.type === 'income' ? 'Ingreso registrado' : 'Gasto registrado',
          body: `${regla.name}: ${formatearDinero(regla.amountCents)} (automático)`,
          url: '/movimientos',
          entityType: 'recurring',
          entityId: regla.id,
          dedupeKey: `recurring_created:${regla.id}:${fecha}`,
        });
      }
      continue;
    }

    const dias = diasEntre(fechaHoy, regla.nextDate);
    if (dias === 0 || dias === 1) {
      await notificar(db, {
        type: 'recurring_due',
        title: dias === 0 ? `Hoy toca: ${regla.name}` : `Mañana toca: ${regla.name}`,
        body: `${regla.type === 'income' ? 'Ingreso' : 'Pago'} estimado de ${formatearDinero(regla.amountCents)}. Regístralo con un toque.`,
        url: '/recurrentes',
        entityType: 'recurring',
        entityId: regla.id,
        dedupeKey: `recurring_due:${regla.id}:${regla.nextDate}:${dias}`,
      });
    }
  }
}
