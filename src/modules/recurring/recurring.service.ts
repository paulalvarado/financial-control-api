/**
 * Servicio de recurrentes: reglas de ingresos y gastos fijos, registro de sus ocurrencias y el
 * proceso diario que crea los automáticos y recuerda los manuales.
 *
 * Una ocurrencia puede llegar antes de su fecha (`earlyDays`): el salario del 15 que cae el 13.
 * Desde ese día se pide confirmarla; al confirmarla antes se registra con la fecha real en que
 * llegó y la regla avanza a su siguiente fecha programada (no a partir del día en que llegó).
 *
 * Fondos iniciales: un ingreso programado en los últimos días del mes (el salario del 30) cuenta
 * para el mes siguiente según el ajuste `opening_funds`, aunque llegue antes de su fecha.
 */
import { and, asc, desc, eq, getTableColumns, lte } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { accounts, categories, type RecurringRule, recurringRules, transactions } from '../../db/schema/index.js';
import { anclaQuincena, diasEntre, hoy, siguienteQuincena, sumarDias, sumarMeses } from '../../lib/dates.js';
import { errorValidacion, noEncontrado } from '../../lib/errors.js';
import { formatearDinero } from '../../lib/money.js';
import { exigirCuentaActiva } from '../accounts/accounts.service.js';
import { obtenerCategoria } from '../categories/categories.service.js';
import type { ProximoPago } from '../dashboard/dashboard.service.js';
import { notificar } from '../notifications/notifications.service.js';
import { mesContableDeIngreso } from '../transactions/transactions.service.js';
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
    case 'semimonthly':
      return siguienteQuincena(fecha);
    case 'yearly':
      return sumarMeses(fecha, 12, diaDelMes ?? undefined);
    default:
      return sumarMeses(fecha, 1, diaDelMes ?? undefined);
  }
}

/**
 * Ajusta la próxima fecha a la frecuencia: en quincenal debe ser un día 15 o un fin de mes
 * (si se elige el 13, la ocurrencia es la del 15).
 */
function normalizarFecha(fecha: string, frecuencia: RecurringRule['frequency']) {
  return frecuencia === 'semimonthly' ? anclaQuincena(fecha) : fecha;
}

/**
 * Primer día en que la ocurrencia pendiente se puede confirmar (`nextDate − earlyDays`).
 */
export function inicioVentana(regla: Pick<RecurringRule, 'nextDate' | 'earlyDays'>) {
  return sumarDias(regla.nextDate, -regla.earlyDays);
}

/**
 * Fecha con la que se registra una ocurrencia si no se indica otra: hoy si llegó antes de su
 * fecha; si se confirma el mismo día o después, su fecha programada.
 */
export function fechaDeRegistro(nextDate: string, fechaHoy: string) {
  return fechaHoy < nextDate ? fechaHoy : nextDate;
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
    .values({
      ...datos,
      nextDate: normalizarFecha(datos.nextDate, datos.frequency),
      dayOfMonth: datos.dayOfMonth ?? Number(datos.nextDate.slice(8, 10)),
    })
    .returning()
    .get();
}

/** Edita una regla (valida el resultado combinado). */
export function actualizarRecurrente(db: Db, id: number, cambios: DatosActualizarRecurrente) {
  const actual = obtenerRecurrente(db, id);
  validarRegla(db, { ...actual, ...cambios });
  const frecuencia = cambios.frequency ?? actual.frequency;
  const nextDate = normalizarFecha(cambios.nextDate ?? actual.nextDate, frecuencia);
  return db
    .update(recurringRules)
    .set({ ...cambios, nextDate })
    .where(eq(recurringRules.id, id))
    .returning()
    .get();
}

/** Elimina una regla (los movimientos ya registrados se conservan). */
export function eliminarRecurrente(db: Db, id: number) {
  obtenerRecurrente(db, id);
  db.delete(recurringRules).where(eq(recurringRules.id, id)).run();
}

/**
 * Registra (confirma) la ocurrencia pendiente como movimiento y avanza la regla a la siguiente
 * fecha programada. Se puede confirmar antes de su fecha, p. ej. cuando el salario llega antes.
 *
 * @param ajustes Monto, fecha o cuenta de esta ocurrencia si difieren de la regla. Sin fecha, se
 *   usa {@link fechaDeRegistro}.
 */
