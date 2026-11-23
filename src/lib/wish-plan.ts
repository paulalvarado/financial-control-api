/**
 * Planificación de deseos (compras que el usuario quiere hacer), sin acceso a base de datos:
 * - Ahorro para comprar al contado: cuántos periodos (días, semanas, quincenas o meses) hay que
 *   apartar dinero y cuánto por periodo.
 * - Compra a cuotas: el menor número de cuotas cuya cuota cabe en lo que el usuario puede pagar
 *   por periodo (amortización francesa si hay tasa, división simple si es sin intereses).
 * - Recomendación entre ambas opciones.
 *
 * Todos los montos son centavos enteros; las tasas, puntos básicos anuales.
 * "Quincenal" es `semimonthly`: los días 15 y fin de mes (24 al año), como se paga el salario.
 */
import { diasEntre, siguienteQuincena, sumarDias, sumarMeses, sumarQuincenas } from './dates.js';

/** Frecuencias en las que se puede ahorrar o pagar un deseo. */
export const FRECUENCIAS_PLAN = ['daily', 'weekly', 'semimonthly', 'monthly'] as const;
export type FrecuenciaPlan = (typeof FRECUENCIAS_PLAN)[number];

/** Periodos por año de cada frecuencia. */
export const PERIODOS_POR_ANIO_PLAN: Record<FrecuenciaPlan, number> = {
  daily: 365,
  weekly: 52,
  semimonthly: 24,
  monthly: 12,
};

/** Horizonte máximo de un plan: 10 años. Más allá, el deseo no se considera alcanzable. */
const MAX_ANIOS = 10;

/** Máximo de periodos de un plan según la frecuencia. */
function maxPeriodos(frecuencia: FrecuenciaPlan): number {
  return PERIODOS_POR_ANIO_PLAN[frecuencia] * MAX_ANIOS;
}

/**
 * Convierte un monto mensual al equivalente por periodo (redondeado hacia abajo para no
 * prometer más de lo que el usuario puede apartar).
 *
 * @example montoPorPeriodo(30_000, 'weekly') → 6_923 (≈ $69.23 por semana con $300 al mes)
 */
export function montoPorPeriodo(mensualCentavos: number, frecuencia: FrecuenciaPlan): number {
  if (mensualCentavos <= 0) return 0;
  return Math.floor((mensualCentavos * 12) / PERIODOS_POR_ANIO_PLAN[frecuencia]);
}

/**
 * Fecha en la que se completa el periodo número `n` contando desde `desde`. En quincenal es el
 * n-ésimo día de pago (15 o fin de mes) posterior a `desde`.
 */
export function fechaTrasPeriodos(desde: string, frecuencia: FrecuenciaPlan, n: number): string {
  switch (frecuencia) {
    case 'daily':
      return sumarDias(desde, n);
    case 'weekly':
      return sumarDias(desde, 7 * n);
    case 'semimonthly':
      return sumarQuincenas(desde, n);
    default:
      return sumarMeses(desde, n);
  }
}

/**
 * Periodos completos que caben entre `desde` y `hasta` (mínimo 1 si la fecha es futura, porque
 * siempre se puede apartar al menos una vez; 0 si la fecha ya pasó).
 */
export function periodosHasta(desde: string, hasta: string, frecuencia: FrecuenciaPlan): number {
  const dias = diasEntre(desde, hasta);
  if (dias <= 0) return 0;
  switch (frecuencia) {
    case 'daily':
      return dias;
    case 'weekly':
      return Math.max(1, Math.floor(dias / 7));
    case 'semimonthly': {
      // Días de pago (15 y fin de mes) que caen hasta la fecha.
      let quincenas = 0;
      for (let fecha = siguienteQuincena(desde); fecha <= hasta; fecha = siguienteQuincena(fecha)) quincenas++;
      return Math.max(1, quincenas);
    }
    default: {
      // Meses calendario completos: se avanza mes a mes mientras no se pase de la fecha.
      let meses = 0;
      while (sumarMeses(desde, meses + 1) <= hasta) meses++;
      return Math.max(1, meses);
    }
  }
}

/** Plan de ahorro para comprar al contado. */
export interface PlanContado {
  /** Periodos que hay que apartar dinero (0 si ya se tiene todo). */
  periodos: number;
  /** Monto parejo por periodo (el total apartado cubre exactamente lo que falta o un poco más). */
  montoPorPeriodoCentavos: number;
  /** Fecha estimada en la que se completa el ahorro. */
  fechaEstimada: string;
}

