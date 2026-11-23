/**
 * Servicio de deseos: cosas que el usuario quiere comprar (p. ej. una consola), cuánto lleva
 * apartado, el plan para comprarlas (ahorrando al contado o a cuotas, por día, semana, quincena
 * o mes) y el registro de la compra.
 *
 * Reglas:
 * - Lo ahorrado = Σ aportes del deseo.
 * - Cuenta de ahorro (ajuste `wish_savings`): un aporte desde otra cuenta crea la transferencia
 *   hacia ella; quitar el aporte la anula. Sin cuenta de ahorro, los aportes son virtuales.
 * - La capacidad de ahorro sale del historial: promedio de ingresos − gastos de los últimos
 *   3 meses completos con movimientos. Se sugiere destinar la mitad para dejar colchón.
 * - Comprar al contado crea el gasto; comprar a cuotas crea la deuda (y el gasto de la prima).
 */
import { and, asc, desc, eq, getTableColumns, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  accounts,
  categories,
  recurringRules,
  transactions,
  type Wish,
  wishContributions,
  wishes,
} from '../../db/schema/index.js';
import { hoy, mesDe, ultimosMeses } from '../../lib/dates.js';
import { conflicto, errorValidacion, noEncontrado } from '../../lib/errors.js';
import { armarPlanDeseo, type FrecuenciaPlan, type PlanDeseo } from '../../lib/wish-plan.js';
import { exigirCuentaActiva, obtenerCuenta, sqlSaldoCuenta } from '../accounts/accounts.service.js';
import { categoriaPorNombre, obtenerCategoria } from '../categories/categories.service.js';
import { totalesDelMes } from '../dashboard/dashboard.service.js';
import { crearDeuda } from '../debts/debts.service.js';
import { guardarAjuste, leerAjuste } from '../settings/settings.service.js';
import { crearMovimiento } from '../transactions/transactions.service.js';
import type {
  DatosActualizarDeseo,
  DatosAporte,
  DatosComprar,
  DatosCrearDeseo,
  DatosCuentaAhorro,
} from './wishes.schemas.js';

/** Porción de lo que sobra cada mes que se sugiere destinar a un deseo. */
export const PORCENTAJE_SUGERIDO = 50;

/** Meses completos que se promedian para estimar la capacidad de ahorro. */
const MESES_HISTORIAL = 3;

/** Orden de prioridad para la lista. */
const ORDEN_PRIORIDAD: Record<Wish['priority'], number> = { high: 0, medium: 1, low: 2 };
/** Orden de estado para la lista (activos primero). */
const ORDEN_ESTADO: Record<Wish['status'], number> = { active: 0, purchased: 1, cancelled: 2 };

/** Movimiento creado por la compra (para que las rutas revisen presupuestos). */
export interface MovimientoCompra {
  id: number;
  type: string;
  date: string;
  categoryId: number | null;
}

/** Total apartado, cantidad de aportes y fecha del último aporte de un deseo. */
function totalesAportes(db: Db, wishId: number) {
  const fila = db
    .select({
      total: sql<number>`COALESCE(SUM(${wishContributions.amountCents}), 0)`.mapWith(Number),
      cantidad: sql<number>`COUNT(*)`.mapWith(Number),
      ultimo: sql<string | null>`MAX(${wishContributions.date})`,
    })
    .from(wishContributions)
    .where(eq(wishContributions.wishId, wishId))
    .get();
  return { total: fila?.total ?? 0, cantidad: fila?.cantidad ?? 0, ultimo: fila?.ultimo ?? null };
}

/**
 * Enriquece un deseo con lo ahorrado, lo que falta y el porcentaje de avance.
 */
export function resumirDeseo(db: Db, deseo: Wish & { categoryName?: string | null; categoryIcon?: string | null }) {
  const { total, cantidad, ultimo } = totalesAportes(db, deseo.id);
  return {
    ...deseo,
    savedCents: total,
    remainingCents: Math.max(0, deseo.priceCents - total),
    percentSaved: Math.min(100, Math.round((total / deseo.priceCents) * 100)),
    contributionCount: cantidad,
    lastContributionDate: ultimo,
  };
}

/** Consulta base de deseos con el nombre e ícono de su categoría. */
function consultaDeseos(db: Db) {
  return db
    .select({ ...getTableColumns(wishes), categoryName: categories.name, categoryIcon: categories.icon })
    .from(wishes)
    .leftJoin(categories, eq(wishes.categoryId, categories.id));
}

