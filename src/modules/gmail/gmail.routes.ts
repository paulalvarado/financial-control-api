/**
 * Rutas de la integración con Gmail:
 * - /api/v1/gmail              → estado, conexión OAuth, desconexión y sincronización manual
 * - /api/v1/email-rules        → reglas de extracción y probador
 * - /api/v1/detected-expenses  → gastos detectados: listar, aprobar, rechazar
 */
import { Hono } from 'hono';
import { sign, verify } from 'hono/jwt';
import { env } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { extraerDatos } from '../../lib/email-parse.js';
import { errorValidacion } from '../../lib/errors.js';
import { gmailConfigurado, urlAutorizacion } from '../../lib/gmail.js';
import { logger } from '../../lib/logger.js';
import { zParamId } from '../../lib/schemas.js';
import { validar } from '../../lib/validation.js';
import {
  esquemaActualizarRegla,
  esquemaAprobar,
  esquemaCrearRegla,
  esquemaListarDetectados,
  esquemaProbarRegla,
} from './gmail.schemas.js';
import {
  actualizarRegla,
  aprobarDetectado,
  aprobarListos,
  conectarCuenta,
  crearRegla,
  desconectarCuenta,
  eliminarRegla,
  estadoGmail,
  listarDetectados,
  listarReglas,
  rechazarDetectado,
  sincronizar,
} from './gmail.service.js';

/** Propósito del `state` firmado de OAuth (evita reutilizar otros JWT). */
const PROPOSITO_ESTADO = 'gmail-oauth';

/**
 * - GET    /status       → configurado, conectado, correo, última sincronización
 * - GET    /connect-url  → URL de consentimiento de Google (la app redirige ahí)
 * - GET    /callback     → Google vuelve aquí; guarda el token y redirige a la app
 * - POST   /sync         → sincroniza ahora
 * - DELETE /             → desconecta (revoca y borra el token)
 */
export function rutasGmail(db: Db) {
  return new Hono()
    .get('/status', (c) => c.json({ data: estadoGmail(db) }))
    .get('/connect-url', async (c) => {
      if (!gmailConfigurado()) throw errorValidacion('Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en la API');
      const estado = await sign(
        { proposito: PROPOSITO_ESTADO, exp: Math.floor(Date.now() / 1000) + 600 },
        env.JWT_SECRET,
        'HS256',
      );
      return c.json({ data: { url: urlAutorizacion(estado) } });
    })
    .get('/callback', async (c) => {
      const volver = (resultado: string) => c.redirect(`${env.APP_URL}/ajustes/gmail?gmail=${resultado}`);
      const { code, state, error } = c.req.query();
      if (error || !code || !state) return volver('cancelado');
      try {
        const carga = await verify(state, env.JWT_SECRET, 'HS256');
        if (carga.proposito !== PROPOSITO_ESTADO) return volver('error');
        await conectarCuenta(db, code);
        return volver('conectado');
      } catch (e) {
        logger.error('Error al conectar Gmail', { error: e instanceof Error ? e.message : String(e) });
        return volver('error');
      }
    })
    .post('/sync', async (c) => c.json({ data: await sincronizar(db) }))
    .delete('/', async (c) => {
      await desconectarCuenta(db);
      return c.json({ data: { ok: true } });
    });
}

/**
 * - GET    /       → reglas
 * - POST   /       → crear
 * - POST   /test   → prueba expresiones contra un texto pegado (no guarda nada)
 * - PATCH  /:id    → editar
 * - DELETE /:id    → eliminar
 */
export function rutasReglasCorreo(db: Db) {
  return new Hono()
    .get('/', (c) => c.json({ data: listarReglas(db) }))
    .post('/', validar('json', esquemaCrearRegla), (c) => c.json({ data: crearRegla(db, c.req.valid('json')) }, 201))
    .post('/test', validar('json', esquemaProbarRegla), (c) => {
      const { amountRegex, merchantRegex, subject, text } = c.req.valid('json');
      const resultado = extraerDatos({ fromPattern: '', amountRegex, merchantRegex }, subject, text);
      return c.json({ data: { matched: resultado !== null, ...resultado } });
    })
    .patch('/:id', validar('param', zParamId), validar('json', esquemaActualizarRegla), (c) =>
      c.json({ data: actualizarRegla(db, c.req.valid('param').id, c.req.valid('json')) }),
    )
    .delete('/:id', validar('param', zParamId), (c) => {
      eliminarRegla(db, c.req.valid('param').id);
      return c.json({ data: { ok: true } });
    });
}

/**
 * - GET  /?status=pending   → gastos detectados
 * - POST /approve-all       → aprueba los que ya tienen categoría y cuenta y no parecen duplicados
 * - POST /:id/approve       → aprueba (con ajustes opcionales) y crea el movimiento
 * - POST /:id/reject        → descarta
 */
export function rutasDetectados(db: Db) {
  return new Hono()
    .get('/', validar('query', esquemaListarDetectados), (c) =>
      c.json({ data: listarDetectados(db, c.req.valid('query').status) }),
    )
    .post('/approve-all', (c) => c.json({ data: { approved: aprobarListos(db) } }))
    .post('/:id/approve', validar('param', zParamId), validar('json', esquemaAprobar.default({})), (c) =>
      c.json({ data: aprobarDetectado(db, c.req.valid('param').id, c.req.valid('json')) }, 201),
    )
    .post('/:id/reject', validar('param', zParamId), (c) => {
      rechazarDetectado(db, c.req.valid('param').id);
      return c.json({ data: { ok: true } });
    });
}
