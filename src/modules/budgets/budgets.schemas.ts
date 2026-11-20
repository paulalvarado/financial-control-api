/**
 * Esquemas de validación del módulo de presupuestos.
 */
import { z } from 'zod';
import { zCentavos, zId, zMes } from '../../lib/schemas.js';

/** Porcentajes de alerta: entre 1 y 4 valores de 1 a 200, sin repetir. */
const zUmbrales = z
  .array(z.number().int().min(1).max(200))
  .min(1)
  .max(4)
  .transform((v) => [...new Set(v)].sort((a, b) => a - b));

/** Cuerpo de POST /budgets. */
export const esquemaCrearPresupuesto = z.object({
  categoryId: zId,
  amountCents: zCentavos,
  thresholds: zUmbrales.default([80, 100]),
  active: z.boolean().default(true),
});

/** Cuerpo de PATCH /budgets/:id. */
export const esquemaActualizarPresupuesto = z.object({
  amountCents: zCentavos.optional(),
  thresholds: zUmbrales.optional(),
  active: z.boolean().optional(),
});

/** Query de GET /budgets. */
export const esquemaListarPresupuestos = z.object({ month: zMes.optional() });

export type DatosCrearPresupuesto = z.infer<typeof esquemaCrearPresupuesto>;
export type DatosActualizarPresupuesto = z.infer<typeof esquemaActualizarPresupuesto>;