/** Devuelve el deseo (sin calcular) o lanza 404. */
function buscarDeseo(db: Db, id: number) {
  const deseo = consultaDeseos(db).where(eq(wishes.id, id)).get();
  if (!deseo) throw noEncontrado('El deseo no existe');
  return deseo;
}

/**
 * Lista los deseos: activos primero, luego por prioridad y por fecha de creación.
 */
export function listarDeseos(db: Db, filtros: { status?: Wish['status'] }) {
  return consultaDeseos(db)
    .where(filtros.status ? eq(wishes.status, filtros.status) : undefined)
    .orderBy(asc(wishes.createdAt))
    .all()
    .map((d) => resumirDeseo(db, d))
    .sort(
      (a, b) =>
        ORDEN_ESTADO[a.status] - ORDEN_ESTADO[b.status] || ORDEN_PRIORIDAD[a.priority] - ORDEN_PRIORIDAD[b.priority],
    );
}

/**
 * Detalle de un deseo con sus aportes (del más reciente al más antiguo). Cada aporte trae la
 * cuenta de donde salió el dinero si creó una transferencia que sigue vigente.
 */
export function obtenerDeseo(db: Db, id: number) {
  const deseo = buscarDeseo(db, id);
  const aportes = db
    .select({
      ...getTableColumns(wishContributions),
      fromAccountId: transactions.accountId,
      fromAccountName: accounts.name,
    })
    .from(wishContributions)
    .leftJoin(transactions, and(eq(wishContributions.transactionId, transactions.id), isNull(transactions.deletedAt)))
    .leftJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(eq(wishContributions.wishId, id))
    .orderBy(desc(wishContributions.date), desc(wishContributions.id))
    .all();
  return { ...resumirDeseo(db, deseo), contributions: aportes };
}

/** Verifica que la categoría exista y sea de gasto. */
function exigirCategoriaGasto(db: Db, categoriaId: number) {
  const categoria = obtenerCategoria(db, categoriaId);
  if (categoria.kind !== 'expense' || categoria.isSystem) {
    throw errorValidacion('Elige una categoría de gasto', { categoryId: 'Categoría inválida' });
  }
}

/** Crea un deseo. */
export function crearDeseo(db: Db, datos: DatosCrearDeseo) {
  if (datos.categoryId) exigirCategoriaGasto(db, datos.categoryId);
  const creado = db.insert(wishes).values(datos).returning({ id: wishes.id }).get();
  return obtenerDeseo(db, creado.id);
}

/**
 * Edita un deseo o lo cancela/reactiva.
 *
 * @throws 409 si ya fue comprado.
 */
export function actualizarDeseo(db: Db, id: number, datos: DatosActualizarDeseo) {
  const actual = buscarDeseo(db, id);
  if (actual.status === 'purchased') throw conflicto('Este deseo ya fue comprado');
  if (datos.categoryId) exigirCategoriaGasto(db, datos.categoryId);
  db.update(wishes).set(datos).where(eq(wishes.id, id)).run();
  return obtenerDeseo(db, id);
}

/**
 * Elimina un deseo y sus aportes. El gasto o la deuda de la compra y las transferencias a la
 * cuenta de ahorro, si las hubo, se conservan (el dinero sigue ahorrado).
 */
export function eliminarDeseo(db: Db, id: number) {
  buscarDeseo(db, id);
  db.delete(wishes).where(eq(wishes.id, id)).run();
}

/**
 * Cuenta de ahorro de los deseos con su saldo, o null si no se eligió o está archivada.
 */
export function cuentaDeAhorro(db: Db) {
  const { accountId } = leerAjuste<{ accountId: number | null }>(db, 'wish_savings');
  if (!accountId) return null;
  return (
    db
      .select({ id: accounts.id, name: accounts.name, type: accounts.type, balanceCents: sqlSaldoCuenta })
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.archived, false)))
      .get() ?? null
  );
}

/**
 * Resumen de la cuenta de ahorro: su saldo, lo apartado para deseos activos y lo libre
 * (saldo − apartado; negativo si se usó parte de lo ahorrado en otra cosa).
 */
export function resumenAhorro(db: Db) {
  const cuenta = cuentaDeAhorro(db);
  const fila = db
    .select({ total: sql<number>`COALESCE(SUM(${wishContributions.amountCents}), 0)`.mapWith(Number) })
    .from(wishContributions)
    .innerJoin(wishes, eq(wishContributions.wishId, wishes.id))
    .where(eq(wishes.status, 'active'))
    .get();
  const apartado = fila?.total ?? 0;
  return { account: cuenta, reservedCents: apartado, freeCents: cuenta ? cuenta.balanceCents - apartado : null };
}

