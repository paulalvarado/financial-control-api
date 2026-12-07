/**
 * Mes contable de los ingresos ("fondos iniciales").
 *
 * Un ingreso que llega a fin de mes (el salario del 30, un pago de proyecto del 29) suele
 * financiar el mes siguiente. Cada ingreso guarda en `budget_month` el mes al que corresponde
 * cuando difiere del de su fecha; `null` significa "el mismo mes de la fecha". La fecha real no
 * cambia, así que los saldos de las cuentas no se ven afectados: solo los totales mensuales.
 *
 * Reglas:
 * - Solo los ingresos pueden pasar al mes siguiente (nunca a otro mes ni hacia atrás).
 * - La asignación automática usa los "últimos N días del mes" (y no un día fijo) para que el fin
 *   de mes de febrero (28 o 29) se comporte igual que el 30 o el 31.
 */
import { diasEntre, finDeMes, mesDe, mesSiguiente } from './dates.js';
import { errorValidacion } from './errors.js';

/** Máximo de días al final del mes que se pueden configurar para la asignación automática. */
export const MAX_DIAS_FONDOS_INICIALES = 15;

/**
 * true si la fecha cae en los últimos `ultimosDias` días de su mes.
 *
 * @example enUltimosDias('2026-11-30', 1) → true; enUltimosDias('2026-11-26', 5) → true;
 *   enUltimosDias('2026-11-25', 5) → false
 */
export function enUltimosDias(fecha: string, ultimosDias: number): boolean {
  return ultimosDias > 0 && diasEntre(fecha, finDeMes(fecha)) < ultimosDias;
}

/**
 * Mes que le corresponde automáticamente a un ingreso según la configuración.
 *
 * @param fecha Fecha de referencia (la real o, en un recurrente, la programada).
 * @param ultimosDias Días al final del mes cuyos ingresos pasan al siguiente; null = desactivado.
 * @returns El mes siguiente si aplica; null si el ingreso corresponde a su propio mes.
 */
export function mesAutomatico(fecha: string, ultimosDias: number | null): string | null {
  if (!ultimosDias || !enUltimosDias(fecha, ultimosDias)) return null;
  return mesSiguiente(mesDe(fecha));
}

/**
 * Valida y normaliza el mes contable de un movimiento.
 *
 * - Gastos y transferencias: siempre null.
 * - Ingresos: null o el mismo mes de la fecha → null; el mes siguiente → ese mes.
 *
 * @throws 400 si se pide un mes distinto del de la fecha o del siguiente.
 */
export function normalizarMesContable(tipo: string, fecha: string, mes: string | null | undefined): string | null {
  if (tipo !== 'income' || !mes || mes === mesDe(fecha)) return null;
  if (mes === mesSiguiente(mesDe(fecha))) return mes;
  throw errorValidacion('Un ingreso solo puede contar para su mes o para el siguiente', {
    budgetMonth: 'Mes no permitido',
  });
}
