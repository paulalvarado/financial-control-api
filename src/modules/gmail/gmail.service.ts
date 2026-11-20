/**
 * Servicio de la integración con Gmail.
 *
 * Flujo: conectar (OAuth, solo lectura) → sincronizar (buscar correos de remitentes con regla,
 * extraer monto y comercio, marcar posibles duplicados) → crear "gasto detectado" pendiente y
 * avisar por push → el usuario aprueba (se crea el movimiento) o rechaza.
 * Un gasto detectado NUNCA se registra sin aprobación.
 */
import { and, asc, between, count, desc, eq, isNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  accounts,
  categories,
  type DetectedExpense,
  detectedExpenses,
  emailRules,
  gmailAccounts,
  transactions,
} from '../../db/schema/index.js';
import { cifrar, descifrar } from '../../lib/crypto.js';
import { hoy, sumarDias } from '../../lib/dates.js';
import { construirConsulta, extraerDatos, reglaCoincide } from '../../lib/email-parse.js';
import { conflicto, errorValidacion, noEncontrado } from '../../lib/errors.js';
import {
  buscarMensajes,
  canjearCodigo,
  correoDeLaCuenta,
  gmailConfigurado,
  leerMensaje,
  revocarToken,
  tokenDeAcceso,
} from '../../lib/gmail.js';
import { logger } from '../../lib/logger.js';
import { formatearDinero } from '../../lib/money.js';
import { notificar } from '../notifications/notifications.service.js';
import { crearMovimiento } from '../transactions/transactions.service.js';
import type { DatosAprobar, DatosRegla } from './gmail.schemas.js';

/** Máximo de correos que se revisan por sincronización. */
const MAX_CORREOS_POR_SYNC = 50;

/** Cuenta de Gmail conectada (activa), si existe. */
function cuentaConectada(db: Db) {
  return db.select().from(gmailAccounts).where(eq(gmailAccounts.active, true)).get();
}

/**
 * Estado de la integración para la pantalla de ajustes.
 */
export function estadoGmail(db: Db) {
  const cuenta = cuentaConectada(db);
  return {
    configured: gmailConfigurado(),
    connected: Boolean(cuenta),
    email: cuenta?.email ?? null,
    lastSyncAt: cuenta?.lastSyncAt ?? null,
    pendingCount: contarPendientes(db),
  };
}

/**
 * Termina la conexión: canjea el código, obtiene el correo de la cuenta y guarda el refresh
 * token cifrado (reemplaza cualquier cuenta anterior: solo hay una).
 */
export async function conectarCuenta(db: Db, codigo: string) {
  const { accessToken, refreshToken } = await canjearCodigo(codigo);
  const email = await correoDeLaCuenta(accessToken);
  db.transaction((tx) => {
    tx.delete(gmailAccounts).run();
    tx.insert(gmailAccounts)
      .values({ email, refreshTokenEnc: cifrar(refreshToken) })
      .run();
  });
  logger.info('Gmail conectado', { email });
  return email;
}

/** Desconecta: revoca el token en Google y lo borra de la base. */
export async function desconectarCuenta(db: Db) {
  const cuenta = cuentaConectada(db);
  if (!cuenta) return;
  try {
    await revocarToken(descifrar(cuenta.refreshTokenEnc));
  } catch {
    // Si no se puede descifrar o revocar, igual se elimina localmente.
  }
  db.delete(gmailAccounts).run();
}

/**
 * Busca un movimiento parecido ya registrado (mismo monto, ±1 día, que no venga de Gmail).
 */
function buscarDuplicado(db: Db, centavos: number, fecha: string): number | null {
  const fila = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        isNull(transactions.deletedAt),
        eq(transactions.type, 'expense'),
        eq(transactions.amountCents, centavos),
        ne(transactions.source, 'gmail'),
        between(transactions.date, sumarDias(fecha, -1), sumarDias(fecha, 1)),
      ),
    )
    .get();
  return fila?.id ?? null;
}

/**
 * Sincroniza: revisa los correos nuevos de los remitentes con regla activa y crea los gastos
 * detectados. Es idempotente (cada correo se procesa una sola vez).
 *
 * @returns Resumen: correos revisados y gastos detectados nuevos.
 */
