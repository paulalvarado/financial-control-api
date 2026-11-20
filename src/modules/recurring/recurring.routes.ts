/**
 * Rutas /api/v1/recurring: ingresos y gastos fijos.
 */
import { Hono } from 'hono';
import type { Db } from '../../db/client.js';
import { zParamId } from '../../lib/schemas.js';
import { validar } from '../../lib/validation.js';
import {
  esquemaActualizarRecurrente,
  esquemaCrearRecurrente,
  esquemaRegistrarOcurrencia,
} from './recurring.schemas.js';
import {
  actualizarRecurrente,
  crearRecurrente,
  eliminarRecurrente,
  listarRecurrentes,
  registrarOcurrencia,
  saltarOcurrencia,
} from './recurring.service.js';

/**
 * - GET    /               → reglas con próxima fecha
 * - POST   /               → crear
 * - PATCH  /:id            → editar / pausar (`active: false`)
 * - DELETE /:id            → eliminar
 * - POST   /:id/register   → registrar la ocurrencia pendiente como movimiento
 * - POST   /:id/skip       → saltar la ocurrencia pendiente
 */
export function rutasRecurrentes(db: Db) {
  return new Hono()
    .get('/', (c) => c.json({ data: listarRecurrentes(db) }))
    .post('/', validar('json', esquemaCrearRecurrente), (c) =>
      c.json({ data: crearRecurrente(db, c.req.valid('json')) }, 201),
    )
    .patch('/:id', validar('param', zParamId), validar('json', esquemaActualizarRecurrente), (c) =>
      c.json({ data: actualizarRecurrente(db, c.req.valid('param').id, c.req.valid('json')) }),
    )
    .delete('/:id', validar('param', zParamId), (c) => {
      eliminarRecurrente(db, c.req.valid('param').id);
      return c.json({ data: { ok: true } });
    })
    .post('/:id/register', validar('param', zParamId), validar('json', esquemaRegistrarOcurrencia), (c) =>
      c.json({ data: registrarOcurrencia(db, c.req.valid('param').id, c.req.valid('json')) }, 201),
    )
    .post('/:id/skip', validar('param', zParamId), (c) =>
      c.json({ data: saltarOcurrencia(db, c.req.valid('param').id) }),
    );
}
