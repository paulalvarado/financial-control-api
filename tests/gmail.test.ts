/**
 * Pruebas de la fase 5: extracción de datos de correos, cifrado del token y flujo completo de
 * sincronización → aprobación/rechazo, con las respuestas de Google simuladas (sin red).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gmailAccounts } from '../src/db/schema/index.js';
import { cifrar, descifrar } from '../src/lib/crypto.js';
import { hoy } from '../src/lib/dates.js';
import {
  construirConsulta,
  extraerDatos,
  htmlATexto,
  normalizarMonto,
  REGEX_MONTO_GENERICA,
  reglaCoincide,
} from '../src/lib/email-parse.js';
import { sincronizar } from '../src/modules/gmail/gmail.service.js';
import { sesionDePrueba } from './helpers.js';

describe('extracción de correos', () => {
  it('normaliza montos con distintos separadores', () => {
    expect(normalizarMonto('1,234.56')).toBe(123_456);
    expect(normalizarMonto('1.234,56')).toBe(123_456);
    expect(normalizarMonto('12.5')).toBe(1_250);
    expect(normalizarMonto('1,000')).toBe(100_000);
    expect(normalizarMonto('85')).toBe(8_500);
    expect(normalizarMonto('0.00')).toBeNull();
    expect(normalizarMonto('abc')).toBeNull();
  });

  it('aplica la regla: remitente, asunto, monto y comercio', () => {
    const regla = {
      fromPattern: 'alertas@banco.com, notificaciones@banco.com',
      subjectPattern: 'compra',
      amountRegex: REGEX_MONTO_GENERICA,
      merchantRegex: String.raw`Comercio:\s*(.+)`,
    };
    expect(reglaCoincide(regla, 'Banco <alertas@banco.com>', 'Compra aprobada')).toBe(true);
    expect(reglaCoincide(regla, 'otro@x.com', 'Compra aprobada')).toBe(false);
    expect(reglaCoincide(regla, 'alertas@banco.com', 'Estado de cuenta')).toBe(false);

    const datos = extraerDatos(regla, 'Compra aprobada', 'Monto: USD 1,250.40\nComercio:   Super Selectos  \nGracias');
    expect(datos).toEqual({ amountCents: 125_040, merchant: 'Super Selectos', currency: 'USD' });
    expect(extraerDatos(regla, 'Compra', 'sin monto')).toBeNull();
  });

  it('convierte HTML a texto y arma la consulta de Gmail', () => {
    expect(htmlATexto('<style>p{}</style><p>Total:&nbsp;<b>$12.50</b></p><p>Uber</p>')).toBe('Total: $12.50\nUber');
    expect(construirConsulta([{ fromPattern: 'a@x.com, b@y.com' }, { fromPattern: 'a@x.com' }])).toBe(
      'from:(a@x.com OR b@y.com) newer_than:7d',
    );
    expect(construirConsulta([{ fromPattern: 'a@x.com' }], 1_700_000_000)).toBe('from:(a@x.com) after:1700000000');
  });

  it('cifra y descifra el token; detecta alteraciones', () => {
    const cifrado = cifrar('1//refresh-token-secreto');
    expect(cifrado).not.toContain('refresh');
    expect(descifrar(cifrado)).toBe('1//refresh-token-secreto');
    const alterado = `${cifrado.slice(0, -2)}xx`;
    expect(() => descifrar(alterado)).toThrow();
  });
});

/** Respuestas simuladas de Google para dos correos de un banco. */
function simularGoogle(fecha: Date) {
  const cuerpo = (texto: string) => Buffer.from(texto).toString('base64url');
  const mensajes: Record<string, unknown> = {
    m1: {
      id: 'm1',
      snippet: 'Compra aprobada por USD 12.50',
      internalDate: String(fecha.getTime()),
      payload: {
        headers: [
          { name: 'From', value: 'Banco <alertas@banco.com>' },
          { name: 'Subject', value: 'Compra aprobada' },
        ],
        parts: [{ mimeType: 'text/plain', body: { data: cuerpo('Monto: USD 12.50\nComercio: UBER TRIP') } }],
      },
    },
    m2: {
      id: 'm2',
      snippet: 'Compra aprobada por USD 58.20',
      internalDate: String(fecha.getTime()),
      payload: {
        headers: [
          { name: 'From', value: 'alertas@banco.com' },
          { name: 'Subject', value: 'Compra aprobada' },
        ],
        parts: [{ mimeType: 'text/html', body: { data: cuerpo('<p>Monto: <b>$58.20</b></p><p>Comercio: SUPER</p>') } }],
      },
    },
  };

  return vi.fn(async (url: string) => {
    const responder = (json: unknown) => new Response(JSON.stringify(json), { status: 200 });
    if (url.startsWith('https://oauth2.googleapis.com/token'))
      return responder({ access_token: 'acceso', expires_in: 3600 });
    if (url.includes('/messages?')) return responder({ messages: [{ id: 'm1' }, { id: 'm2' }] });
    const id = url.match(/\/messages\/(\w+)\?/)?.[1];
    if (id && mensajes[id]) return responder(mensajes[id]);
    return new Response('{}', { status: 404 });
  });
}

