/**
 * Esquemas de validación de la integración con Gmail: reglas de extracción, prueba de reglas y
 * aprobación de gastos detectados.
 */
import { z } from 'zod';
import { REGEX_MONTO_GENERICA, validarRegex } from '../../lib/email-parse.js';
import { parcial, zCentavos, zFecha, zId, zTextoOpcional } from '../../lib/schemas.js';

/** Expresión regular válida y con al menos un grupo de captura. */
const zRegex = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .superRefine((valor, ctx) => {
    const error = validarRegex(valor);
    if (error) ctx.addIssue({ code: 'custom', message: `Expresión inválida: ${error}` });
    else if (!/\((?!\?)/.test(valor))
      ctx.addIssue({ code: 'custom', message: 'Debe tener un grupo ( ) que capture el valor' });
  });

/** Campos de una regla. */
const camposRegla = z.object({
  name: z.string().trim().min(1, 'Ponle un nombre').max(60),
  fromPattern: z.string().trim().min(3, 'Indica el remitente (o parte de él)').max(200),
  subjectPattern: zTextoOpcional(120),
  amountRegex: zRegex.default(REGEX_MONTO_GENERICA),
  merchantRegex: zRegex.nullish(),
  defaultCategoryId: zId.nullish(),
  defaultAccountId: zId.nullish(),
  active: z.boolean().default(true),
});

/** Cuerpo de POST /email-rules. */
export const esquemaCrearRegla = camposRegla;
/** Cuerpo de PATCH /email-rules/:id. */
export const esquemaActualizarRegla = parcial(camposRegla);

/** Cuerpo de POST /email-rules/test: prueba una regla contra un texto pegado por el usuario. */
export const esquemaProbarRegla = z.object({
  amountRegex: zRegex.default(REGEX_MONTO_GENERICA),
  merchantRegex: zRegex.nullish(),
  subject: z.string().max(300).default(''),
  text: z.string().min(1, 'Pega el texto del correo').max(20_000),
});

/** Cuerpo de POST /detected-expenses/:id/approve: ajustes antes de registrar. */
export const esquemaAprobar = z.object({
  amountCents: zCentavos.optional(),
  categoryId: zId.optional(),
  accountId: zId.optional(),
  date: zFecha.optional(),
  description: zTextoOpcional(120),
});

/** Query de GET /detected-expenses. */
export const esquemaListarDetectados = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
});

export type DatosRegla = z.infer<typeof esquemaCrearRegla>;
export type DatosAprobar = z.infer<typeof esquemaAprobar>;