export function registrarOcurrencia(
  db: Db,
  id: number,
  ajustes: { amountCents?: number; date?: string; accountId?: number } = {},
) {
  const regla = obtenerRecurrente(db, id);
  const cuenta = ajustes.accountId ?? regla.accountId;
  exigirCuentaActiva(db, cuenta);

  const fecha = ajustes.date ?? fechaDeRegistro(regla.nextDate, hoy());
  // El mes contable se decide con la fecha programada: el salario del 30 que llega el 28 sigue
  // siendo el que financia el mes siguiente.
  const budgetMonth = mesContableDeIngreso(db, { type: regla.type, date: fecha }, regla.nextDate);

  const movimiento = db.transaction((tx) => {
    const creado = tx
      .insert(transactions)
      .values({
        type: regla.type,
        amountCents: ajustes.amountCents ?? regla.amountCents,
        accountId: cuenta,
        categoryId: regla.categoryId,
        date: fecha,
        budgetMonth,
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

/** Ingreso recurrente que ya puede haber llegado y espera la confirmación del usuario. */
export interface IngresoPorConfirmar {
  id: number;
  name: string;
  amountCents: number;
  accountName: string;
  /** Fecha programada de la ocurrencia. */
  expectedDate: string;
  /** Desde cuándo puede llegar. */
  windowStart: string;
  /** Días hasta la fecha programada (negativo si ya pasó). */
  daysLeft: number;
  mode: RecurringRule['mode'];
}

/**
 * Ingresos activos cuya ocurrencia ya entró en su ventana (`nextDate − earlyDays ≤ hoy`), incluidos
 * los atrasados: "¿Ya te llegó el salario?". Los automáticos solo aparecen antes de su fecha (ese
 * día se registran solos).
 */
export function ingresosPorConfirmar(db: Db, fechaHoy = hoy()): IngresoPorConfirmar[] {
  return db
    .select({ ...getTableColumns(recurringRules), accountName: accounts.name })
    .from(recurringRules)
    .innerJoin(accounts, eq(recurringRules.accountId, accounts.id))
    .where(and(eq(recurringRules.active, true), eq(recurringRules.type, 'income')))
    .orderBy(asc(recurringRules.nextDate))
    .all()
    .filter((r) => inicioVentana(r) <= fechaHoy && (r.mode === 'remind' || r.nextDate > fechaHoy))
    .map((r) => ({
      id: r.id,
      name: r.name,
      amountCents: r.amountCents,
      accountName: r.accountName,
      expectedDate: r.nextDate,
      windowStart: inicioVentana(r),
      daysLeft: diasEntre(fechaHoy, r.nextDate),
      mode: r.mode,
    }));
}

/** Proveedor del dashboard: `incomeToConfirm` (ingresos que esperan confirmación). */
export function ingresosPorConfirmarDashboard(db: Db) {
  return { incomeToConfirm: ingresosPorConfirmar(db) };
}

/** Nombres de los meses para los avisos. */
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Fecha corta para avisos: "15 de noviembre". */
function fechaAviso(fecha: string) {
  return `${Number(fecha.slice(8, 10))} de ${MESES[Number(fecha.slice(5, 7)) - 1]}`;
}

/**
 * Aviso de recordatorio de una regla según los días que faltan para su fecha, o null si ese día
 * no toca avisar:
 * - Inicio de la ventana, si puede llegar antes ("puede llegar desde hoy"), también en automáticos.
 * - Día anterior (solo si no puede llegar antes) y el mismo día, en modo recordatorio.
 * - Ingresos en modo recordatorio: un día después, si sigue sin confirmarse.
 */
export function avisoRecordatorio(
  regla: Pick<RecurringRule, 'name' | 'type' | 'amountCents' | 'nextDate' | 'earlyDays' | 'mode'>,
  dias: number,
): { title: string; body: string } | null {
  const ingreso = regla.type === 'income';
  const monto = formatearDinero(regla.amountCents);
  const fecha = fechaAviso(regla.nextDate);

  if (regla.earlyDays > 0 && dias === regla.earlyDays) {
    return {
      title: ingreso ? `${regla.name}: puede llegar desde hoy` : `${regla.name}: ya puedes pagarlo`,
      body:
        regla.mode === 'auto'
          ? `Esperado el ${fecha} (${monto}). Si llega antes, confírmalo; si no, se registra solo ese día.`
          : `Esperado el ${fecha} (${monto}). Confírmalo cuando lo veas en tu cuenta.`,
    };
  }
  if (regla.mode === 'auto') return null;
  if (dias === 1 && regla.earlyDays === 0) {
    return {
      title: `Mañana toca: ${regla.name}`,
      body: `${ingreso ? 'Ingreso' : 'Pago'} estimado de ${monto}. Regístralo con un toque.`,
    };
  }
  if (dias === 0) {
    return {
      title: `Hoy toca: ${regla.name}`,
      body: ingreso
        ? `¿Ya te llegó? Confírmalo con un toque (${monto}).`
        : `Pago estimado de ${monto}. Regístralo con un toque.`,
    };
  }
  if (dias === -1 && ingreso) {
    return {
      title: `${regla.name} sigue sin confirmar`,
      body: `Esperado el ${fecha}. Confírmalo cuando llegue o sáltalo si no llegará.`,
    };
  }
  return null;
}

/**
 * Proceso diario:
 * - Modo `auto`: registra todas las ocurrencias con fecha ≤ hoy y avisa cada una.
 * - Recordatorios según {@link avisoRecordatorio} (el de "puede llegar desde hoy" también aplica
 *   a los automáticos, que se pueden confirmar antes de su fecha).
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
        registrarOcurrencia(db, regla.id, { date: fecha });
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
    }

    const actual = obtenerRecurrente(db, regla.id);
    const dias = diasEntre(fechaHoy, actual.nextDate);
    const aviso = avisoRecordatorio(actual, dias);
    if (aviso) {
      await notificar(db, {
        type: 'recurring_due',
        ...aviso,
        url: actual.type === 'income' ? '/' : '/recurrentes',
        entityType: 'recurring',
        entityId: actual.id,
        dedupeKey: `recurring_due:${actual.id}:${actual.nextDate}:${dias}`,
      });
    }
  }
}