/**
 * Elige (o quita, con null) la cuenta de ahorro de los deseos. No mueve aportes anteriores.
 *
 * @throws 400 si es una tarjeta de crédito · 409 si está archivada.
 */
export function elegirCuentaDeAhorro(db: Db, { accountId }: DatosCuentaAhorro) {
  if (accountId !== null) {
    exigirCuentaActiva(db, accountId);
    if (obtenerCuenta(db, accountId).type === 'credit_card') {
      throw errorValidacion('Una tarjeta de crédito no sirve para ahorrar', { accountId: 'Elige otra cuenta' });
    }
  }
  guardarAjuste(db, 'wish_savings', { accountId });
  return resumenAhorro(db);
}

/**
 * Registra dinero apartado para un deseo activo. Si viene de una cuenta distinta de la de
 * ahorro, crea la transferencia hacia la cuenta de ahorro en la misma transacción.
 *
 * @throws 409 si el deseo no está activo · 400 si se indica la cuenta de origen sin haber
 *   elegido cuenta de ahorro.
 */
export function agregarAporte(db: Db, id: number, aporte: DatosAporte) {
  const deseo = buscarDeseo(db, id);
  if (deseo.status !== 'active') throw conflicto('Solo se puede apartar dinero para deseos activos');
  const fecha = aporte.date ?? hoy();
  const ahorro = cuentaDeAhorro(db);
  if (aporte.fromAccountId && !ahorro) {
    throw errorValidacion('Primero elige la cuenta de ahorro de los deseos', { fromAccountId: 'Sin cuenta de ahorro' });
  }

  db.transaction(() => {
    let transferenciaId: number | null = null;
    if (ahorro && aporte.fromAccountId && aporte.fromAccountId !== ahorro.id) {
      transferenciaId = crearMovimiento(db, {
        type: 'transfer',
        amountCents: aporte.amountCents,
        accountId: aporte.fromAccountId,
        toAccountId: ahorro.id,
        categoryId: null,
        date: fecha,
        description: `Ahorro: ${deseo.name}`,
        notes: aporte.notes ?? null,
      }).id;
    }
    db.insert(wishContributions)
      .values({
        wishId: id,
        date: fecha,
        amountCents: aporte.amountCents,
        notes: aporte.notes ?? null,
        transactionId: transferenciaId,
      })
      .run();
  });
  return obtenerDeseo(db, id);
}

/**
 * Elimina un aporte (por error). Si creó una transferencia a la cuenta de ahorro, la anula
 * (eliminación lógica: el dinero vuelve a la cuenta de origen y se puede restaurar).
 */
export function eliminarAporte(db: Db, id: number, aporteId: number) {
  buscarDeseo(db, id);
  db.transaction(() => {
    const borrado = db
      .delete(wishContributions)
      .where(and(eq(wishContributions.id, aporteId), eq(wishContributions.wishId, id)))
      .returning({ transactionId: wishContributions.transactionId })
      .get();
    if (!borrado) throw noEncontrado('El aporte no existe');
    if (borrado.transactionId) {
      db.update(transactions)
        .set({ deletedAt: new Date().toISOString() })
        .where(and(eq(transactions.id, borrado.transactionId), isNull(transactions.deletedAt)))
        .run();
    }
  });
  return obtenerDeseo(db, id);
}

/**
 * Capacidad de ahorro mensual estimada desde el historial.
 *
 * Promedia ingresos y gastos (sin transferencias ni ajustes) de los últimos 3 meses completos
 * que tienen movimientos. Si aún no hay meses completos, usa el mes en curso.
 *
 * @returns `basis`: `history` (meses completos), `current_month` (mes en curso) o `none` (sin datos).
 */