/**
 * Cuánto tiempo hay que ahorrar para juntar `restanteCentavos` apartando hasta
 * `porPeriodoCentavos` en cada periodo.
 *
 * @returns null si no se puede apartar nada o si tomaría más de 10 años.
 */
export function planContado(
  restanteCentavos: number,
  porPeriodoCentavos: number,
  frecuencia: FrecuenciaPlan,
  hoy: string,
): PlanContado | null {
  if (restanteCentavos <= 0) return { periodos: 0, montoPorPeriodoCentavos: 0, fechaEstimada: hoy };
  if (porPeriodoCentavos <= 0) return null;
  const periodos = Math.ceil(restanteCentavos / porPeriodoCentavos);
  if (periodos > maxPeriodos(frecuencia)) return null;
  return {
    periodos,
    // Se reparte en partes iguales: con $100 de capacidad y $250 restantes son 3 × $83.34.
    montoPorPeriodoCentavos: Math.ceil(restanteCentavos / periodos),
    fechaEstimada: fechaTrasPeriodos(hoy, frecuencia, periodos),
  };
}

/** Plan de compra a cuotas. */
export interface PlanCuotas {
  cuotas: number;
  cuotaCentavos: number;
  /** Lo que se termina pagando en cuotas (sin la prima). */
  totalCentavos: number;
  /** Total pagado − monto financiado. */
  interesCentavos: number;
  /** Fecha de la última cuota (la primera es un periodo después de comprar). */
  fechaUltimaCuota: string;
}

/**
 * Cuota fija de un préstamo de `financiado` en `n` cuotas con tasa periódica `r`
 * (amortización francesa), redondeada hacia arriba al centavo para cubrir el saldo.
 */
export function cuotaFija(financiadoCentavos: number, tasaPeriodica: number, n: number): number {
  if (n <= 0) return financiadoCentavos;
  if (tasaPeriodica === 0) return Math.ceil(financiadoCentavos / n);
  return Math.ceil((financiadoCentavos * tasaPeriodica) / (1 - (1 + tasaPeriodica) ** -n));
}

/**
 * Menor número de cuotas cuya cuota no supera lo que el usuario puede pagar por periodo.
 *
 * @param financiadoCentavos Lo que se financia (precio − prima).
 * @param tasaAnualBp Tasa anual en puntos básicos; null o 0 = sin intereses.
 * @param porPeriodoCentavos Lo máximo que se puede pagar por periodo.
 * @returns null si la cuota nunca alcanza a cubrir el interés o si el plazo pasa de 10 años.
 */
export function planCuotas(
  financiadoCentavos: number,
  tasaAnualBp: number | null,
  porPeriodoCentavos: number,
  frecuencia: FrecuenciaPlan,
  hoy: string,
): PlanCuotas | null {
  if (financiadoCentavos <= 0 || porPeriodoCentavos <= 0) return null;
  const r = (tasaAnualBp ?? 0) / 10_000 / PERIODOS_POR_ANIO_PLAN[frecuencia];

  let n: number;
  if (r === 0) {
    n = Math.ceil(financiadoCentavos / porPeriodoCentavos);
  } else {
    // Si la cuota no cubre ni el interés del primer periodo, la deuda nunca baja.
    if (porPeriodoCentavos <= financiadoCentavos * r) return null;
    // Despeje de la fórmula francesa: n = −ln(1 − F·r / C) / ln(1 + r).
    n = Math.ceil(-Math.log(1 - (financiadoCentavos * r) / porPeriodoCentavos) / Math.log(1 + r));
  }
  n = Math.max(1, n);
  // El redondeo de la cuota al centavo puede pasarse por muy poco: se ajusta el plazo.
  while (cuotaFija(financiadoCentavos, r, n) > porPeriodoCentavos && n <= maxPeriodos(frecuencia)) n++;
  if (n > maxPeriodos(frecuencia)) return null;

  const cuota = cuotaFija(financiadoCentavos, r, n);
  return {
    cuotas: n,
    cuotaCentavos: cuota,
    totalCentavos: cuota * n,
    interesCentavos: cuota * n - financiadoCentavos,
    fechaUltimaCuota: fechaTrasPeriodos(hoy, frecuencia, n),
  };
}

/** Cuánto apartar por periodo para tener el dinero en una fecha objetivo. */
export interface PlanFechaObjetivo {
  periodos: number;
  montoPorPeriodoCentavos: number;
  /** true si ese monto cabe en lo que el usuario puede apartar por periodo. */
  alcanzable: boolean;
}

/**
 * Monto por periodo necesario para juntar lo que falta antes de la fecha objetivo.
 *
 * @returns null si no falta nada o si la fecha ya pasó.
 */
