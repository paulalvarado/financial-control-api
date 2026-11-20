/**
 * Esquemas de validación del módulo de movimientos.
 */
import { z } from 'zod';
import { ORIGENES_MOVIMIENTO, TIPOS_MOVIMIENTO } from '../../db/schema/index.js';
import { zCentavos, zFecha, zId, zTextoOpcional } from '../../lib/schemas.js';

/** Campos editables de un movimiento. */
const camposMovimiento = {
  type: z.enum(TIPOS_MOVIMIENTO),
  amountCents: zCentavos,
  accountId: zId,
  toAccountId: zId.nullish(),
  categoryId: zId.nullish(),
  date: zFecha,
  description: zTextoOpcional(120),
  notes: zTextoOpcional(500),
};

/** Cuerpo de POST /transactions. */
export const esquemaCrearMovimiento = z.object(camposMovimiento);

/** Cuerpo de PATCH /transactions/:id. */
export const esquemaActualizarMovimiento = z.object(camposMovimiento).partial();

/** Query de GET /transactions (filtros + paginación por cursor). */
export const esquemaListarMovimientos = z.object({
  type: z.enum(TIPOS_MOVIMIENTO).optional(),
  accountId: zId.optional(),
  categoryId: zId.optional(),
  from: zFecha.optional(),
  to: zFecha.optional(),
  q: z.string().trim().max(60).optional(),
  source: z.enum(ORIGENES_MOVIMIENTO).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}_\d+$/)
    .optional(),
});

/** Query de GET /transactions/suggest-category. */
export const esquemaSugerirCategoria = z.object({
  q: z.string().trim().min(2).max(60),
  type: z.enum(['income', 'expense']).default('expense'),
});

export type DatosCrearMovimiento = z.infer<typeof esquemaCrearMovimiento>;
export type DatosActualizarMovimiento = z.infer<typeof esquemaActualizarMovimiento>;
export type FiltrosMovimientos = z.infer<typeof esquemaListarMovimientos>;