export function capacidadDeAhorro(db: Db, fechaHoy = hoy()) {
  const mesActual = mesDe(fechaHoy);
  const conDatos = (meses: string[]) =>
    meses
      .map((month) => ({ month, ...totalesDelMes(db, month) }))
      .filter((m) => m.incomeCents > 0 || m.expenseCents > 0);

  // ultimosMeses incluye el mes actual al final: se descarta para quedarse con los completos.
  let meses = conDatos(ultimosMeses(MESES_HISTORIAL + 1, mesActual).slice(0, MESES_HISTORIAL));
  let basis: 'history' | 'current_month' | 'none' = 'history';
  if (meses.length === 0) {
    meses = conDatos([mesActual]);
    basis = meses.length ? 'current_month' : 'none';
  }

  const promedio = (campo: 'incomeCents' | 'expenseCents') =>
    meses.length ? Math.round(meses.reduce((s, m) => s + m[campo], 0) / meses.length) : 0;
  const ingresos = promedio('incomeCents');
  const gastos = promedio('expenseCents');
  const libre = ingresos - gastos;
  // Se sugiere en dólares cerrados (más fácil de recordar y apartar).
  const sugerido = libre > 0 ? Math.floor((libre * PORCENTAJE_SUGERIDO) / 100 / 100) * 100 : 0;

  return {
    basis,
    months: meses,
    averageIncomeCents: ingresos,
    averageExpenseCents: gastos,
    freeCents: libre,
    suggestedPercent: PORCENTAJE_SUGERIDO,
    suggestedMonthlyCents: sugerido,
  };
}

/**
 * Frecuencia con la que el usuario cobra: la del ingreso recurrente activo más grande
 * (p. ej. salario quincenal). Cada 2 semanas se trata como quincenal y anual como mensual.
 * Por defecto, mensual.
 */
export function frecuenciaDeCobro(db: Db): FrecuenciaPlan {
  const regla = db
    .select({ frequency: recurringRules.frequency })
    .from(recurringRules)
    .where(and(eq(recurringRules.type, 'income'), eq(recurringRules.active, true)))
    .orderBy(desc(recurringRules.amountCents))
    .get();
  if (!regla || regla.frequency === 'yearly') return 'monthly';
  if (regla.frequency === 'biweekly') return 'semimonthly';
  return regla.frequency;
}

/** Convierte el plan interno al formato de la API (campos en inglés). */
function planApi(plan: PlanDeseo) {
  return {
    priceCents: plan.precioCentavos,
    savedCents: plan.ahorradoCentavos,
    remainingCents: plan.restanteCentavos,
    monthlyBudgetCents: plan.presupuestoMensualCentavos,
    options: plan.opciones.map((o) => ({
      frequency: o.frecuencia,
      perPeriodCents: o.porPeriodoCentavos,
      cash: o.contado && {
        periods: o.contado.periodos,
        amountPerPeriodCents: o.contado.montoPorPeriodoCentavos,
        estimatedDate: o.contado.fechaEstimada,
      },
      installments: o.cuotas && {
        count: o.cuotas.cuotas,
        installmentCents: o.cuotas.cuotaCentavos,
        totalCents: o.cuotas.totalCentavos,
        interestCents: o.cuotas.interesCentavos,
        lastDate: o.cuotas.fechaUltimaCuota,
      },
      target: o.fechaObjetivo && {
        periods: o.fechaObjetivo.periodos,
        amountPerPeriodCents: o.fechaObjetivo.montoPorPeriodoCentavos,
        reachable: o.fechaObjetivo.alcanzable,
      },
    })),
    recommendation: {
      kind: plan.recomendacion.tipo,
      frequency: plan.recomendacion.frecuencia,
      interestAvoidedCents: plan.recomendacion.interesEvitadoCentavos,
    },
  };
}

/**
 * Plan de compra de un deseo para las cuatro frecuencias (diaria, semanal, quincenal y mensual).
 *
 * @param mensualCentavos Lo que el usuario dice que puede destinar al mes; si se omite, se usa
 *   el monto sugerido según su capacidad de ahorro.
 */
export function planDeseo(db: Db, id: number, mensualCentavos?: number) {
  const deseo = resumirDeseo(db, buscarDeseo(db, id));
  const fechaHoy = hoy();
  const capacidad = capacidadDeAhorro(db, fechaHoy);
  const frecuencia = frecuenciaDeCobro(db);
  const presupuesto = mensualCentavos ?? capacidad.suggestedMonthlyCents;

  const plan = armarPlanDeseo({
    precioCentavos: deseo.priceCents,
    ahorradoCentavos: deseo.savedCents,
    tasaAnualBp: deseo.annualInterestRateBp,
    presupuestoMensualCentavos: presupuesto,
    hoy: fechaHoy,
    fechaObjetivo: deseo.targetDate,
    frecuenciaPreferida: frecuencia,
  });

  return {
    ...planApi(plan),
    today: fechaHoy,
    usingSuggested: mensualCentavos === undefined,
    preferredFrequency: frecuencia,
    annualInterestRateBp: deseo.annualInterestRateBp,
    targetDate: deseo.targetDate,
    capacity: capacidad,
  };
}

