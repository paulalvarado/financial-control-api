/**
 * Pruebas de deseos (compras planificadas) y de efectivo:
 * - Lógica pura del plan (ahorro al contado, cuotas, fecha objetivo y recomendación).
 * - API de deseos: aportes, capacidad de ahorro, plan y registro de la compra.
 * - Retiros y depósitos de efectivo con comisión, y efectivo en el dashboard.
 */
import { describe, expect, it } from 'vitest';
import { hoy, sumarMeses } from '../src/lib/dates.js';
import {
  armarPlanDeseo,
  cuotaFija,
  fechaTrasPeriodos,
  montoPorPeriodo,
  periodosHasta,
  planContado,
  planCuotas,
  planParaFecha,
} from '../src/lib/wish-plan.js';
import { sesionDePrueba } from './helpers.js';

describe('plan de deseos (lógica pura)', () => {
  it('convierte el monto mensual a cada frecuencia sin pasarse', () => {
    expect(montoPorPeriodo(30_000, 'monthly')).toBe(30_000);
    expect(montoPorPeriodo(30_000, 'semimonthly')).toBe(15_000); // 360,000 / 24
    expect(montoPorPeriodo(30_000, 'weekly')).toBe(6_923); // 360,000 / 52
    expect(montoPorPeriodo(30_000, 'daily')).toBe(986); // 360,000 / 365
    expect(montoPorPeriodo(-5_000, 'monthly')).toBe(0);
  });

  it('calcula cuánto ahorrar para comprar al contado, en partes iguales', () => {
    expect(planContado(50_000, 10_000, 'monthly', '2026-11-23')).toEqual({
      periodos: 5,
      montoPorPeriodoCentavos: 10_000,
      fechaEstimada: '2027-04-23',
    });
    // $250 con hasta $100 por semana: 3 semanas de $83.34.
    expect(planContado(25_000, 10_000, 'weekly', '2026-11-23')).toEqual({
      periodos: 3,
      montoPorPeriodoCentavos: 8_334,
      fechaEstimada: '2026-12-14',
    });
    expect(planContado(0, 10_000, 'monthly', '2026-11-23')?.periodos).toBe(0);
    expect(planContado(50_000, 0, 'monthly', '2026-11-23')).toBeNull();
    // Más de 10 años: no alcanzable.
    expect(planContado(10_000_000, 1_000, 'monthly', '2026-11-23')).toBeNull();
  });

  it('elige el menor número de cuotas sin intereses que cabe en el presupuesto', () => {
    const plan = planCuotas(50_000, null, 12_000, 'monthly', '2026-11-23');
    expect(plan).toMatchObject({ cuotas: 5, cuotaCentavos: 10_000, totalCentavos: 50_000, interesCentavos: 0 });
    expect(plan?.fechaUltimaCuota).toBe('2027-04-23');
  });

  it('elige el plazo con interés (amortización francesa)', () => {
    // $1,000 al 24 % anual (2 % mensual) pagando hasta $100 al mes → 12 cuotas de $94.56.
    expect(cuotaFija(100_000, 0.02, 12)).toBe(9_456);
    const plan = planCuotas(100_000, 2_400, 10_000, 'monthly', '2026-11-23');
    expect(plan).toMatchObject({ cuotas: 12, cuotaCentavos: 9_456, totalCentavos: 113_472, interesCentavos: 13_472 });
    // Con 11 cuotas la cuota ($102.18) ya no cabe.
    expect(cuotaFija(100_000, 0.02, 11)).toBeGreaterThan(10_000);
    // Si lo que se puede pagar no cubre ni el interés, no hay plan.
    expect(planCuotas(100_000, 2_400, 1_500, 'monthly', '2026-11-23')).toBeNull();
  });

  it('calcula el aporte necesario para una fecha objetivo', () => {
    // Días de pago del 23-nov al 24-dic: 30-nov y 15-dic.
    expect(periodosHasta('2026-11-23', '2026-12-24', 'semimonthly')).toBe(2);
    expect(fechaTrasPeriodos('2026-11-23', 'semimonthly', 3)).toBe('2026-12-31');
    expect(periodosHasta('2026-11-23', '2027-05-23', 'monthly')).toBe(6);
    expect(periodosHasta('2026-11-23', '2026-11-20', 'daily')).toBe(0);
    expect(planParaFecha(60_000, 12_000, 'monthly', '2026-11-23', '2027-05-23')).toEqual({
      periodos: 6,
      montoPorPeriodoCentavos: 10_000,
      alcanzable: true,
    });
    expect(planParaFecha(60_000, 8_000, 'monthly', '2026-11-23', '2027-05-23')?.alcanzable).toBe(false);
  });

  it('recomienda según lo ahorrado, la tasa y la capacidad', () => {
    const base = { precioCentavos: 50_000, hoy: '2026-11-23', presupuestoMensualCentavos: 10_000 };
    expect(armarPlanDeseo({ ...base, ahorradoCentavos: 50_000, tasaAnualBp: null }).recomendacion.tipo).toBe('buy_now');
    expect(armarPlanDeseo({ ...base, ahorradoCentavos: 0, tasaAnualBp: 0 }).recomendacion.tipo).toBe('installments');

    const conInteres = armarPlanDeseo({ ...base, ahorradoCentavos: 10_000, tasaAnualBp: 3_000 });
    expect(conInteres.recomendacion.tipo).toBe('save');
    expect(conInteres.recomendacion.interesEvitadoCentavos).toBeGreaterThan(0);
    expect(conInteres.restanteCentavos).toBe(40_000);
    expect(conInteres.opciones.map((o) => o.frecuencia)).toEqual(['daily', 'weekly', 'semimonthly', 'monthly']);

    expect(
      armarPlanDeseo({ ...base, ahorradoCentavos: 0, tasaAnualBp: null, presupuestoMensualCentavos: 0 }).recomendacion
        .tipo,
    ).toBe('no_capacity');
  });
});

