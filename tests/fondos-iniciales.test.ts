/**
 * Pruebas de los fondos iniciales: ingresos de fin de mes que cuentan para el mes siguiente.
 *
 * - Lógica pura del mes contable (últimos días del mes, validación).
 * - Totales del mes (dashboard y reportes) con ingresos pasados al siguiente.
 * - Asignación automática según el ajuste, también en recurrentes y cobros de deudas.
 * - Pantalla de gestión: listado del mes anterior y cambio del mes de un ingreso.
 */
import { describe, expect, it } from 'vitest';
import { enUltimosDias, mesAutomatico, normalizarMesContable } from '../src/lib/budget-month.js';
import { mesSiguiente } from '../src/lib/dates.js';
import { sesionDePrueba } from './helpers.js';

describe('mes contable (lógica pura)', () => {
  it('reconoce los últimos días del mes, también en febrero', () => {
    expect(enUltimosDias('2026-11-30', 1)).toBe(true);
    expect(enUltimosDias('2026-11-26', 5)).toBe(true);
    expect(enUltimosDias('2026-11-25', 5)).toBe(false);
    expect(enUltimosDias('2026-02-24', 5)).toBe(true);
    expect(enUltimosDias('2026-11-30', 0)).toBe(false);
  });

  it('asigna el mes siguiente solo si está activado y aplica', () => {
    expect(mesAutomatico('2026-11-30', 5)).toBe('2026-12');
    expect(mesAutomatico('2026-12-31', 5)).toBe('2027-01');
    expect(mesAutomatico('2026-11-15', 5)).toBeNull();
    expect(mesAutomatico('2026-11-30', null)).toBeNull();
    expect(mesSiguiente('2026-12')).toBe('2027-01');
  });

  it('normaliza y valida el mes de un movimiento', () => {
    expect(normalizarMesContable('income', '2026-11-30', '2026-12')).toBe('2026-12');
    expect(normalizarMesContable('income', '2026-11-30', '2026-11')).toBeNull();
    expect(normalizarMesContable('income', '2026-11-30', null)).toBeNull();
    // Gastos y transferencias siempre cuentan en el mes de su fecha.
    expect(normalizarMesContable('expense', '2026-11-30', '2026-12')).toBeNull();
    expect(() => normalizarMesContable('income', '2026-11-30', '2027-01')).toThrow();
    expect(() => normalizarMesContable('income', '2026-11-30', '2026-10')).toThrow();
  });
});

/** Sesión con una cuenta de banco y las categorías Salario y Comida. */
async function preparar() {
  const sesion = await sesionDePrueba();
  const banco = (await sesion.pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
  const salario = await sesion.categoria('income', 'Salario');
  const comida = await sesion.categoria('expense', 'Comida');

  /** Registra un ingreso y devuelve el movimiento creado. */
  const ingreso = async (date: string, amountCents: number, extra: Record<string, unknown> = {}) =>
    (
      await sesion.pedir('POST', '/transactions', {
        type: 'income',
        amountCents,
        accountId: banco.id,
        categoryId: salario,
        date,
        ...extra,
      })
    ).body.data;

  return { ...sesion, banco, salario, comida, ingreso };
}

describe('totales del mes con fondos iniciales', () => {
  it('cuenta el salario del 30 como ingreso del mes siguiente', async () => {
    const { pedir, banco, comida, ingreso } = await preparar();
    await ingreso('2026-11-30', 80_000, { budgetMonth: '2026-12' });
    await ingreso('2026-11-15', 50_000);
    await ingreso('2026-12-15', 50_000);
    await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 40_000,
      accountId: banco.id,
      categoryId: comida,
      date: '2026-12-05',
    });

    const resumen = (await pedir('GET', '/dashboard?month=2026-12')).body.data;
    expect(resumen.currentMonth).toEqual({
      incomeCents: 130_000,
      expenseCents: 40_000,
      openingFundsCents: 80_000,
      carriedOverCents: 0,
    });
    expect(resumen.previousMonth).toMatchObject({ incomeCents: 50_000, carriedOverCents: 80_000 });

    // El saldo de la cuenta no cambia: la fecha real se conserva.
    const cuentas = (await pedir('GET', '/accounts')).body.data;
    expect(cuentas[0].balanceCents).toBe(80_000 + 50_000 + 50_000 - 40_000);
  });

  it('rechaza meses no permitidos e ignora el mes en los gastos', async () => {
    const { pedir, banco, comida, salario } = await preparar();
    const invalido = await pedir('POST', '/transactions', {
      type: 'income',
      amountCents: 1_000,
      accountId: banco.id,
      categoryId: salario,
      date: '2026-11-30',
      budgetMonth: '2027-01',
    });
    expect(invalido.status).toBe(400);

    const gasto = await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 1_000,
      accountId: banco.id,
      categoryId: comida,
      date: '2026-11-30',
      budgetMonth: '2026-12',
    });
    expect(gasto.body.data.budgetMonth).toBeNull();
  });
});

