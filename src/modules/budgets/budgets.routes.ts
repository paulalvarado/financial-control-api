/**
 * Rutas /api/v1/budgets: presupuestos mensuales por categoría.
 */
import { Hono } from 'hono';
import type { Db } from '../../db/client.js';
import { zParamId } from '../../lib/schemas.js';
import { validar } from '../../lib/validation.js';
import { esquemaActualizarPresupuesto, esquemaCrearPresupuesto, esquemaListarPresupuestos } from './budgets.schemas.js';
import { actualizarPresupuesto, crearPresupuesto, eliminarPresupuesto, listarPresupuestos } from './budgets.service.js';

/**
 * - GET    /?month=YYYY-MM → presupuestos con gastado, restante y porcentaje
 * - POST   /               → crear (uno por categoría de gasto)
 * - PATCH  /:id            → editar monto, umbrales o pausar
 * - DELETE /:id            → eliminar
 */
export function rutasPresupuestos(db: Db) {
  return new Hono()
    .get('/', validar('query', esquemaListarPresupuestos), (c) =>
      c.json({ data: listarPresupuestos(db, c.req.valid('query').month) }),
    )
    .post('/', validar('json', esquemaCrearPresupuesto), (c) =>
      c.json({ data: crearPresupuesto(db, c.req.valid('json')) }, 201),
    )
    .patch('/:id', validar('param', zParamId), validar('json', esquemaActualizarPresupuesto), (c) =>
      c.json({ data: actualizarPresupuesto(db, c.req.valid('param').id, c.req.valid('json')) }),
    )
    .delete('/:id', validar('param', zParamId), (c) => {
      eliminarPresupuesto(db, c.req.valid('param').id);
      return c.json({ data: { ok: true } });
    });
}
