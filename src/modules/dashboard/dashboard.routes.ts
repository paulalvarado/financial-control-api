/**
 * Ruta /api/v1/dashboard: resumen de la pantalla de inicio.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { zMes } from '../../lib/schemas.js';
import { validar } from '../../lib/validation.js';
import { obtenerDashboard, type ProveedorExtras, type ProveedorProximosPagos } from './dashboard.service.js';

/**
 * - GET /?month=YYYY-MM → patrimonio, totales del mes y del anterior, deudas, próximos pagos,
 *   últimos movimientos y los bloques que aporten otros módulos.
 */
export function rutasDashboard(
  db: Db,
  proveedores: { proximosPagos?: ProveedorProximosPagos[]; extras?: ProveedorExtras[] } = {},
) {
  return new Hono().get('/', validar('query', z.object({ month: zMes.optional() })), (c) =>
    c.json({ data: obtenerDashboard(db, c.req.valid('query').month, proveedores) }),
  );
}
