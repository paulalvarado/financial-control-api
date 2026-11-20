/**
 * Job diario de alertas (ALERTS_CRON, por defecto 08:00 en APP_TIMEZONE):
 *  1. Cuotas de deudas que vencen en los días configurados (por defecto en 3 días y el mismo día).
 *  2. Recurrentes: registra los automáticos y recuerda los manuales.
 *  3. El día 1 de cada mes: resumen del mes anterior.
 *
 * Todas las alertas llevan `dedupeKey`, así ejecutar el job dos veces no duplica avisos.
 */
import type { Db } from '../db/client.js';
import { diasEntre, hoy, mesAnterior, mesDe } from '../lib/dates.js';
import { logger } from '../lib/logger.js';
import { formatearDinero } from '../lib/money.js';
import { totalesDelMes } from '../modules/dashboard/dashboard.service.js';
import { listarDeudas } from '../modules/debts/debts.service.js';
import { notificar } from '../modules/notifications/notifications.service.js';
import { procesarRecurrentes } from '../modules/recurring/recurring.service.js';
import { leerAjuste } from '../modules/settings/settings.service.js';

/** Nombres de meses para el resumen mensual. */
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

/** Texto relativo del vencimiento: "hoy", "mañana", "en 3 días". */
function cuando(dias: number) {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  return `en ${dias} días`;
}

/**
 * Avisa las cuotas de deudas activas que vencen dentro de los días configurados.
 */
export async function alertarCuotas(db: Db, fechaHoy = hoy()) {
  const diasAviso = leerAjuste<number[]>(db, 'debt_reminder_days');
  for (const deuda of listarDeudas(db, { status: 'active' })) {
    if (!deuda.nextDueDate) continue;
    const dias = diasEntre(fechaHoy, deuda.nextDueDate);
    if (!diasAviso.includes(dias)) continue;

    const monto = deuda.installmentCents ? Math.min(deuda.installmentCents, deuda.balanceCents) : null;
    const debo = deuda.direction === 'i_owe';
    await notificar(db, {
      type: 'debt_due',
      title: debo ? `Cuota ${cuando(dias)}: ${deuda.name}` : `Cobro ${cuando(dias)}: ${deuda.name}`,
      body: monto
        ? `${debo ? 'Vence' : 'Te deben'} ${formatearDinero(monto)}. Toca para registrar el ${debo ? 'pago' : 'cobro'}.`
        : `Vence ${cuando(dias)}. Toca para registrar el ${debo ? 'pago' : 'cobro'}.`,
      url: `/deudas/${deuda.id}`,
      entityType: 'debt',
      entityId: deuda.id,
      dedupeKey: `debt_due:${deuda.id}:${deuda.nextDueDate}:${dias}`,
    });
  }
}

/**
 * El día 1 de cada mes envía el resumen de ingresos y gastos del mes anterior.
 */
export async function resumenMensual(db: Db, fechaHoy = hoy()) {
  if (!fechaHoy.endsWith('-01')) return;
  const mes = mesAnterior(mesDe(fechaHoy));
  const { incomeCents, expenseCents } = totalesDelMes(db, mes);
  if (incomeCents === 0 && expenseCents === 0) return;

  const nombreMes = MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
  const balance = incomeCents - expenseCents;
  await notificar(db, {
    type: 'monthly_summary',
    title: `Resumen de ${nombreMes}`,
    body: `Ingresaste ${formatearDinero(incomeCents)} y gastaste ${formatearDinero(expenseCents)}. ${
      balance >= 0
        ? `Ahorraste ${formatearDinero(balance)}.`
        : `Gastaste ${formatearDinero(-balance)} más de lo que ingresó.`
    }`,
    url: '/reportes',
    dedupeKey: `monthly_summary:${mes}`,
  });
}

/**
 * Ejecuta todas las alertas diarias. Un fallo en una parte no impide las demás.
 */
export async function ejecutarAlertasDiarias(db: Db, fechaHoy = hoy()) {
  const tareas: [string, () => Promise<void>][] = [
    ['cuotas', () => alertarCuotas(db, fechaHoy)],
    ['recurrentes', () => procesarRecurrentes(db, fechaHoy)],
    ['resumen mensual', () => resumenMensual(db, fechaHoy)],
  ];
  for (const [nombre, tarea] of tareas) {
    try {
      await tarea();
    } catch (e) {
      logger.error(`Falló la alerta diaria: ${nombre}`, { error: e instanceof Error ? e.message : String(e) });
    }
  }
  logger.info('Alertas diarias ejecutadas', { fecha: fechaHoy });
}
