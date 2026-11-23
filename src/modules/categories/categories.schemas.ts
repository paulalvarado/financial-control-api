/**
 * Esquemas de validación del módulo de categorías.
 */
import { z } from 'zod';
import { TIPOS_CATEGORIA } from '../../db/schema/index.js';
import { parcial, zBooleanoQuery, zColor, zIcono, zId } from '../../lib/schemas.js';

/** Cuerpo de POST /categories. */
export const esquemaCrearCategoria = z.object({
  name: z.string().trim().min(1, 'Ponle un nombre').max(40),
  kind: z.enum(TIPOS_CATEGORIA),
  parentId: zId.nullish(),
  color: zColor.nullish(),
  icon: zIcono.nullish(),
});

/** Cuerpo de PATCH /categories/:id (el tipo no se puede cambiar). */
export const esquemaActualizarCategoria = parcial(esquemaCrearCategoria.omit({ kind: true })).extend({
  archived: z.boolean().optional(),
});

/** Query de GET /categories. */
export const esquemaListarCategorias = z.object({
  kind: z.enum(TIPOS_CATEGORIA).optional(),
  archived: zBooleanoQuery,
});

/** Query de DELETE /categories/:id: categoría a la que se mueven sus movimientos. */
export const esquemaEliminarCategoria = z.object({ reassignTo: zId.optional() });

export type DatosCrearCategoria = z.infer<typeof esquemaCrearCategoria>;
export type DatosActualizarCategoria = z.infer<typeof esquemaActualizarCategoria>;
