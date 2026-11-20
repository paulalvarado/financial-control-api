/**
 * Construcción de la aplicación HTTP (Hono): middlewares globales, rutas de /api/v1 y
 * manejo de errores. Se separa de server.ts para poder probarla sin abrir un puerto.
 */
import type BetterSqlite3 from 'better-sqlite3';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { env } from './config/env.js';
import type { Db } from './db/client.js';
import { logger } from './lib/logger.js';
import { manejarError, noEncontradoHandler } from './middlewares/error-handler.js';
import { protegerOrigen } from './middlewares/origin-guard.js';
import { rutasAuth } from './modules/auth/auth.routes.js';
import { rutasHealth } from './modules/health/health.routes.js';

/** Construye la app Hono. Recibe la BD para poder usar una en memoria en las pruebas. */
export function crearApp({ db, sqlite }: { db: Db; sqlite: BetterSqlite3.Database }) {
  const app = new Hono();

  app.use(secureHeaders());
  app.use(
    '/api/*',
    cors({
      origin: env.APP_URL,
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
      maxAge: 600,
    }),
  );
  app.use('/api/*', protegerOrigen([env.APP_URL, env.API_URL]));
  app.use('/api/*', async (c, next) => {
    const t0 = performance.now();
    await next();
    logger.debug(`${c.req.method} ${c.req.path} ${c.res.status} ${Math.round(performance.now() - t0)}ms`);
  });

  const v1 = new Hono().route('/health', rutasHealth(sqlite)).route('/auth', rutasAuth(db));

  app.route('/api/v1', v1);
  app.notFound(noEncontradoHandler);
  app.onError(manejarError);

  return app;
}

/** Tipo de la app Hono (útil para clientes tipados en el futuro). */
export type App = ReturnType<typeof crearApp>;