describe('sincronización y aprobación', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('detecta gastos una sola vez, marca duplicados y nunca registra sin aprobación', async () => {
    const { pedir, categoria, db } = await sesionDePrueba();
    const banco = (await pedir('POST', '/accounts', { name: 'Banco', type: 'bank' })).body.data;
    const transporte = await categoria('expense', 'Transporte');

    // Ya existe un gasto manual de $58.20 hoy → el segundo correo será posible duplicado.
    await pedir('POST', '/transactions', {
      type: 'expense',
      amountCents: 5_820,
      accountId: banco.id,
      categoryId: await categoria('expense', 'Supermercado'),
      date: hoy(),
    });

    const regla = await pedir('POST', '/email-rules', {
      name: 'Banco',
      fromPattern: 'alertas@banco.com',
      merchantRegex: String.raw`Comercio:\s*(.+)`,
      defaultCategoryId: transporte,
      defaultAccountId: banco.id,
    });
    expect(regla.status).toBe(201);
    expect(
      (await pedir('POST', '/email-rules', { name: 'Mala', fromPattern: 'x@y.com', amountRegex: '[' })).status,
    ).toBe(400);

    db.insert(gmailAccounts)
      .values({ email: 'yo@gmail.com', refreshTokenEnc: cifrar('refresh') })
      .run();
    vi.stubGlobal('fetch', simularGoogle(new Date()));

    expect(await sincronizar(db)).toEqual({ checked: 2, detected: 2 });
    expect(await sincronizar(db)).toEqual({ checked: 2, detected: 0 }); // idempotente

    const pendientes = (await pedir('GET', '/detected-expenses')).body.data;
    expect(pendientes).toHaveLength(2);
    const uber = pendientes.find((d: { amountCents: number }) => d.amountCents === 1_250);
    const super_ = pendientes.find((d: { amountCents: number }) => d.amountCents === 5_820);
    expect(uber).toMatchObject({ merchant: 'UBER TRIP', possibleDuplicateId: null });
    expect(super_.possibleDuplicateId).not.toBeNull();

    // Ningún movimiento de Gmail se creó solo.
    expect((await pedir('GET', '/transactions?source=gmail')).body.data.items).toHaveLength(0);
    expect((await pedir('GET', '/dashboard')).body.data.pendingApprovals).toBe(2);

    // "Aprobar listos" solo toma el que no parece duplicado.
    expect((await pedir('POST', '/detected-expenses/approve-all', {})).body.data.approved).toBe(1);
    const gmail = (await pedir('GET', '/transactions?source=gmail')).body.data.items;
    expect(gmail).toHaveLength(1);
    expect(gmail[0]).toMatchObject({ amountCents: 1_250, description: 'UBER TRIP', categoryId: transporte });

    // El posible duplicado se descarta y no se puede revisar dos veces.
    expect((await pedir('POST', `/detected-expenses/${super_.id}/reject`, {})).status).toBe(200);
    expect((await pedir('POST', `/detected-expenses/${super_.id}/approve`, {})).status).toBe(409);

    const avisos = (await pedir('GET', '/notifications')).body.data.items;
    expect(avisos.filter((n: { type: string }) => n.type === 'detected_expense')).toHaveLength(2);
  });

  it('prueba una regla contra un texto pegado sin guardar nada', async () => {
    const { pedir } = await sesionDePrueba();
    const r = await pedir('POST', '/email-rules/test', {
      // El esquema recorta espacios finales de la expresión: se usa \s en lugar de " ".
      merchantRegex: String.raw`en (.+?)\.\s`,
      text: 'Se realizó un cargo de $9.99 en NETFLIX.COM. Gracias.',
    });
    expect(r.body.data).toMatchObject({ matched: true, amountCents: 999, merchant: 'NETFLIX.COM' });
    expect((await pedir('GET', '/gmail/status')).body.data).toMatchObject({ configured: true, connected: false });
  });
});
