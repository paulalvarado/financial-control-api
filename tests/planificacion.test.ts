/**
 * Pruebas de integración de la fase 3: recurrentes, presupuestos con alertas, job diario de
 * alertas, ajustes, dispositivos push y centro de notificaciones.
 */
import { describe, expect, it } from 'vitest';
import { ejecutarAlertasDiarias } from '../src/jobs/alertas.job.js';
import { hoy, sumarDias } from '../src/lib/dates.js';
import { siguienteFecha } from '../src/modules/recurring/recurring.service.js';
import { sesionDePrueba } from './helpers.js';

/** Espera a que terminen las tareas en segundo plano (revisión de presupuestos). */
const esperarTareas = () => new Promise((r) => setTimeout(r, 30));

describe('recurrentes', () => {
  it('calcula la siguiente fecha según la frecuencia', () => {
    expect(siguienteFecha('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(siguienteFecha('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(siguienteFecha('2026-11-20', 'biweekly')).toBe('2026-12-04');
    expect(siguienteFecha('2026-11-20', 'yearly', 20)).toBe('2027-11-20');
  });

  it('registra y salta ocurrencias avanzando la próxima fecha', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const regla = (
      await pedir('POST', '/recurring', {
        name: 'Internet',
        type: 'expense',
        amountCents: 3_500,
        accountId: banco.id,
        categoryId: await categoria('expense', 'Servicios'),
        nextDate: '2026-11-25',
      })
    ).body.data;
    expect(regla.dayOfMonth).toBe(25);

    const registrada = await pedir('POST', `/recurring/${regla.id}/register`, { amountCents: 3_700 });
    expect(registrada.status).toBe(201);
    expect(registrada.body.data.rule.nextDate).toBe('2026-12-25');
    const movimientos = (await pedir('GET', '/transactions?source=recurring')).body.data.items;
    expect(movimientos[0]).toMatchObject({ amountCents: 3_700, date: '2026-11-25', description: 'Internet' });

    const saltada = await pedir('POST', `/recurring/${regla.id}/skip`, {});
    expect(saltada.body.data.nextDate).toBe('2027-01-25');
  });

  it('el job registra los automáticos atrasados y recuerda los manuales sin duplicar', async () => {
    const { pedir, categoria, db } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const fecha = hoy();
    await pedir('POST', '/recurring', {
      name: 'Netflix',
      type: 'expense',
      amountCents: 1_599,
      accountId: banco.id,
      categoryId: await categoria('expense', 'Suscripciones'),
      nextDate: sumarDias(fecha, -35),
      frequency: 'monthly',
      mode: 'auto',
    });
    await pedir('POST', '/recurring', {
      name: 'Alquiler',
      type: 'expense',
      amountCents: 40_000,
      accountId: banco.id,
      categoryId: await categoria('expense', 'Vivienda'),
      nextDate: sumarDias(fecha, 1),
    });

    await ejecutarAlertasDiarias(db, fecha);
    await ejecutarAlertasDiarias(db, fecha);

    const automaticos = (await pedir('GET', '/transactions?source=recurring')).body.data.items;
    expect(automaticos.length).toBe(2); // Dos meses atrasados, una sola vez cada uno.
    const avisos = (await pedir('GET', '/notifications')).body.data.items;
    expect(avisos.filter((n: { type: string }) => n.type === 'recurring_created')).toHaveLength(2);
    expect(avisos.filter((n: { type: string }) => n.type === 'recurring_due')).toHaveLength(1);
  });
});

describe('presupuestos', () => {
  it('calcula lo gastado y avisa una vez por umbral cruzado', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const comida = await categoria('expense', 'Comida');
    const presupuesto = (await pedir('POST', '/budgets', { categoryId: comida, amountCents: 10_000 })).body.data;
    expect(presupuesto.thresholds).toEqual([80, 100]);
    expect((await pedir('POST', '/budgets', { categoryId: comida, amountCents: 5_000 })).status).toBe(409);

    const gasto = (monto: number) =>
      pedir('POST', '/transactions', {
        type: 'expense',
        amountCents: monto,
        accountId: banco.id,
        categoryId: comida,
        date: hoy(),
      });

    await gasto(8_500);
    await esperarTareas();
    await gasto(500);
    await esperarTareas();
    let avisos = (await pedir('GET', '/notifications')).body.data.items;
    expect(avisos.filter((n: { type: string }) => n.type === 'budget_threshold')).toHaveLength(1);

    await gasto(2_000);
    await esperarTareas();
    avisos = (await pedir('GET', '/notifications')).body.data.items;
    expect(avisos.filter((n: { type: string }) => n.type === 'budget_threshold')).toHaveLength(2);
    expect(avisos[0].title).toContain('Superaste');

    const lista = (await pedir('GET', '/budgets')).body.data;
    expect(lista[0]).toMatchObject({ spentCents: 11_000, remainingCents: -1_000, percent: 110 });
    const dashboard = (await pedir('GET', '/dashboard')).body.data;
    expect(dashboard.budgetsAtRisk).toHaveLength(1);
    expect(dashboard.unreadNotifications).toBe(2);
  });
});

