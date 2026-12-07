/**
 * Rutas /api/v1/settings: preferencias de alertas, notificaciones y fondos iniciales.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { MAX_DIAS_FONDOS_INICIALES } from '../../lib/budget-month.js';
import { validar } from '../../lib/validation.js';
import { ajustesPublicos, guardarAjuste } from './settings.service.js';

/** Hora `HH:MM` en 24 h. */
const zHora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (HH:MM)');

/** Cuerpo de PATCH /settings (todo opcional). */
const esquemaAjustes = z.object({
  debtReminderDays: z.array(z.number().int().min(0).max(30)).max(5).optional(),
  quietHours: z.object({ enabled: z.boolean(), start: zHora, end: zHora }).optional(),
  notificationTypes: z.record(z.string(), z.boolean()).optional(),
  /** Últimos días del mes cuyos ingresos cuentan para el siguiente (null = desactivado). */
  openingFunds: z.object({ lastDays: z.number().int().min(1).max(MAX_DIAS_FONDOS_INICIALES).nullable() }).optional(),
});

/**
 * - GET   / → ajustes visibles
 * - PATCH / → actualiza los enviados y devuelve todos
 */
export function rutasAjustes(db: Db) {
  return new Hono()
    .get('/', (c) => c.json({ data: ajustesPublicos(db) }))
    .patch('/', validar('json', esquemaAjustes), (c) => {
      const cambios = c.req.valid('json');
      if (cambios.debtReminderDays) {
        guardarAjuste(
          db,
          'debt_reminder_days',
          [...new Set(cambios.debtReminderDays)].sort((a, b) => b - a),
        );
      }
      if (cambios.quietHours) guardarAjuste(db, 'quiet_hours', cambios.quietHours);
      if (cambios.openingFunds) guardarAjuste(db, 'opening_funds', cambios.openingFunds);
      if (cambios.notificationTypes) {
        guardarAjuste(db, 'notification_types', {
          ...ajustesPublicos(db).notificationTypes,
          ...cambios.notificationTypes,
        });
      }
      return c.json({ data: ajustesPublicos(db) });
    });
}
