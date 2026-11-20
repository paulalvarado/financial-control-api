/**
 * Punto de entrada de la API: aplica migraciones y datos iniciales, levanta el servidor HTTP
 * y gestiona el cierre ordenado del proceso dentro de Docker.
 */
import { serve } from '@hono/node-server';
import { crearApp } from './app.js';
import { env } from './config/env.js';
import { db, sqlite } from './db/client.js';
import { aplicarMigraciones } from './db/migrate.js';
import { sembrar } from './db/seed.js';
import { crearRespaldo } from './jobs/backup.job.js';
import { registrarJobs } from './jobs/index.js';
import { gmailConfigurado } from './lib/gmail.js';
import { logger } from './lib/logger.js';
import { sincronizar } from './modules/gmail/gmail.service.js';

// 1. Migraciones pendientes antes de aceptar tráfico.
aplicarMigraciones(db);
logger.info('Migraciones al día');

// 2. Datos iniciales (categorías y ajustes). Es idempotente: solo inserta lo que falte, así
//    producción queda lista sin tener que entrar al contenedor a ejecutar `db:seed`.
sembrar(db);
logger.info('Datos iniciales verificados');

// 3. Servidor HTTP.
const servidor = serve({ fetch: crearApp({ db, sqlite }).fetch, port: env.PORT, hostname: '0.0.0.0' }, (info) => {
  logger.info(`API escuchando en http://localhost:${info.port} (${env.NODE_ENV})`);
});

// 4. Jobs programados: alertas diarias, respaldo diario y, si hay credenciales de Google,
//    sincronización de Gmail.
const detenerJobs = registrarJobs(db, [
  { nombre: 'respaldo', cron: env.BACKUP_CRON, ejecutar: () => void crearRespaldo(sqlite) },
  ...(gmailConfigurado()
    ? [{ nombre: 'gmail-sync', cron: env.GMAIL_SYNC_CRON, ejecutar: async () => void (await sincronizar(db)) }]
    : []),
]);

// Cierre ordenado: Docker envía SIGTERM al detener el contenedor.
/** Deja de aceptar conexiones, cierra SQLite y termina; fuerza la salida a los 10 s. */
function cerrar(senal: string) {
  logger.info(`${senal} recibido, cerrando…`);
  detenerJobs();
  servidor.close(() => {
    sqlite.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => cerrar('SIGTERM'));
process.on('SIGINT', () => cerrar('SIGINT'));