describe('alertas de cuotas', () => {
  it('avisa en los días configurados antes del vencimiento', async () => {
    const { pedir, db } = await sesionDePrueba();
    const fecha = hoy();
    const vence = sumarDias(fecha, 3);
    await pedir('POST', '/debts', {
      name: 'Tarjeta',
      originalAmountCents: 50_000,
      originalStartDate: sumarDias(vence, -31),
      installmentCents: 10_000,
      dueDay: Number(vence.slice(8, 10)),
    });

    await ejecutarAlertasDiarias(db, fecha);
    const avisos = (await pedir('GET', '/notifications')).body.data.items;
    const cuota = avisos.find((n: { type: string }) => n.type === 'debt_due');
    expect(cuota?.title).toBe('Cuota en 3 días: Tarjeta');

    // Si se desactiva el tipo, ya no se avisa.
    await pedir('PATCH', '/settings', { notificationTypes: { debt_due: false }, debtReminderDays: [2] });
    const ajustes = (await pedir('GET', '/settings')).body.data;
    expect(ajustes.notificationTypes.debt_due).toBe(false);
    expect(ajustes.debtReminderDays).toEqual([2]);
  });
});

describe('ajustes guardados por versiones anteriores', () => {
  it('completa campos nuevos con sus valores por defecto', async () => {
    const { pedir, db } = await sesionDePrueba();
    const { guardarAjuste } = await import('../src/modules/settings/settings.service.js');
    guardarAjuste(db, 'quiet_hours', { start: '23:00', end: '06:00' }); // formato viejo, sin `enabled`
    const ajustes = (await pedir('GET', '/settings')).body.data;
    expect(ajustes.quietHours).toEqual({ enabled: true, start: '23:00', end: '06:00' });
  });
});

describe('push y centro de notificaciones', () => {
  it('registra dispositivos sin duplicar y marca avisos como leídos', async () => {
    const { pedir } = await sesionDePrueba();
    const token = 'token-de-prueba-'.padEnd(60, 'x');
    await pedir('POST', '/push/devices', { token, label: 'iPhone · Safari' });
    await pedir('POST', '/push/devices', { token, label: 'iPhone · Safari (PWA)' });
    const dispositivos = (await pedir('GET', '/push/devices')).body.data;
    expect(dispositivos).toHaveLength(1);
    expect(dispositivos[0].label).toBe('iPhone · Safari (PWA)');

    const estado = (await pedir('GET', '/push/status')).body.data;
    expect(estado.configured).toBe(false);

    await pedir('POST', '/push/test', {});
    let lista = (await pedir('GET', '/notifications')).body.data;
    expect(lista.unreadCount).toBe(1);
    await pedir('POST', '/notifications/read-all', {});
    lista = (await pedir('GET', '/notifications')).body.data;
    expect(lista.unreadCount).toBe(0);

    expect((await pedir('DELETE', `/push/devices/${dispositivos[0].id}`)).status).toBe(200);
  });
});