export function planParaFecha(
  restanteCentavos: number,
  porPeriodoCentavos: number,
  frecuencia: FrecuenciaPlan,
  hoy: string,
  fechaObjetivo: string,
): PlanFechaObjetivo | null {
  if (restanteCentavos <= 0) return null;
  const periodos = periodosHasta(hoy, fechaObjetivo, frecuencia);
  if (periodos === 0) return null;
  const monto = Math.ceil(restanteCentavos / periodos);
  return { periodos, montoPorPeriodoCentavos: monto, alcanzable: monto <= porPeriodoCentavos };
}

/** Opciones de compra para una frecuencia. */
export interface OpcionFrecuencia {
  frecuencia: FrecuenciaPlan;
  /** Lo que se puede apartar o pagar por periodo. */
  porPeriodoCentavos: number;
  contado: PlanContado | null;
  cuotas: PlanCuotas | null;
  fechaObjetivo: PlanFechaObjetivo | null;
}

/**
 * Qué conviene hacer:
 * - `buy_now`: ya está ahorrado todo; se puede comprar al contado hoy.
 * - `installments`: cuotas sin intereses que caben en el presupuesto (se tiene hoy y cuesta lo mismo).
 * - `save`: ahorrar y comprar al contado (con intereses, las cuotas salen más caras).
 * - `no_capacity`: no sobra dinero cada mes, o tomaría más de 10 años.
 */
export type TipoRecomendacion = 'buy_now' | 'installments' | 'save' | 'no_capacity';

export interface Recomendacion {
  tipo: TipoRecomendacion;
  frecuencia: FrecuenciaPlan;
  /** Intereses que se evitan ahorrando en lugar de comprar a cuotas (solo en `save`). */
  interesEvitadoCentavos: number;
}

/** Plan completo de un deseo. */
export interface PlanDeseo {
  precioCentavos: number;
  ahorradoCentavos: number;
  restanteCentavos: number;
  presupuestoMensualCentavos: number;
  opciones: OpcionFrecuencia[];
  recomendacion: Recomendacion;
}

/**
 * Arma el plan de un deseo para las cuatro frecuencias y elige una recomendación.
 *
 * Lo ya ahorrado cuenta como prima si se compra a cuotas (se financia solo lo que falta).
 *
 * @param presupuestoMensualCentavos Lo que el usuario puede destinar al deseo por mes.
 * @param frecuenciaPreferida Frecuencia que se usa para la recomendación (p. ej. la de su salario).
 */
export function armarPlanDeseo({
  precioCentavos,
  ahorradoCentavos,
  tasaAnualBp,
  presupuestoMensualCentavos,
  hoy,
  fechaObjetivo,
  frecuenciaPreferida = 'monthly',
}: {
  precioCentavos: number;
  ahorradoCentavos: number;
  tasaAnualBp: number | null;
  presupuestoMensualCentavos: number;
  hoy: string;
  fechaObjetivo?: string | null;
  frecuenciaPreferida?: FrecuenciaPlan;
}): PlanDeseo {
  const restante = Math.max(0, precioCentavos - ahorradoCentavos);

  const opciones = FRECUENCIAS_PLAN.map((frecuencia): OpcionFrecuencia => {
    const porPeriodo = montoPorPeriodo(presupuestoMensualCentavos, frecuencia);
    return {
      frecuencia,
      porPeriodoCentavos: porPeriodo,
      contado: planContado(restante, porPeriodo, frecuencia, hoy),
      cuotas: planCuotas(restante, tasaAnualBp, porPeriodo, frecuencia, hoy),
      fechaObjetivo: fechaObjetivo ? planParaFecha(restante, porPeriodo, frecuencia, hoy, fechaObjetivo) : null,
    };
  });

  const base = { precioCentavos, ahorradoCentavos, restanteCentavos: restante, presupuestoMensualCentavos, opciones };
  const preferida = opciones.find((o) => o.frecuencia === frecuenciaPreferida) as OpcionFrecuencia;
  const recomendacion = (tipo: TipoRecomendacion, interesEvitadoCentavos = 0): PlanDeseo => ({
    ...base,
    recomendacion: { tipo, frecuencia: frecuenciaPreferida, interesEvitadoCentavos },
  });

  if (restante === 0) return recomendacion('buy_now');
  if (!preferida.contado && !preferida.cuotas) return recomendacion('no_capacity');
  const sinIntereses = !tasaAnualBp;
  if (sinIntereses && preferida.cuotas) return recomendacion('installments');
  return recomendacion('save', preferida.cuotas?.interesCentavos ?? 0);
}
