/**
 * Pruebas de la fase 4: reportes (mensual, por categoría, evolución de deuda), exportación CSV y
 * validación de nombres de respaldo.
 */
import { describe, expect, it } from 'vitest';
import { rutaRespaldo } from '../src/jobs/backup.job.js';
import { hoy, mesDe, sumarDias } from '../src/lib/dates.js';
import { sesionDePrueba } from './helpers.js';

describe('reportes', () => {
  it('resume por mes y agrupa subcategorías en su categoría madre', async () => {
    const { pedir, categoria, app, cookie } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const comida = await categoria('expense', 'Comida');
    const cafe = (await pedir('POST', '/categories', { name: 'Café', kind: 'expense', parentId: comida })).body.data;
    const fecha = hoy();

    const gasto = (monto: number, categoryId: number, descripcion: string) =>
      pedir('POST', '/transactions', {
        type: 'expense',
        amountCents: monto,
        accountId: banco.id,
        categoryId,
        date: fecha,
        description: descripcion,
      });
    await gasto(1_000, comida, 'Almuerzo');
    await gasto(500, cafe.id, 'Café, "grande"');
    await gasto(2_000, await categoria('expense', 'Transporte'), 'Uber');
    await pedir('POST', '/transactions', {
      type: 'income',
      amountCents: 10_000,
      accountId: banco.id,
      categoryId: await categoria('income', 'Salario'),
      date: fecha,
    });

    const mensual = (await pedir('GET', '/reports/monthly?months=3')).body.data;
    expect(mensual).toHaveLength(3);
    expect(mensual.at(-1)).toEqual({
      month: mesDe(fecha),
      incomeCents: 10_000,
      expenseCents: 3_500,
      balanceCents: 6_500,
    });

    const desde = `${mesDe(fecha)}-01`;
    const categorias = (await pedir('GET', `/reports/by-category?from=${desde}&to=${fecha}`)).body.data;
    expect(categorias.totalCents).toBe(3_500);
    expect(categorias.items.map((c: { name: string; totalCents: number }) => [c.name, c.totalCents])).toEqual([
      ['Transporte', 2_000],
      ['Comida', 1_500],
    ]);

    // CSV con BOM, encabezado, montos con signo y comillas escapadas.
    const csv = await app.request(`/api/v1/reports/export.csv?from=${desde}&to=${fecha}`, { headers: { cookie } });
    expect(csv.headers.get('content-type')).toContain('text/csv');
    // text() quita el BOM al decodificar: se verifica en los bytes (EF BB BF).
    const bytes = new Uint8Array(await csv.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = new TextDecoder().decode(bytes);
    expect(texto).toContain('Fecha,Tipo,Monto');
    expect(texto).toContain('Gasto,-5.00');
    expect(texto).toContain('"Café, ""grande"""');
    expect(texto).toContain('Ingreso,100.00');

    expect((await pedir('GET', '/reports/by-category?from=2026-12-01&to=2026-01-01')).status).toBe(400);
  });

  it('calcula la deuda pendiente al cierre de cada mes', async () => {
    const { pedir } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank', initialBalanceCents: 100_000 })).body
      .data;
    const fecha = hoy();
    const deuda = (
      await pedir('POST', '/debts', {
        name: 'Préstamo',
        originalAmountCents: 50_000,
        originalStartDate: sumarDias(fecha, -70),
      })
    ).body.data;
    await pedir('POST', `/debts/${deuda.id}/payments`, { date: fecha, amountCents: 10_000, accountId: banco.id });

    const evolucion = (await pedir('GET', '/reports/debt-evolution?months=4')).body.data;
    expect(evolucion).toHaveLength(4);
    expect(evolucion.at(-1).iOweCents).toBe(40_000);
    expect(evolucion.at(-2).iOweCents).toBe(50_000);
  });
});

describe('respaldos', () => {
  it('solo acepta nombres de respaldo válidos (sin rutas arbitrarias)', () => {
    expect(rutaRespaldo('../.env')).toBeNull();
    expect(rutaRespaldo('financial-control-2026-11-20.db/../../x')).toBeNull();
    expect(rutaRespaldo('otro.db')).toBeNull();
  });
});
