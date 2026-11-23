/**
 * Esquemas de validación del módulo de deseos (compras planificadas), sus aportes, el plan de
 * compra y el registro de la compra.
 */
import { z } from 'zod';
import { ESTADOS_DESEO, PRIORIDADES_DESEO } from '../../db/schema/index.js';
import { parcial, zCentavos, zCentavosNoNegativo, zFecha, zId, zTextoOpcional } from '../../lib/schemas.js';

/** Tasa anual en puntos básicos (0 a 1000 %). */
const zTasaBp = z.number().int().min(0).max(100_000);

/** Enlace opcional al producto: solo http(s). */
const zEnlace = zTextoOpcional(500).refine((v) => !v || /^https?:\/\/\S+$/i.test(v), {
  message: 'El enlace debe empezar con http:// o https://',
});

/** Campos editables de un deseo. */
const camposDeseo = {
  name: z.string().trim().min(1, 'Ponle un nombre al deseo').max(60),
  priceCents: zCentavos,
  categoryId: zId.nullish(),
  priority: z.enum(PRIORIDADES_DESEO).default('medium'),
  annualInterestRateBp: zTasaBp.nullish(),
  targetDate: zFecha.nullish(),
  url: zEnlace,
  notes: zTextoOpcional(500),
};

/** Cuerpo de POST /wishes. */
export const esquemaCrearDeseo = z.object(camposDeseo);

/**
 * Cuerpo de PATCH /wishes/:id. El estado solo cambia entre activo y cancelado; "comprado" se
 * registra con POST /wishes/:id/purchase.
 */
export const esquemaActualizarDeseo = parcial(z.object(camposDeseo)).extend({
  status: z.enum(['active', 'cancelled']).optional(),
});

/** Query de GET /wishes. */
export const esquemaListarDeseos = z.object({ status: z.enum(ESTADOS_DESEO).optional() });

/**
 * Cuerpo de POST /wishes/:id/contributions: dinero apartado para el deseo.
 * `fromAccountId`: cuenta de donde sale el dinero; si es distinta de la cuenta de ahorro se crea
 * la transferencia hacia ella. Sin cuenta (o la misma de ahorro) no se mueve dinero.
 */
export const esquemaAporte = z.object({
  amountCents: zCentavos,
  date: zFecha.optional(),
  notes: zTextoOpcional(200),
  fromAccountId: zId.optional(),
});

/** Cuerpo de PUT /wishes/savings: cuenta de ahorro de los deseos (null = ninguna). */
export const esquemaCuentaAhorro = z.object({ accountId: zId.nullable() });

/** Parámetros de DELETE /wishes/:id/contributions/:contributionId. */
export const esquemaParamAporte = z.object({ id: zId, contributionId: zId });

/** Query de GET /wishes/:id/plan: lo que el usuario puede destinar al mes (si no, el sugerido). */
export const esquemaPlan = z.object({
  monthlyCents: z.coerce.number().int().min(0).max(100_000_000_000).optional(),
});

/**
 * Cuerpo de POST /wishes/:id/purchase según cómo se compró:
 * - `none`: solo se marca como comprado (el gasto ya se registró por otro lado).
 * - `cash`: se registra el gasto al contado en la cuenta elegida.
 * - `installments`: se crea la deuda con las cuotas y, si hubo prima, su gasto.
 */
export const esquemaComprar = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('none'), date: zFecha.optional() }),
  z.object({
    mode: z.literal('cash'),
    date: zFecha.optional(),
    accountId: zId,
    categoryId: zId.optional(),
    /** Precio final pagado; por defecto, el precio del deseo. */
    amountCents: zCentavos.optional(),
  }),
  z.object({
    mode: z.literal('installments'),
    date: zFecha.optional(),
    frequency: z.enum(['weekly', 'biweekly', 'semimonthly', 'monthly']),
    installments: z.number().int().min(1).max(1200),
    installmentCents: zCentavos,
    annualInterestRateBp: zTasaBp.nullish(),
    /** Prima o enganche pagado el día de la compra. */
    downPaymentCents: zCentavosNoNegativo.default(0),
    /** Cuenta de la prima y cuenta habitual para pagar las cuotas. */
    accountId: zId.optional(),
    categoryId: zId.optional(),
    /** Tienda o financiera. */
    counterparty: zTextoOpcional(60),
  }),
]);

export type DatosCrearDeseo = z.infer<typeof esquemaCrearDeseo>;
export type DatosActualizarDeseo = z.infer<typeof esquemaActualizarDeseo>;
export type DatosAporte = z.infer<typeof esquemaAporte>;
export type DatosCuentaAhorro = z.infer<typeof esquemaCuentaAhorro>;
export type DatosComprar = z.infer<typeof esquemaComprar>;
