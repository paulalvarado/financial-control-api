/**
 * Rutas /api/v1/reports: datos para las gráficas y exportación CSV.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { errorValidacion } from '../../lib/errors.js';
import { zFecha } from '../../lib/schemas.js';
import { validar } from '../../lib/validation.js';
import { evolucionDeuda, exportarCsv, porCategoria, resumenMensual } from './reports.service.js';

/** Cantidad de meses (1 a 24). */
const zMeses = z.coerce.number().int().min(1).max(24);

/** Rango de fechas obligatorio y ordenado. */
const zRango = z
  .object({ from: zFecha, to: zFecha })
  .refine((r) => r.from <= r.to, { message: 'La fecha inicial debe ser anterior a la final', path: ['from'] });

/**
 * - GET /monthly?months=6                      → ingresos, gastos y balance por mes
 * - GET /by-category?from&to&kind=expense      → total por categoría (madres)
 * - GET /debt-evolution?months=12              → deuda total al cierre de cada mes
 * - GET /export.csv?from&to                    → descarga de movimientos en CSV
 */
export function rutasReportes(db: Db) {
  return new Hono()
    .get('/monthly', validar('query', z.object({ months: zMeses.default(6) })), (c) =>
      c.json({ data: resumenMensual(db, c.req.valid('query').months) }),
    )
    .get(
      '/by-category',
      validar('query', zRango.and(z.object({ kind: z.enum(['income', 'expense']).default('expense') }))),
      (c) => {
        const { from, to, kind } = c.req.valid('query');
        return c.json({ data: porCategoria(db, from, to, kind) });
      },
    )
    .get('/debt-evolution', validar('query', z.object({ months: zMeses.default(12) })), (c) =>
      c.json({ data: evolucionDeuda(db, c.req.valid('query').months) }),
    )
    .get('/export.csv', validar('query', zRango), (c) => {
      const { from, to } = c.req.valid('query');
      if (from.slice(0, 4) < '2000') throw errorValidacion('Rango inválido');
      return c.body(exportarCsv(db, from, to), 200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="movimientos_${from}_${to}.csv"`,
      });
    });
}
