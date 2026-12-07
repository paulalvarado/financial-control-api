/**
 * Rutas /api/v1/transactions: movimientos con filtros, edición, borrado lógico, sugerencias y
 * fondos iniciales (ingresos de fin de mes que cuentan para el mes siguiente).
 */
import { Hono } from 'hono';
import type { Db } from '../../db/client.js';
import { zParamId } from '../../lib/schemas.js';
import { validar } from '../../lib/validation.js';
import { fondosIniciales } from './opening-funds.service.js';
import {
  esquemaActualizarMovimiento,
  esquemaCrearMovimiento,
  esquemaFondosIniciales,
  esquemaListarMovimientos,
  esquemaMesContable,
  esquemaMovimientoEfectivo,
  esquemaSugerirCategoria,
} from './transactions.schemas.js';
import {
  actualizarMovimiento,
  asignarMesContable,
  crearMovimiento,
  eliminarMovimiento,
  listarMovimientos,
  obtenerMovimiento,
  registrarMovimientoEfectivo,
  restaurarMovimiento,
  sugerirCategoria,
} from './transactions.service.js';

/** Función que se ejecuta después de crear o editar un movimiento (p. ej. revisar presupuestos). */
export type AlGuardarMovimiento = (movimiento: {
  id: number;
  type: string;
  date: string;
  categoryId: number | null;
}) => void;

/**
 * - GET    /                   → lista con filtros; `{ items, nextCursor }`
 * - GET    /suggest-category   → `?q=uber&type=expense` → `{ categoryId }`
 * - GET    /opening-funds      → `?month=YYYY-MM` → ingresos del mes anterior y cuáles cuentan para ese mes
 * - PATCH  /:id/budget-month   → `{ budgetMonth }` cambia solo el mes contable de un ingreso
 * - POST   /                   → crear
 * - POST   /cash               → retiro o depósito de efectivo (transferencia + comisión opcional)
 * - GET    /:id                → detalle
 * - PATCH  /:id                → editar
 * - DELETE /:id                → borrado lógico
 * - POST   /:id/restore        → deshacer borrado
 *
 * @param alGuardar Gancho opcional que se llama tras crear/editar (lo usa el módulo de presupuestos).
 */
export function rutasMovimientos(db: Db, alGuardar?: AlGuardarMovimiento) {
  return new Hono()
    .get('/', validar('query', esquemaListarMovimientos), (c) =>
      c.json({ data: listarMovimientos(db, c.req.valid('query')) }),
    )
    .get('/suggest-category', validar('query', esquemaSugerirCategoria), (c) => {
      const { q, type } = c.req.valid('query');
      return c.json({ data: { categoryId: sugerirCategoria(db, q, type) } });
    })
    .get('/opening-funds', validar('query', esquemaFondosIniciales), (c) =>
      c.json({ data: fondosIniciales(db, c.req.valid('query').month) }),
    )
    .post('/', validar('json', esquemaCrearMovimiento), (c) => {
      const movimiento = crearMovimiento(db, c.req.valid('json'));
      alGuardar?.(movimiento);
      return c.json({ data: movimiento }, 201);
    })
    .post('/cash', validar('json', esquemaMovimientoEfectivo), (c) => {
      const resultado = registrarMovimientoEfectivo(db, c.req.valid('json'));
      if (resultado.fee) alGuardar?.(resultado.fee);
      return c.json({ data: resultado }, 201);
    })
    .get('/:id', validar('param', zParamId), (c) => c.json({ data: obtenerMovimiento(db, c.req.valid('param').id) }))
    .patch('/:id', validar('param', zParamId), validar('json', esquemaActualizarMovimiento), (c) => {
      const movimiento = actualizarMovimiento(db, c.req.valid('param').id, c.req.valid('json'));
      alGuardar?.(movimiento);
      return c.json({ data: movimiento });
    })
    .patch('/:id/budget-month', validar('param', zParamId), validar('json', esquemaMesContable), (c) =>
      c.json({ data: asignarMesContable(db, c.req.valid('param').id, c.req.valid('json').budgetMonth) }),
    )
    .delete('/:id', validar('param', zParamId), (c) => {
      eliminarMovimiento(db, c.req.valid('param').id);
      return c.json({ data: { ok: true } });
    })
    .post('/:id/restore', validar('param', zParamId), (c) =>
      c.json({ data: restaurarMovimiento(db, c.req.valid('param').id) }),
    );
}
