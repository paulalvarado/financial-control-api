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
  debt_reminder_days: [3, 0],
  quiet_hours: { start: '22:00', end: '07:00' },
} as const;

/** Claves de ajustes válidas. */
export type ClaveAjuste = keyof typeof AJUSTES_POR_DEFECTO;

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
