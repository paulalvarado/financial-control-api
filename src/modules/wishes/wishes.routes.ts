/**
 * Rutas /api/v1/wishes: deseos (compras planificadas), aportes, plan de compra y registro de la
 * compra.
 */
import { Hono } from 'hono';
import type { Db } from '../../db/client.js';
import { zParamId } from '../../lib/schemas.js';
import { validar } from '../../lib/validation.js';
import type { AlGuardarMovimiento } from '../transactions/transactions.routes.js';
import {
  esquemaActualizarDeseo,
  esquemaAporte,
  esquemaComprar,
  esquemaCrearDeseo,
  esquemaCuentaAhorro,
  esquemaListarDeseos,
  esquemaParamAporte,
  esquemaPlan,
} from './wishes.schemas.js';
import {
  actualizarDeseo,
  agregarAporte,
  capacidadDeAhorro,
  comprarDeseo,
  crearDeseo,
  elegirCuentaDeAhorro,
  eliminarAporte,
  eliminarDeseo,
  listarDeseos,
  obtenerDeseo,
  planDeseo,
  resumenAhorro,
} from './wishes.service.js';

/**
 * - GET    /                                → deseos con lo ahorrado (`?status=active`)
 * - GET    /capacity                        → capacidad de ahorro mensual estimada
 * - GET    /savings                         → cuenta de ahorro de los deseos, saldo y lo apartado
 * - PUT    /savings                         → elegir o quitar la cuenta de ahorro `{ accountId }`
 * - POST   /                                → crear
 * - GET    /:id                             → detalle con aportes
 * - PATCH  /:id                             → editar / cancelar / reactivar
 * - DELETE /:id                             → eliminar (con sus aportes)
 * - GET    /:id/plan?monthlyCents=          → plan de compra (contado o cuotas) por frecuencia
 * - POST   /:id/contributions               → apartar dinero (transfiere a la cuenta de ahorro)
 * - DELETE /:id/contributions/:contributionId → quitar un aporte (anula su transferencia)
 * - POST   /:id/purchase                    → registrar la compra (contado, cuotas o solo marcar)
 *
 * @param alGuardar Gancho opcional tras crear el gasto de la compra (revisión de presupuestos).
 */
export function rutasDeseos(db: Db, alGuardar?: AlGuardarMovimiento) {
  return new Hono()
    .get('/', validar('query', esquemaListarDeseos), (c) => c.json({ data: listarDeseos(db, c.req.valid('query')) }))
    .get('/capacity', (c) => c.json({ data: capacidadDeAhorro(db) }))
    .get('/savings', (c) => c.json({ data: resumenAhorro(db) }))
    .put('/savings', validar('json', esquemaCuentaAhorro), (c) =>
      c.json({ data: elegirCuentaDeAhorro(db, c.req.valid('json')) }),
    )
    .post('/', validar('json', esquemaCrearDeseo), (c) => c.json({ data: crearDeseo(db, c.req.valid('json')) }, 201))
    .get('/:id', validar('param', zParamId), (c) => c.json({ data: obtenerDeseo(db, c.req.valid('param').id) }))
    .patch('/:id', validar('param', zParamId), validar('json', esquemaActualizarDeseo), (c) =>
      c.json({ data: actualizarDeseo(db, c.req.valid('param').id, c.req.valid('json')) }),
    )
    .delete('/:id', validar('param', zParamId), (c) => {
      eliminarDeseo(db, c.req.valid('param').id);
      return c.json({ data: { ok: true } });
    })
    .get('/:id/plan', validar('param', zParamId), validar('query', esquemaPlan), (c) =>
      c.json({ data: planDeseo(db, c.req.valid('param').id, c.req.valid('query').monthlyCents) }),
    )
    .post('/:id/contributions', validar('param', zParamId), validar('json', esquemaAporte), (c) =>
      c.json({ data: agregarAporte(db, c.req.valid('param').id, c.req.valid('json')) }, 201),
    )
    .delete('/:id/contributions/:contributionId', validar('param', esquemaParamAporte), (c) => {
      const { id, contributionId } = c.req.valid('param');
      return c.json({ data: eliminarAporte(db, id, contributionId) });
    })
    .post('/:id/purchase', validar('param', zParamId), validar('json', esquemaComprar), (c) => {
      const { deseo, movimiento } = comprarDeseo(db, c.req.valid('param').id, c.req.valid('json'));
      if (movimiento) alGuardar?.(movimiento);
      return c.json({ data: deseo });
    });
}
