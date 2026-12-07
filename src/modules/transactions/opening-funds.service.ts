/**
 * Servicio de fondos iniciales: los ingresos del mes anterior que el usuario usa en el mes
 * indicado (el salario del 30, un pago de proyecto que cayó el 29…).
 *
 * La pantalla de gestión muestra todos los ingresos del mes anterior y cuáles ya cuentan para
 * el mes indicado; cada uno se pasa o se regresa con `asignarMesContable`.
 */
import { and, between, desc, eq, isNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { transactions } from '../../db/schema/index.js';
import { hoy, mesAnterior, mesDe, rangoMes } from '../../lib/dates.js';
import { diasFondosIniciales } from '../settings/settings.service.js';
import { consultaDetalle } from './transactions.service.js';

/**
 * Ingresos del mes anterior a `mes` y cuáles cuentan como fondos iniciales de `mes`.
 * Excluye borrados y ajustes de saldo (no son ingresos reales).
 *
 * @param mes Mes `YYYY-MM` (por defecto el actual).
 * @returns `{ month, previousMonth, totalCents, lastDays, items }`; cada item lleva `counts`.
 */
export function fondosIniciales(db: Db, mes: string = mesDe(hoy())) {
  const anterior = mesAnterior(mes);
  const { desde, hasta } = rangoMes(anterior);

  const items = consultaDetalle(db)
    .where(
      and(
        isNull(transactions.deletedAt),
        eq(transactions.type, 'income'),
        ne(transactions.source, 'adjustment'),
        between(transactions.date, desde, hasta),
      ),
    )
    .orderBy(desc(transactions.date), desc(transactions.id))
    .all()
    .map((movimiento) => ({ ...movimiento, counts: movimiento.budgetMonth === mes }));

  return {
    month: mes,
    previousMonth: anterior,
    totalCents: items.filter((i) => i.counts).reduce((total, i) => total + i.amountCents, 0),
    lastDays: diasFondosIniciales(db),
    items,
  };
}
