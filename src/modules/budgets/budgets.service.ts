/**
 * Servicio de presupuestos: límite mensual por categoría de gasto, cálculo de lo gastado en el
 * mes (incluye subcategorías) y alertas al cruzar cada umbral, una sola vez por mes y umbral.
 */
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { budgetAlerts, budgets, categories } from '../../db/schema/index.js';
import { hoy, mesDe, rangoMes } from '../../lib/dates.js';
import { conflicto, errorValidacion, noEncontrado } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { formatearDinero } from '../../lib/money.js';
import { obtenerCategoria } from '../categories/categories.service.js';
import { notificar } from '../notifications/notifications.service.js';
import type { DatosActualizarPresupuesto, DatosCrearPresupuesto } from './budgets.schemas.js';

/**
 * Gasto de un mes en una categoría y sus subcategorías (sin borrados ni ajustes de saldo).
 */
export function gastoDelMes(db: Db, categoriaId: number, mes: string): number {
  const { desde, hasta } = rangoMes(mes);
  const fila = db.get<{ total: number }>(sql`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM transactions
    WHERE deleted_at IS NULL
      AND type = 'expense'
      AND source <> 'adjustment'
      AND date BETWEEN ${desde} AND ${hasta}
      AND (category_id = ${categoriaId} OR category_id IN (SELECT id FROM categories WHERE parent_id = ${categoriaId}))
  `);
  return Number(fila?.total ?? 0);
}

/**
 * Presupuestos con lo gastado en el mes, porcentaje y restante.
 *
 * @param mes `YYYY-MM`; por defecto el mes actual.
 */
export function listarPresupuestos(db: Db, mes = mesDe(hoy())) {
  return db
    .select({
      ...getTableColumns(budgets),
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
    })
    .from(budgets)
    .innerJoin(categories, eq(budgets.categoryId, categories.id))
    .all()
    .map((p) => {
      const gastado = gastoDelMes(db, p.categoryId, mes);
      return {
        ...p,
        month: mes,
        spentCents: gastado,
        remainingCents: p.amountCents - gastado,
        percent: Math.round((gastado / p.amountCents) * 100),
      };
    })
    .sort((a, b) => b.percent - a.percent);
}

/** Devuelve un presupuesto o lanza 404. */
function obtenerPresupuesto(db: Db, id: number) {
  const presupuesto = db.select().from(budgets).where(eq(budgets.id, id)).get();
  if (!presupuesto) throw noEncontrado('El presupuesto no existe');
  return presupuesto;
}

/**
 * Crea un presupuesto para una categoría de gasto (una por categoría).
 */
export function crearPresupuesto(db: Db, datos: DatosCrearPresupuesto) {
  const categoria = obtenerCategoria(db, datos.categoryId);
  if (categoria.kind !== 'expense' || categoria.isSystem) {
    throw errorValidacion('El presupuesto debe ser de una categoría de gasto', { categoryId: 'Categoría inválida' });
  }
  const existente = db.select({ id: budgets.id }).from(budgets).where(eq(budgets.categoryId, datos.categoryId)).get();
  if (existente) throw conflicto(`"${categoria.name}" ya tiene un presupuesto`);
  return db.insert(budgets).values(datos).returning().get();
}

/** Edita monto, umbrales o estado de un presupuesto. */
export function actualizarPresupuesto(db: Db, id: number, datos: DatosActualizarPresupuesto) {
  obtenerPresupuesto(db, id);
  return db.update(budgets).set(datos).where(eq(budgets.id, id)).returning().get();
}

/** Elimina un presupuesto. */
export function eliminarPresupuesto(db: Db, id: number) {
  obtenerPresupuesto(db, id);
  db.delete(budgets).where(eq(budgets.id, id)).run();
}

/**
 * Revisa los presupuestos afectados por un movimiento y avisa si cruzó un umbral nuevo.
 * Solo aplica a gastos del mes actual. Se registra cada umbral alcanzado para no repetir avisos.
 */
export async function revisarPresupuestos(
  db: Db,
  movimiento: { type: string; date: string; categoryId: number | null },
) {
  const mes = mesDe(hoy());
  if (movimiento.type !== 'expense' || !movimiento.categoryId || mesDe(movimiento.date) !== mes) return;

  // El presupuesto puede ser de la categoría o de su categoría madre.
  const categoria = obtenerCategoria(db, movimiento.categoryId);
  const candidatas = [categoria.id, categoria.parentId].filter((v): v is number => v !== null);

  for (const categoriaId of candidatas) {
    const presupuesto = db
      .select()
      .from(budgets)
      .where(and(eq(budgets.categoryId, categoriaId), eq(budgets.active, true)))
      .get();
    if (!presupuesto) continue;

    const gastado = gastoDelMes(db, categoriaId, mes);
    const porcentaje = Math.round((gastado / presupuesto.amountCents) * 100);
    const cruzados = presupuesto.thresholds.filter((u) => porcentaje >= u);
    let mayorNuevo: number | null = null;

    for (const umbral of cruzados) {
      const nuevo = db
        .insert(budgetAlerts)
        .values({ budgetId: presupuesto.id, period: mes, threshold: umbral })
        .onConflictDoNothing()
        .returning()
        .get();
      if (nuevo) mayorNuevo = Math.max(mayorNuevo ?? 0, umbral);
    }
    if (mayorNuevo === null) continue;

    const nombre = categoriaId === categoria.id ? categoria.name : obtenerCategoria(db, categoriaId).name;
    const restante = presupuesto.amountCents - gastado;
    await notificar(db, {
      type: 'budget_threshold',
      title: porcentaje >= 100 ? `Superaste el presupuesto de ${nombre}` : `Llevas ${porcentaje} % en ${nombre}`,
      body:
        restante >= 0
          ? `Gastado ${formatearDinero(gastado)} de ${formatearDinero(presupuesto.amountCents)}. Te quedan ${formatearDinero(restante)}.`
          : `Gastado ${formatearDinero(gastado)}: ${formatearDinero(-restante)} por encima del límite.`,
      url: '/presupuestos',
      entityType: 'budget',
      entityId: presupuesto.id,
      dedupeKey: `budget:${presupuesto.id}:${mes}:${mayorNuevo}`,
    });
  }
}

/**
 * Gancho para las rutas de movimientos: revisa presupuestos sin bloquear la respuesta.
 */
export function revisarPresupuestosEnSegundoPlano(db: Db) {
  return (movimiento: { type: string; date: string; categoryId: number | null }) => {
    revisarPresupuestos(db, movimiento).catch((e) =>
      logger.error('Error al revisar presupuestos', { error: e instanceof Error ? e.message : String(e) }),
    );
  };
}

/**
 * Proveedor del dashboard: presupuestos activos al 80 % o más este mes.
 */
export function presupuestosEnRiesgo(db: Db, mes: string) {
  return {
    budgetsAtRisk: listarPresupuestos(db, mes)
      .filter((p) => p.active && p.percent >= 80)
      .map((p) => ({
        id: p.id,
        categoryName: p.categoryName,
        categoryIcon: p.categoryIcon,
        categoryColor: p.categoryColor,
        spentCents: p.spentCents,
        amountCents: p.amountCents,
        percent: p.percent,
      })),
  };
}