describe('deseos (API)', () => {
  it('lleva lo ahorrado con aportes y valida los datos', async () => {
    const { pedir } = await sesionDePrueba();
    const creado = await pedir('POST', '/wishes', { name: 'Consola', priceCents: 50_000, annualInterestRateBp: 0 });
    expect(creado.status).toBe(201);
    expect(creado.body.data).toMatchObject({ savedCents: 0, remainingCents: 50_000, status: 'active' });

    const id = creado.body.data.id;
    await pedir('POST', `/wishes/${id}/contributions`, { amountCents: 10_000 });
    const conAporte = await pedir('POST', `/wishes/${id}/contributions`, { amountCents: 5_000, date: hoy() });
    expect(conAporte.body.data).toMatchObject({ savedCents: 15_000, remainingCents: 35_000, percentSaved: 30 });
    expect(conAporte.body.data.contributions).toHaveLength(2);

    const aporteId = conAporte.body.data.contributions[0].id;
    const sinAporte = await pedir('DELETE', `/wishes/${id}/contributions/${aporteId}`);
    expect(sinAporte.body.data.contributionCount).toBe(1);

    expect((await pedir('POST', '/wishes', { name: 'X', priceCents: 0 })).status).toBe(400);
    expect((await pedir('POST', '/wishes', { name: 'X', priceCents: 100, url: 'ftp://x' })).status).toBe(400);
    expect((await pedir('PATCH', `/wishes/${id}`, { status: 'purchased' })).status).toBe(400);
  });

  it('cada aporte transfiere a la cuenta de ahorro y quitarlo lo devuelve', async () => {
    const { pedir } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 100_000 })).body
      .data;
    const ahorro = (await pedir('POST', '/accounts', { name: 'Ahorro', type: 'savings' })).body.data;
    const tarjeta = (await pedir('POST', '/accounts', { name: 'Tarjeta', type: 'credit_card' })).body.data;
    const deseo = (await pedir('POST', '/wishes', { name: 'Consola', priceCents: 50_000 })).body.data;
    const saldo = async (id: number) => (await pedir('GET', `/accounts/${id}`)).body.data.balanceCents;

    // Sin cuenta de ahorro no se puede indicar el origen; sin origen el aporte es virtual.
    expect((await pedir('GET', '/wishes/savings')).body.data).toMatchObject({ account: null, reservedCents: 0 });
    const sinCuenta = await pedir('POST', `/wishes/${deseo.id}/contributions`, {
      amountCents: 1_000,
      fromAccountId: banco.id,
    });
    expect(sinCuenta.status).toBe(400);

    expect((await pedir('PUT', '/wishes/savings', { accountId: tarjeta.id })).status).toBe(400);
    const elegida = await pedir('PUT', '/wishes/savings', { accountId: ahorro.id });
    expect(elegida.body.data).toMatchObject({ account: { id: ahorro.id, balanceCents: 0 }, reservedCents: 0 });

    // Desde el banco: crea la transferencia Banco → Ahorro.
    const aporte = await pedir('POST', `/wishes/${deseo.id}/contributions`, {
      amountCents: 15_000,
      fromAccountId: banco.id,
    });
    expect(aporte.status).toBe(201);
    expect(aporte.body.data.savedCents).toBe(15_000);
    expect(aporte.body.data.contributions[0]).toMatchObject({ fromAccountId: banco.id, fromAccountName: 'Banco' });
    expect(await saldo(banco.id)).toBe(85_000);
    expect(await saldo(ahorro.id)).toBe(15_000);
    const transferencia = (await pedir('GET', `/transactions/${aporte.body.data.contributions[0].transactionId}`)).body
      .data;
    expect(transferencia).toMatchObject({ type: 'transfer', toAccountId: ahorro.id, description: 'Ahorro: Consola' });

    // Dinero que ya estaba en la cuenta de ahorro: no se mueve nada.
    const yaEstaba = await pedir('POST', `/wishes/${deseo.id}/contributions`, {
      amountCents: 5_000,
      fromAccountId: ahorro.id,
    });
    expect(yaEstaba.body.data.contributions[0].transactionId).toBeNull();
    expect(await saldo(ahorro.id)).toBe(15_000);
    expect((await pedir('GET', '/wishes/savings')).body.data).toMatchObject({
      reservedCents: 20_000,
      freeCents: -5_000,
    });

    // Quitar el aporte anula su transferencia: el dinero vuelve al banco.
    const conTransferencia = aporte.body.data.contributions[0].id;
    await pedir('DELETE', `/wishes/${deseo.id}/contributions/${conTransferencia}`);
    expect(await saldo(banco.id)).toBe(100_000);
    expect(await saldo(ahorro.id)).toBe(0);

    // Si la cuenta se archiva deja de usarse.
    await pedir('PATCH', `/accounts/${ahorro.id}`, { archived: true });
    expect((await pedir('GET', '/wishes/savings')).body.data.account).toBeNull();
  });

  it('estima la capacidad de ahorro y arma el plan por frecuencia', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const salario = await categoria('income', 'Salario');
    const comida = await categoria('expense', 'Comida');
    const mesPasado = sumarMeses(hoy(), -1);
    await pedir('POST', '/transactions', {
      type: 'income',
      amountCents: 100_000,
      accountId: banco.id,
      categoryId: salario,
      date: mesPasado,
    });
    await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 60_000,
      accountId: banco.id,
      categoryId: comida,
      date: mesPasado,
    });
    // El salario es quincenal (15 y fin de mes): el plan recomienda por quincena.
    await pedir('POST', '/recurring', {
      name: 'Salario',
      type: 'income',
      amountCents: 50_000,
      accountId: banco.id,
      categoryId: salario,
      frequency: 'semimonthly',
      nextDate: hoy(),
    });

    const capacidad = (await pedir('GET', '/wishes/capacity')).body.data;
    expect(capacidad).toMatchObject({ basis: 'history', freeCents: 40_000, suggestedMonthlyCents: 20_000 });

    const deseo = (await pedir('POST', '/wishes', { name: 'Consola', priceCents: 50_000, annualInterestRateBp: 2_400 }))
      .body.data;
    const plan = (await pedir('GET', `/wishes/${deseo.id}/plan`)).body.data;
    expect(plan).toMatchObject({ usingSuggested: true, monthlyBudgetCents: 20_000, preferredFrequency: 'semimonthly' });
    expect(plan.recommendation).toMatchObject({ kind: 'save', frequency: 'semimonthly' });
    const mensual = plan.options.find((o: { frequency: string }) => o.frequency === 'monthly');
    expect(mensual.cash).toMatchObject({ periods: 3, amountPerPeriodCents: 16_667 });
    expect(mensual.installments.count).toBe(3);
    expect(mensual.installments.interestCents).toBeGreaterThan(0);

    const propio = (await pedir('GET', `/wishes/${deseo.id}/plan?monthlyCents=50000`)).body.data;
    expect(propio.usingSuggested).toBe(false);
    expect(propio.options.find((o: { frequency: string }) => o.frequency === 'monthly').cash.periods).toBe(1);
  });

  it('registra la compra al contado con su gasto', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 80_000 })).body
      .data;
    const entretenimiento = await categoria('expense', 'Entretenimiento');
    const deseo = (await pedir('POST', '/wishes', { name: 'Consola', priceCents: 50_000, categoryId: entretenimiento }))
      .body.data;

    const compra = await pedir('POST', `/wishes/${deseo.id}/purchase`, {
      mode: 'cash',
      accountId: banco.id,
      amountCents: 48_000,
    });
    expect(compra.status).toBe(200);
    expect(compra.body.data).toMatchObject({ status: 'purchased', purchasedAt: hoy() });
    expect(compra.body.data.transactionId).toBeTruthy();

    const cuenta = (await pedir('GET', `/accounts/${banco.id}`)).body.data;
    expect(cuenta.balanceCents).toBe(32_000);
    const gasto = (await pedir('GET', `/transactions/${compra.body.data.transactionId}`)).body.data;
    expect(gasto).toMatchObject({ type: 'expense', amountCents: 48_000, categoryId: entretenimiento });

    // Ya comprado: no se compra dos veces ni se aparta más dinero.
    expect((await pedir('POST', `/wishes/${deseo.id}/purchase`, { mode: 'none' })).status).toBe(409);
    expect((await pedir('POST', `/wishes/${deseo.id}/contributions`, { amountCents: 100 })).status).toBe(409);
  });

  it('registra la compra a cuotas: deuda por lo financiado y gasto de la prima', async () => {
    const { pedir } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 80_000 })).body
      .data;
    const deseo = (await pedir('POST', '/wishes', { name: 'Consola', priceCents: 60_000 })).body.data;

    const compra = await pedir('POST', `/wishes/${deseo.id}/purchase`, {
      mode: 'installments',
      frequency: 'monthly',
      installments: 5,
      installmentCents: 10_000,
      downPaymentCents: 10_000,
      accountId: banco.id,
      counterparty: 'Tienda',
    });
    expect(compra.status).toBe(200);
    const debtId = compra.body.data.debtId;
    expect(debtId).toBeTruthy();

    const deuda = (await pedir('GET', `/debts/${debtId}`)).body.data;
    expect(deuda).toMatchObject({
      name: 'Consola',
      originalAmountCents: 50_000,
      balanceCents: 50_000,
      installmentCents: 10_000,
      totalInstallments: 5,
      counterparty: 'Tienda',
      defaultAccountId: banco.id,
    });
    expect((await pedir('GET', `/accounts/${banco.id}`)).body.data.balanceCents).toBe(70_000);

    // La prima no puede cubrir todo el precio.
    const otro = (await pedir('POST', '/wishes', { name: 'Audífonos', priceCents: 5_000 })).body.data;
    const invalida = await pedir('POST', `/wishes/${otro.id}/purchase`, {
      mode: 'installments',
      frequency: 'weekly',
      installments: 2,
      installmentCents: 2_500,
      downPaymentCents: 5_000,
      accountId: banco.id,
    });
    expect(invalida.status).toBe(400);
  });
});