describe('asignación automática', () => {
  it('pasa al mes siguiente los ingresos de los últimos días si está activada', async () => {
    const { pedir, ingreso } = await preparar();
    // Desactivada por defecto.
    expect((await ingreso('2026-11-30', 1_000)).budgetMonth).toBeNull();

    const ajustes = await pedir('PATCH', '/settings', { openingFunds: { lastDays: 5 } });
    expect(ajustes.body.data.openingFunds).toEqual({ lastDays: 5 });

    expect((await ingreso('2026-11-26', 1_000)).budgetMonth).toBe('2026-12');
    expect((await ingreso('2026-11-25', 1_000)).budgetMonth).toBeNull();
    // Se puede rechazar en un ingreso puntual.
    expect((await ingreso('2026-11-28', 1_000, { budgetMonth: null })).budgetMonth).toBeNull();
  });

  it('usa la fecha programada del recurrente aunque llegue antes', async () => {
    const { pedir, banco, salario } = await preparar();
    await pedir('PATCH', '/settings', { openingFunds: { lastDays: 2 } });
    const regla = (
      await pedir('POST', '/recurring', {
        name: 'Salario',
        type: 'income',
        amountCents: 60_000,
        accountId: banco.id,
        categoryId: salario,
        frequency: 'semimonthly',
        nextDate: '2026-11-30',
        earlyDays: 3,
      })
    ).body.data;

    // Llegó el 27 (fuera de los últimos 2 días), pero es el salario del 30.
    const registro = await pedir('POST', `/recurring/${regla.id}/register`, { date: '2026-11-27' });
    expect(registro.status).toBeLessThan(300);
    const movimiento = (await pedir('GET', `/transactions/${registro.body.data.transactionId}`)).body.data;
    expect(movimiento).toMatchObject({ date: '2026-11-27', budgetMonth: '2026-12' });

    // El siguiente (15 de diciembre) cuenta en su propio mes.
    const siguiente = await pedir('POST', `/recurring/${regla.id}/register`, { date: '2026-12-15' });
    const movimiento2 = (await pedir('GET', `/transactions/${siguiente.body.data.transactionId}`)).body.data;
    expect(movimiento2.budgetMonth).toBeNull();
  });

  it('aplica también a los cobros de deudas de fin de mes', async () => {
    const { pedir, banco } = await preparar();
    await pedir('PATCH', '/settings', { openingFunds: { lastDays: 3 } });
    const deuda = (
      await pedir('POST', '/debts', {
        name: 'Préstamo a Ana',
        counterparty: 'Ana',
        direction: 'owed_to_me',
        type: 'personal',
        originalAmountCents: 10_000,
        originalStartDate: '2026-10-01',
        frequency: 'single',
      })
    ).body.data;
    await pedir('POST', `/debts/${deuda.id}/payments`, { amountCents: 5_000, accountId: banco.id, date: '2026-11-29' });

    const fondos = (await pedir('GET', '/transactions/opening-funds?month=2026-12')).body.data;
    expect(fondos.totalCents).toBe(5_000);
  });
});

describe('gestión de fondos iniciales', () => {
  it('lista los ingresos del mes anterior y permite pasarlos o regresarlos', async () => {
    const { pedir, banco, comida, ingreso } = await preparar();
    const salario = await ingreso('2026-11-30', 80_000);
    const proyecto = await ingreso('2026-11-28', 30_000, { description: 'Proyecto web' });
    await ingreso('2026-12-01', 1_000);

    let fondos = (await pedir('GET', '/transactions/opening-funds?month=2026-12')).body.data;
    expect(fondos).toMatchObject({ month: '2026-12', previousMonth: '2026-11', totalCents: 0, lastDays: null });
    expect(fondos.items.map((i: { id: number }) => i.id)).toEqual([salario.id, proyecto.id]);

    await pedir('PATCH', `/transactions/${salario.id}/budget-month`, { budgetMonth: '2026-12' });
    await pedir('PATCH', `/transactions/${proyecto.id}/budget-month`, { budgetMonth: '2026-12' });
    fondos = (await pedir('GET', '/transactions/opening-funds?month=2026-12')).body.data;
    expect(fondos.totalCents).toBe(110_000);
    expect(fondos.items.every((i: { counts: boolean }) => i.counts)).toBe(true);

    // Regresarlo a su mes.
    await pedir('PATCH', `/transactions/${proyecto.id}/budget-month`, { budgetMonth: null });
    fondos = (await pedir('GET', '/transactions/opening-funds?month=2026-12')).body.data;
    expect(fondos.totalCents).toBe(80_000);

    // Solo ingresos.
    const gasto = (
      await pedir('POST', '/transactions', {
        type: 'expense',
        amountCents: 1_000,
        accountId: banco.id,
        categoryId: comida,
        date: '2026-11-30',
      })
    ).body.data;
    const rechazo = await pedir('PATCH', `/transactions/${gasto.id}/budget-month`, { budgetMonth: '2026-12' });
    expect(rechazo.status).toBe(400);
  });

  it('conserva el mes al editar y lo quita si deja de ser válido', async () => {
    const { pedir, ingreso } = await preparar();
    const salario = await ingreso('2026-11-30', 80_000, { budgetMonth: '2026-12' });

    const editado = await pedir('PATCH', `/transactions/${salario.id}`, { amountCents: 81_000 });
    expect(editado.body.data.budgetMonth).toBe('2026-12');

    // Al moverlo a diciembre, "diciembre" ya es su propio mes.
    const movido = await pedir('PATCH', `/transactions/${salario.id}`, { date: '2026-12-02' });
    expect(movido.body.data.budgetMonth).toBeNull();
  });
});
