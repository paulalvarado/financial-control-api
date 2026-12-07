/**
 * Pruebas de integración del núcleo financiero (fase 2): cuentas, categorías, movimientos,
 * deudas y dashboard, a través de la API HTTP con una base en memoria.
 */
import { describe, expect, it } from 'vitest';
import { hoy } from '../src/lib/dates.js';
import { sesionDePrueba } from './helpers.js';

describe('rutas privadas', () => {
  it('exigen sesión', async () => {
    const { app } = await sesionDePrueba();
    for (const ruta of ['/dashboard', '/accounts', '/categories', '/transactions', '/debts']) {
      expect((await app.request(`/api/v1${ruta}`)).status).toBe(401);
    }
  });
});

describe('cuentas y movimientos', () => {
  it('calcula el saldo desde los movimientos, incluidas transferencias', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 100_000 })).body
      .data;
    const efectivo = (await pedir('POST', '/accounts', { name: 'Efectivo', type: 'cash' })).body.data;
    const comida = await categoria('expense', 'Comida');
    const salario = await categoria('income', 'Salario');

    await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 2_500,
      accountId: banco.id,
      categoryId: comida,
      date: hoy(),
    });
    await pedir('POST', '/transactions', {
      type: 'income',
      amountCents: 50_000,
      accountId: banco.id,
      categoryId: salario,
      date: hoy(),
    });
    await pedir('POST', '/transactions', {
      type: 'transfer',
      amountCents: 10_000,
      accountId: banco.id,
      toAccountId: efectivo.id,
      date: hoy(),
    });

    const cuentas = (await pedir('GET', '/accounts')).body.data;
    expect(cuentas.find((c: { id: number }) => c.id === banco.id).balanceCents).toBe(100_000 - 2_500 + 50_000 - 10_000);
    expect(cuentas.find((c: { id: number }) => c.id === efectivo.id).balanceCents).toBe(10_000);
  });

  it('valida la coherencia del movimiento', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const salario = await categoria('income', 'Salario');

    const sinCategoria = await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 100,
      accountId: banco.id,
      date: hoy(),
    });
    expect(sinCategoria.status).toBe(400);
    expect(sinCategoria.body.error?.details).toHaveProperty('categoryId');

    const tipoCruzado = await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 100,
      accountId: banco.id,
      categoryId: salario,
      date: hoy(),
    });
    expect(tipoCruzado.status).toBe(400);

    const transferenciaMisma = await pedir('POST', '/transactions', {
      type: 'transfer',
      amountCents: 100,
      accountId: banco.id,
      toAccountId: banco.id,
      date: hoy(),
    });
    expect(transferenciaMisma.status).toBe(400);
  });

  it('pagina con cursor, filtra, borra y restaura', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const comida = await categoria('expense', 'Comida');
    for (let i = 1; i <= 5; i++) {
      await pedir('POST', '/transactions', {
        type: 'expense',
        amountCents: i * 100,
        accountId: banco.id,
        categoryId: comida,
        date: `2026-11-0${i}`,
        description: i === 3 ? 'Uber al trabajo' : `Gasto ${i}`,
      });
    }

    const pagina1 = (await pedir('GET', '/transactions?limit=2')).body.data;
    expect(pagina1.items.map((t: { date: string }) => t.date)).toEqual(['2026-11-05', '2026-11-04']);
    const pagina2 = (await pedir('GET', `/transactions?limit=2&cursor=${pagina1.nextCursor}`)).body.data;
    expect(pagina2.items.map((t: { date: string }) => t.date)).toEqual(['2026-11-03', '2026-11-02']);

    const busqueda = (await pedir('GET', '/transactions?q=uber')).body.data;
    expect(busqueda.items).toHaveLength(1);
    expect(busqueda.items[0].categoryName).toBe('Comida');

    const id = busqueda.items[0].id;
    await pedir('DELETE', `/transactions/${id}`);
    expect((await pedir('GET', '/transactions?q=uber')).body.data.items).toHaveLength(0);
    await pedir('POST', `/transactions/${id}/restore`, {});
    expect((await pedir('GET', '/transactions?q=uber')).body.data.items).toHaveLength(1);

    expect((await pedir('GET', '/transactions/suggest-category?q=uber')).body.data.categoryId).toBe(comida);
  });

  it('ajusta el saldo con un movimiento de ajuste y no deja borrar cuentas con movimientos', async () => {
    const { pedir } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 1_000 })).body
      .data;
    const ajustada = (await pedir('POST', `/accounts/${banco.id}/adjust`, { realBalanceCents: 1_750 })).body.data;
    expect(ajustada.balanceCents).toBe(1_750);
    expect((await pedir('DELETE', `/accounts/${banco.id}`)).status).toBe(409);
  });
});

