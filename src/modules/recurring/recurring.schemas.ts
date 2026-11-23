/**
 * Esquemas de validación del módulo de recurrentes.
 */
import { z } from 'zod';
import { FRECUENCIAS_RECURRENTE, MODOS_RECURRENTE } from '../../db/schema/index.js';
import { parcial, zCentavos, zFecha, zId, zTextoOpcional } from '../../lib/schemas.js';

/** Campos de una regla recurrente. */
const camposRecurrente = z.object({
  name: z.string().trim().min(1, 'Ponle un nombre').max(60),
  type: z.enum(['income', 'expense']),
  amountCents: zCentavos,
  accountId: zId,
  categoryId: zId,
  frequency: z.enum(FRECUENCIAS_RECURRENTE).default('monthly'),
  dayOfMonth: z.number().int().min(1).max(31).nullish(),
  nextDate: zFecha,
  mode: z.enum(MODOS_RECURRENTE).default('remind'),
  /** Hasta cuántos días antes puede llegar (0 = llega en su fecha). */
  earlyDays: z.number().int().min(0).max(15).default(0),
  active: z.boolean().default(true),
  notes: zTextoOpcional(300),
});

/** Cuerpo de POST /recurring. */
export const esquemaCrearRecurrente = camposRecurrente;
/** Cuerpo de PATCH /recurring/:id. */
export const esquemaActualizarRecurrente = parcial(camposRecurrente);
/** Cuerpo de POST /recurring/:id/register: permite ajustar monto, fecha o cuenta de esta ocurrencia. */
export const esquemaRegistrarOcurrencia = z.object({
  amountCents: zCentavos.optional(),
  date: zFecha.optional(),
  accountId: zId.optional(),
});

export type DatosCrearRecurrente = z.infer<typeof esquemaCrearRecurrente>;
export type DatosActualizarRecurrente = z.infer<typeof esquemaActualizarRecurrente>;