/** Categoría del gasto de la compra: la indicada, la del deseo o "Otros gastos". */
function categoriaDeCompra(db: Db, deseo: Wish, indicada?: number) {
  const id = indicada ?? deseo.categoryId ?? categoriaPorNombre(db, 'expense', 'Otros gastos');
  if (!id) throw errorValidacion('Elige la categoría del gasto', { categoryId: 'Requerida' });
  exigirCategoriaGasto(db, id);
  return id;
}

/**
 * Registra la compra de un deseo activo, todo en una sola transacción:
 * - `none`: solo lo marca como comprado.
 * - `cash`: crea el gasto al contado.
 * - `installments`: crea la deuda (lo financiado = precio − prima) y, si hay prima, su gasto.
 *
 * Con better-sqlite3 todo corre en una sola conexión síncrona, así que los servicios llamados
 * dentro de `db.transaction` quedan en la misma transacción y se revierten si algo falla.
 *
 * @returns El deseo actualizado y el movimiento creado (si hubo) para revisar presupuestos.
 */
export function comprarDeseo(db: Db, id: number, datos: DatosComprar) {
  const deseo = buscarDeseo(db, id);
  if (deseo.status !== 'active') throw conflicto('Solo se pueden comprar deseos activos');
  const fecha = datos.date ?? hoy();

  const movimiento = db.transaction((): MovimientoCompra | null => {
    if (datos.mode === 'none') {
      db.update(wishes).set({ status: 'purchased', purchasedAt: fecha }).where(eq(wishes.id, id)).run();
      return null;
    }

    if (datos.mode === 'cash') {
      const gasto = crearMovimiento(db, {
        type: 'expense',
        amountCents: datos.amountCents ?? deseo.priceCents,
        accountId: datos.accountId,
        categoryId: categoriaDeCompra(db, deseo, datos.categoryId),
        date: fecha,
        description: deseo.name,
        notes: 'Compra de un deseo',
      });
      db.update(wishes)
        .set({ status: 'purchased', purchasedAt: fecha, transactionId: gasto.id })
        .where(eq(wishes.id, id))
        .run();
      return gasto;
    }

    // A cuotas.
    const financiado = deseo.priceCents - datos.downPaymentCents;
    if (financiado <= 0) throw errorValidacion('La prima cubre todo el precio: regístralo como compra al contado');
    if (datos.accountId) exigirCuentaActiva(db, datos.accountId);

    let prima: MovimientoCompra | null = null;
    if (datos.downPaymentCents > 0) {
      if (!datos.accountId) throw errorValidacion('Elige la cuenta de la prima', { accountId: 'Requerida' });
      prima = crearMovimiento(db, {
        type: 'expense',
        amountCents: datos.downPaymentCents,
        accountId: datos.accountId,
        categoryId: categoriaDeCompra(db, deseo, datos.categoryId),
        date: fecha,
        description: `Prima: ${deseo.name}`,
        notes: 'Compra de un deseo a cuotas',
      });
    }

    const deuda = crearDeuda(db, {
      name: deseo.name,
      counterparty: datos.counterparty ?? null,
      direction: 'i_owe',
      type: 'other',
      originalAmountCents: financiado,
      originalStartDate: fecha,
      annualInterestRateBp: datos.annualInterestRateBp ?? deseo.annualInterestRateBp ?? null,
      installmentCents: datos.installmentCents,
      frequency: datos.frequency,
      totalInstallments: datos.installments,
      installmentsPaidBefore: 0,
      defaultAccountId: datos.accountId ?? null,
      notes: 'Compra de un deseo a cuotas',
    });
    db.update(wishes)
      .set({ status: 'purchased', purchasedAt: fecha, debtId: deuda.id, transactionId: prima?.id ?? null })
      .where(eq(wishes.id, id))
      .run();
    return prima;
  });

  return { deseo: obtenerDeseo(db, id), movimiento };
}

/**
 * Proveedor del dashboard: cantidad de deseos activos y el más importante (mayor prioridad y,
 * a igual prioridad, el más avanzado) con su avance.
 */
export function deseosDashboard(db: Db) {
  const activos = listarDeseos(db, { status: 'active' });
  const principal = [...activos].sort(
    (a, b) => ORDEN_PRIORIDAD[a.priority] - ORDEN_PRIORIDAD[b.priority] || b.percentSaved - a.percentSaved,
  )[0];
  return {
    wishes: {
      activeCount: activos.length,
      top: principal
        ? {
            id: principal.id,
            name: principal.name,
            priceCents: principal.priceCents,
            savedCents: principal.savedCents,
            percentSaved: principal.percentSaved,
          }
        : null,
    },
  };
}