describe('efectivo', () => {
  it('registra un retiro con comisión y lo muestra en el dashboard', async () => {
    const { pedir } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 100_000 })).body
      .data;
    const efectivo = (await pedir('POST', '/accounts', { name: 'Efectivo', type: 'cash', initialBalanceCents: 1_500 }))
      .body.data;

    const retiro = await pedir('POST', '/transactions/cash', {
      fromAccountId: banco.id,
      toAccountId: efectivo.id,
      amountCents: 20_000,
      feeCents: 300,
      date: hoy(),
    });
    expect(retiro.status).toBe(201);
    expect(retiro.body.data.transfer).toMatchObject({ type: 'transfer', description: 'Retiro de efectivo' });
    expect(retiro.body.data.fee).toMatchObject({
      type: 'expense',
      amountCents: 300,
      accountId: banco.id,
      categoryName: 'Comisiones bancarias',
    });

    const cuentas = (await pedir('GET', '/accounts')).body.data;
    expect(cuentas.find((c: { id: number }) => c.id === banco.id).balanceCents).toBe(100_000 - 20_000 - 300);
    expect(cuentas.find((c: { id: number }) => c.id === efectivo.id).balanceCents).toBe(21_500);

    const deposito = await pedir('POST', '/transactions/cash', {
      fromAccountId: efectivo.id,
      toAccountId: banco.id,
      amountCents: 1_500,
      date: hoy(),
    });
    expect(deposito.body.data.transfer.description).toBe('Depósito de efectivo');
    expect(deposito.body.data.fee).toBeNull();

    const dashboard = (await pedir('GET', '/dashboard')).body.data;
    expect(dashboard.cashCents).toBe(20_000);
    expect(dashboard.wishes).toEqual({ activeCount: 0, top: null });
  });

  it('exige que una de las cuentas sea de efectivo', async () => {
    const { pedir } = await sesionDePrueba();
    const a = (await pedir('POST', '/accounts', { name: 'Banco A', type: 'bank' })).body.data;
    const b = (await pedir('POST', '/accounts', { name: 'Banco B', type: 'bank' })).body.data;
    const respuesta = await pedir('POST', '/transactions/cash', {
      fromAccountId: a.id,
      toAccountId: b.id,
      amountCents: 1_000,
      date: hoy(),
    });
    expect(respuesta.status).toBe(400);
  });
});