describe('categorías', () => {
  it('reasigna movimientos al eliminar y protege las de sistema', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const nueva = (await pedir('POST', '/categories', { name: 'Mascotas', kind: 'expense', icon: 'paw-print' })).body
      .data;
    await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 900,
      accountId: banco.id,
      categoryId: nueva.id,
      date: hoy(),
    });

    expect((await pedir('DELETE', `/categories/${nueva.id}`)).status).toBe(409);
    const otros = await categoria('expense', 'Otros gastos');
    expect((await pedir('DELETE', `/categories/${nueva.id}?reassignTo=${otros}`)).status).toBe(200);
    expect((await pedir('GET', `/transactions?categoryId=${otros}`)).body.data.items).toHaveLength(1);

    const sistema = await categoria('expense', 'Pago de deudas');
    expect((await pedir('PATCH', `/categories/${sistema}`, { name: 'X' })).status).toBe(403);
    expect((await pedir('POST', '/categories', { name: 'comida', kind: 'expense' })).status).toBe(409);
  });
});

describe('deudas', () => {
  it('registra una deuda existente, pagos con desglose y la marca pagada al saldarla', async () => {
    const { pedir } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 1_000_000 }))
      .body.data;

    const creada = await pedir('POST', '/debts', {
      name: 'Préstamo auto',
      originalAmountCents: 888_000,
      originalStartDate: '2025-05-10',
      trackingStartDate: '2026-11-01',
      balanceAtTrackingStartCents: 30_000,
      annualInterestRateBp: 1250,
      installmentCents: 18_500,
      dueDay: 22,
      totalInstallments: 48,
      installmentsPaidBefore: 18,
    });
    expect(creada.status).toBe(201);
    const deuda = creada.body.data;
    expect(deuda.balanceCents).toBe(30_000);
    expect(deuda.installmentsPaid).toBe(18);
    expect(deuda.nextDueDate).toBe('2026-11-22');
    expect(deuda.projection.remainingInstallments).toBe(2);

    const conPago = await pedir('POST', `/debts/${deuda.id}/payments`, {
      date: '2026-11-20',
      amountCents: 18_500,
      interestCents: 500,
      accountId: banco.id,
    });
    expect(conPago.status).toBe(201);
    expect(conPago.body.data.balanceCents).toBe(30_000 - 18_000);
    expect(conPago.body.data.payments[0].principalCents).toBe(18_000);

    // El pago generó un gasto en la cuenta y no se puede editar desde movimientos.
    const movimientos = (await pedir('GET', '/transactions?source=debt_payment')).body.data.items;
    expect(movimientos).toHaveLength(1);
    expect((await pedir('DELETE', `/transactions/${movimientos[0].id}`)).status).toBe(409);

    const saldada = await pedir('POST', `/debts/${deuda.id}/payments`, {
      date: '2026-12-22',
      amountCents: 12_000,
      accountId: banco.id,
    });
    expect(saldada.body.data.status).toBe('paid');
    expect(saldada.body.data.nextDueDate).toBeNull();

    // Anular el último pago la reactiva.
    const reactivada = await pedir('DELETE', `/debts/${deuda.id}/payments/${saldada.body.data.payments[0].id}`);
    expect(reactivada.body.data.status).toBe('active');
    expect(reactivada.body.data.balanceCents).toBe(12_000);
  });

  it('valida el desglose del pago y simula abonos extra', async () => {
    const { pedir } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const deuda = (
      await pedir('POST', '/debts', {
        name: 'Tarjeta',
        type: 'credit_card',
        originalAmountCents: 200_000,
        originalStartDate: '2026-10-01',
        annualInterestRateBp: 3000,
        installmentCents: 20_000,
      })
    ).body.data;

    const malDesglose = await pedir('POST', `/debts/${deuda.id}/payments`, {
      date: '2026-11-01',
      amountCents: 10_000,
      principalCents: 9_000,
      interestCents: 500,
      accountId: banco.id,
    });
    expect(malDesglose.status).toBe(400);

    const simulacion = (await pedir('GET', `/debts/${deuda.id}/simulate?extraCents=10000`)).body.data;
    expect(simulacion.installmentsSaved).toBeGreaterThan(0);
    expect(simulacion.interestSavedCents).toBeGreaterThan(0);
  });
});

describe('dashboard', () => {
  it('resume patrimonio, mes actual, deudas y próximos pagos', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 50_000 })).body
      .data;
    await pedir('POST', '/accounts', {
      name: 'Ahorro oculto',
      type: 'savings',
      initialBalanceCents: 9_999,
      includeInTotal: false,
    });
    await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 5_000,
      accountId: banco.id,
      categoryId: await categoria('expense', 'Comida'),
      date: hoy(),
    });
    await pedir('POST', `/accounts/${banco.id}/adjust`, { realBalanceCents: 60_000 });

    const resumen = (await pedir('GET', '/dashboard')).body.data;
    expect(resumen.netWorthCents).toBe(60_000);
    // El ajuste de saldo no cuenta como ingreso del mes.
    expect(resumen.currentMonth).toEqual({
      incomeCents: 0,
      expenseCents: 5_000,
      openingFundsCents: 0,
      carriedOverCents: 0,
    });
    expect(resumen.recentTransactions.length).toBeGreaterThan(0);
  });
});
