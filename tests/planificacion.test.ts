/**
 * Pruebas de integración de la fase 3: recurrentes, presupuestos con alertas, job diario de
 * alertas, ajustes, dispositivos push y centro de notificaciones.
 */
import { describe, expect, it } from 'vitest';
import { ejecutarAlertasDiarias } from '../src/jobs/alertas.job.js';
import { hoy, sumarDias } from '../src/lib/dates.js';
import {
  avisoRecordatorio,
  fechaDeRegistro,
  ingresosPorConfirmar,
  siguienteFecha,
} from '../src/modules/recurring/recurring.service.js';
import { sesionDePrueba } from './helpers.js';

/** Espera a que terminen las tareas en segundo plano (revisión de presupuestos). */
const esperarTareas = () => new Promise((r) => setTimeout(r, 30));

describe('recurrentes', () => {
  it('calcula la siguiente fecha según la frecuencia', () => {
    expect(siguienteFecha('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(siguienteFecha('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(siguienteFecha('2026-11-20', 'biweekly')).toBe('2026-12-04');
    expect(siguienteFecha('2026-11-15', 'semimonthly')).toBe('2026-11-30');
    expect(siguienteFecha('2026-11-30', 'semimonthly')).toBe('2026-12-15');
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
    // Registrado antes de su fecha: queda con la fecha de hoy (el día real del pago).
    expect(movimientos[0]).toMatchObject({
      amountCents: 3_700,
      date: fechaDeRegistro('2026-11-25', hoy()),
      description: 'Internet',
    });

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

  it('editar o pausar una regla no cambia los campos que no se envían', async () => {
    const { pedir, categoria } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const regla = (
      await pedir('POST', '/recurring', {
        name: 'Salario',
        type: 'income',
        amountCents: 60_000,
        accountId: banco.id,
        categoryId: await categoria('income', 'Salario'),
        frequency: 'semimonthly',
        nextDate: '2026-11-30',
        mode: 'auto',
        earlyDays: 3,
      })
    ).body.data;
    const pausada = (await pedir('PATCH', `/recurring/${regla.id}`, { active: false })).body.data;
    expect(pausada).toMatchObject({ active: false, frequency: 'semimonthly', mode: 'auto', earlyDays: 3 });
  });
});

describe('salario quincenal que puede llegar antes', () => {
  /** Crea el salario quincenal (15 y fin de mes) que puede llegar hasta 3 días antes. */
  async function conSalario(nextDate: string, extra: Record<string, unknown> = {}) {
    const sesion = await sesionDePrueba();
    const banco = (await sesion.pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const respuesta = await sesion.pedir('POST', '/recurring', {
      name: 'Salario',
      type: 'income',
      amountCents: 60_000,
      accountId: banco.id,
      categoryId: await sesion.categoria('income', 'Salario'),
      frequency: 'semimonthly',
      nextDate,
      earlyDays: 3,
      ...extra,
    });
    return { ...sesion, regla: respuesta.body.data };
  }

  it('lleva la próxima fecha al 15 o al fin de mes', async () => {
    const { regla, pedir } = await conSalario('2026-11-13');
    expect(regla.nextDate).toBe('2026-11-15');
    const editada = (await pedir('PATCH', `/recurring/${regla.id}`, { nextDate: '2026-11-20' })).body.data;
    expect(editada.nextDate).toBe('2026-11-30');
  });

  it('se confirma antes de su fecha con el día en que llegó y avanza a la siguiente quincena', async () => {
    const fecha = hoy();
    const { regla, pedir } = await conSalario(sumarDias(fecha, 2));
    const registrada = (await pedir('POST', `/recurring/${regla.id}/register`, {})).body.data;
    expect(registrada.rule.nextDate).toBe(siguienteFecha(regla.nextDate, 'semimonthly'));
    const movimientos = (await pedir('GET', '/transactions?source=recurring')).body.data.items;
    expect(movimientos[0]).toMatchObject({ amountCents: 60_000, date: fecha, type: 'income' });
  });

  it('sin fecha, usa hoy si llegó antes y la fecha programada si se confirma después', () => {
    expect(fechaDeRegistro('2026-11-15', '2026-11-13')).toBe('2026-11-13');
    expect(fechaDeRegistro('2026-11-15', '2026-11-15')).toBe('2026-11-15');
    expect(fechaDeRegistro('2026-11-15', '2026-11-17')).toBe('2026-11-15');
  });

  it('pide confirmación desde que entra en la ventana hasta que se confirma', async () => {
    const { db, pedir } = await conSalario('2026-11-30');
    expect(ingresosPorConfirmar(db, '2026-11-26')).toHaveLength(0);
    expect(ingresosPorConfirmar(db, '2026-11-27')[0]).toMatchObject({
      name: 'Salario',
      expectedDate: '2026-11-30',
      windowStart: '2026-11-27',
      daysLeft: 3,
    });
    // Atrasado y sin confirmar: sigue apareciendo.
    expect(ingresosPorConfirmar(db, '2026-12-02')[0]?.daysLeft).toBe(-2);
    const dashboard = (await pedir('GET', '/dashboard')).body.data;
    expect(Array.isArray(dashboard.incomeToConfirm)).toBe(true);
  });

  it('los automáticos se confirman antes o se registran solos en su fecha', async () => {
    const { db } = await conSalario('2026-11-30', { mode: 'auto' });
    expect(ingresosPorConfirmar(db, '2026-11-28')).toHaveLength(1);
    expect(ingresosPorConfirmar(db, '2026-11-30')).toHaveLength(0);
  });

  it('avisa al abrir la ventana, el mismo día y un día después si no se confirmó', () => {
    const regla = {
      name: 'Salario',
      type: 'income' as const,
      amountCents: 60_000,
      nextDate: '2026-11-30',
      earlyDays: 3,
      mode: 'remind' as const,
    };
    expect(avisoRecordatorio(regla, 3)?.title).toBe('Salario: puede llegar desde hoy');
    expect(avisoRecordatorio(regla, 2)).toBeNull();
    expect(avisoRecordatorio(regla, 1)).toBeNull();
    expect(avisoRecordatorio(regla, 0)?.body).toContain('¿Ya te llegó?');
    expect(avisoRecordatorio(regla, -1)?.title).toBe('Salario sigue sin confirmar');
    expect(avisoRecordatorio({ ...regla, earlyDays: 0 }, 1)?.title).toBe('Mañana toca: Salario');
    expect(avisoRecordatorio({ ...regla, mode: 'auto' }, 3)?.body).toContain('se registra solo');
    expect(avisoRecordatorio({ ...regla, mode: 'auto' }, 0)).toBeNull();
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