export async function sincronizar(db: Db) {
  const cuenta = cuentaConectada(db);
  if (!cuenta || !gmailConfigurado()) return { checked: 0, detected: 0 };
  const reglas = db.select().from(emailRules).where(eq(emailRules.active, true)).all();
  if (reglas.length === 0) return { checked: 0, detected: 0 };

  const acceso = await tokenDeAcceso(descifrar(cuenta.refreshTokenEnc));
  // Se busca con un día de margen sobre la última sincronización (Gmail filtra por segundos).
  const desde = cuenta.lastSyncAt ? Math.floor(new Date(cuenta.lastSyncAt).getTime() / 1000) - 86_400 : undefined;
  const ids = await buscarMensajes(acceso, construirConsulta(reglas, desde), MAX_CORREOS_POR_SYNC);

  let detectados = 0;
  for (const id of ids) {
    const yaProcesado = db
      .select({ id: detectedExpenses.id })
      .from(detectedExpenses)
      .where(eq(detectedExpenses.gmailMessageId, id))
      .get();
    if (yaProcesado) continue;

    const correo = await leerMensaje(acceso, id);
    const regla = reglas.find((r) => reglaCoincide(r, correo.from, correo.subject));
    const datos = regla ? extraerDatos(regla, correo.subject, correo.text) : null;
    if (!regla || !datos) continue;

    const fecha = hoy(undefined, new Date(correo.receivedAt));
    const creado = db
      .insert(detectedExpenses)
      .values({
        gmailMessageId: id,
        emailRuleId: regla.id,
        fromAddress: correo.from.slice(0, 200),
        subject: correo.subject.slice(0, 300),
        snippet: correo.snippet,
        receivedAt: correo.receivedAt,
        amountCents: datos.amountCents,
        currency: datos.currency,
        merchant: datos.merchant,
        suggestedCategoryId: regla.defaultCategoryId,
        suggestedAccountId: regla.defaultAccountId,
        possibleDuplicateId: buscarDuplicado(db, datos.amountCents, fecha),
      })
      .onConflictDoNothing()
      .returning()
      .get();
    if (!creado) continue;
    detectados++;

    const donde = creado.merchant ?? regla.name;
    await notificar(db, {
      type: 'detected_expense',
      title: creado.possibleDuplicateId
        ? '¿Ya registraste este gasto?'
        : `¿Gastaste ${formatearDinero(creado.amountCents)}?`,
      body: creado.possibleDuplicateId
        ? `${formatearDinero(creado.amountCents)} en ${donde}: se parece a un movimiento que ya tienes.`
        : `Detectamos un cargo en ${donde}. Toca para aprobarlo o descartarlo.`,
      url: '/por-aprobar',
      entityType: 'detected_expense',
      entityId: creado.id,
      dedupeKey: `detected:${creado.id}`,
    });
  }

  db.update(gmailAccounts).set({ lastSyncAt: new Date().toISOString() }).where(eq(gmailAccounts.id, cuenta.id)).run();
  logger.info('Gmail sincronizado', { revisados: ids.length, detectados });
  return { checked: ids.length, detected: detectados };
}

// --- Reglas -------------------------------------------------------------------------------

/** Reglas con nombres de categoría y cuenta por defecto. */
export function listarReglas(db: Db) {
  return db
    .select({
      id: emailRules.id,
      name: emailRules.name,
      fromPattern: emailRules.fromPattern,
      subjectPattern: emailRules.subjectPattern,
      amountRegex: emailRules.amountRegex,
      merchantRegex: emailRules.merchantRegex,
      defaultCategoryId: emailRules.defaultCategoryId,
      defaultAccountId: emailRules.defaultAccountId,
      active: emailRules.active,
      categoryName: categories.name,
      accountName: accounts.name,
    })
    .from(emailRules)
    .leftJoin(categories, eq(emailRules.defaultCategoryId, categories.id))
    .leftJoin(accounts, eq(emailRules.defaultAccountId, accounts.id))
    .orderBy(asc(emailRules.name))
    .all();
}

/** Crea una regla. */
export function crearRegla(db: Db, datos: DatosRegla) {
  return db.insert(emailRules).values(datos).returning().get();
}

