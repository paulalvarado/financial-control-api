/**
 * Servicio de ajustes: lectura y escritura de preferencias en la tabla `settings`.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { settings } from '../../db/schema/index.js';

/** Valores por defecto de las preferencias (el seed los inserta si no existen). */
export const AJUSTES_POR_DEFECTO = {
  base_currency: 'USD',
  session_version: 1,
  alerts_hour: '08:00',
  /** Días antes del vencimiento en que se avisa una cuota (0 = el mismo día). */
  debt_reminder_days: [3, 0] as number[],
  /** Franja sin push: las alertas se guardan pero no se envían al teléfono. */
  quiet_hours: { enabled: true, start: '22:00', end: '07:00' },
  /** Tipos de notificación activos. */
  notification_types: {
    debt_due: true,
    recurring_due: true,
    recurring_created: true,
    budget_threshold: true,
    monthly_summary: true,
    detected_expense: true,
  } as Record<string, boolean>,
  /** Cuenta donde se junta el dinero de los deseos (null = aportes virtuales). */
  wish_savings: { accountId: null as number | null },
  /**
   * Fondos iniciales: los ingresos de los últimos `lastDays` días del mes cuentan para el mes
   * siguiente (null = desactivado; cada ingreso se puede pasar a mano). Ver `lib/budget-month.ts`.
   */
  opening_funds: { lastDays: null as number | null },
};

/** Claves de ajustes válidas. */
export type ClaveAjuste = keyof typeof AJUSTES_POR_DEFECTO;

/** Ajustes que el usuario puede ver y modificar desde la app. */
export const AJUSTES_EDITABLES = ['debt_reminder_days', 'quiet_hours', 'notification_types', 'opening_funds'] as const;

/**
 * Lee un ajuste; si no existe en la base, devuelve su valor por defecto.
 *
 * @param db Cliente de base de datos.
 * @param clave Clave del ajuste.
 * @returns El valor guardado (JSON ya interpretado).
 */
export function leerAjuste<T = unknown>(db: Db, clave: ClaveAjuste): T {
  const fila = db.select().from(settings).where(eq(settings.key, clave)).get();
  return (fila?.value ?? AJUSTES_POR_DEFECTO[clave]) as T;
}

/**
 * Crea o reemplaza un ajuste.
 *
 * @param db Cliente de base de datos.
 * @param clave Clave del ajuste.
 * @param valor Cualquier valor serializable a JSON.
 */
export function guardarAjuste(db: Db, clave: ClaveAjuste, valor: unknown) {
  db.insert(settings)
    .values({ key: clave, value: valor })
    .onConflictDoUpdate({ target: settings.key, set: { value: valor, updatedAt: new Date().toISOString() } })
    .run();
}

/**
 * Ajustes visibles para la app (los internos, como la versión de sesión, no se exponen).
 * Los objetos se combinan con sus valores por defecto para incluir campos y tipos nuevos.
 */
export function ajustesPublicos(db: Db) {
  return {
    baseCurrency: leerAjuste<string>(db, 'base_currency'),
    debtReminderDays: leerAjuste<number[]>(db, 'debt_reminder_days'),
    // Se combina con el valor por defecto: ajustes guardados en versiones anteriores pueden no
    // tener campos agregados después (p. ej. `enabled`).
    quietHours: {
      ...AJUSTES_POR_DEFECTO.quiet_hours,
      ...leerAjuste<Partial<typeof AJUSTES_POR_DEFECTO.quiet_hours>>(db, 'quiet_hours'),
    },
    notificationTypes: {
      ...AJUSTES_POR_DEFECTO.notification_types,
      ...leerAjuste<Record<string, boolean>>(db, 'notification_types'),
    },
    openingFunds: { lastDays: diasFondosIniciales(db) },
  };
}

/**
 * Días al final del mes cuyos ingresos pasan automáticamente al mes siguiente.
 *
 * @returns Un número de 1 a 15, o null si la asignación automática está desactivada.
 */
export function diasFondosIniciales(db: Db): number | null {
  return leerAjuste<{ lastDays?: number | null }>(db, 'opening_funds').lastDays ?? null;
}