/** Edita una regla. */
export function actualizarRegla(db: Db, id: number, datos: Partial<DatosRegla>) {
  const regla = db.update(emailRules).set(datos).where(eq(emailRules.id, id)).returning().get();
  if (!regla) throw noEncontrado('La regla no existe');
  return regla;
}

/** Elimina una regla (los gastos detectados ya creados se conservan). */
export function eliminarRegla(db: Db, id: number) {
  const borrada = db.delete(emailRules).where(eq(emailRules.id, id)).returning().get();
  if (!borrada) throw noEncontrado('La regla no existe');
}

// --- Gastos detectados ----------------------------------------------------------------------

/** Cantidad de gastos detectados pendientes (para el dashboard). */
export function contarPendientes(db: Db): number {
  return db.select({ n: count() }).from(detectedExpenses).where(eq(detectedExpenses.status, 'pending')).get()?.n ?? 0;
}

/** Gastos detectados por estado, del más reciente al más antiguo. */
export function listarDetectados(db: Db, estado: DetectedExpense['status']) {
  return db
    .select()
    .from(detectedExpenses)
    .where(eq(detectedExpenses.status, estado))
    .orderBy(desc(detectedExpenses.receivedAt))
    .limit(100)
    .all();
}

/** Devuelve un gasto detectado pendiente o lanza error. */
function pendiente(db: Db, id: number) {
  const detectado = db.select().from(detectedExpenses).where(eq(detectedExpenses.id, id)).get();
  if (!detectado) throw noEncontrado('El gasto detectado no existe');
  if (detectado.status !== 'pending') throw conflicto('Este gasto ya fue revisado');
  return detectado;
}

/**
 * Aprueba un gasto detectado: crea el movimiento (origen "gmail") con los ajustes indicados.
 *
 * @throws 400 si falta categoría o cuenta (ni en los ajustes ni en la sugerencia de la regla).
 */
export function aprobarDetectado(db: Db, id: number, ajustes: DatosAprobar = {}) {
  const detectado = pendiente(db, id);
  const categoria = ajustes.categoryId ?? detectado.suggestedCategoryId;
  const cuenta = ajustes.accountId ?? detectado.suggestedAccountId;
  if (!categoria || !cuenta) {
    throw errorValidacion('Elige la categoría y la cuenta antes de aprobar', {
      ...(categoria ? {} : { categoryId: 'Requerida' }),
      ...(cuenta ? {} : { accountId: 'Requerida' }),
    });
  }

  const movimiento = crearMovimiento(
    db,
    {
      type: 'expense',
      amountCents: ajustes.amountCents ?? detectado.amountCents,
      accountId: cuenta,
      categoryId: categoria,
      date: ajustes.date ?? hoy(undefined, new Date(detectado.receivedAt)),
      description: ajustes.description ?? detectado.merchant ?? detectado.subject.slice(0, 120),
      notes: 'Detectado en Gmail',
    },
    'gmail',
  );
  db.update(detectedExpenses)
    .set({ status: 'approved', transactionId: movimiento.id, resolvedAt: new Date().toISOString() })
    .where(eq(detectedExpenses.id, id))
    .run();
  return movimiento;
}

/** Rechaza un gasto detectado (no se volverá a preguntar). */
export function rechazarDetectado(db: Db, id: number) {
  pendiente(db, id);
  db.update(detectedExpenses)
    .set({ status: 'rejected', resolvedAt: new Date().toISOString() })
    .where(eq(detectedExpenses.id, id))
    .run();
}

/**
 * Aprueba de una vez los pendientes que ya tienen categoría y cuenta sugeridas y no parecen
 * duplicados.
 *
 * @returns Cantidad aprobada.
 */
export function aprobarListos(db: Db): number {
  const listos = listarDetectados(db, 'pending').filter(
    (d) => d.suggestedCategoryId && d.suggestedAccountId && !d.possibleDuplicateId,
  );
  for (const d of listos) aprobarDetectado(db, d.id);
  return listos.length;
}

/** Proveedor del dashboard: cantidad pendiente de aprobar. */
export function pendientesDashboard(db: Db) {
  return { pendingApprovals: contarPendientes(db) };
}
