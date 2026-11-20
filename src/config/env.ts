/**
 * Configuración de la API a partir de variables de entorno (único .env del repo).
 */
import { z } from 'zod';

/**
 * Quita comillas simples o dobles que envuelvan el valor. Docker Compose las elimina al leer
 * el .env, pero `docker run --env-file` y algunos paneles las pasan literales.
 */
const sinComillas = (valor: unknown) =>
  typeof valor === 'string' ? valor.trim().replace(/^(['"])([\s\S]*)\1$/, '$2') : valor;

/**
 * Variables de entorno de la API. Se validan al arrancar: si falta una obligatoria o es
 * inválida, el proceso termina mostrando cuál es (ver docs/entorno-docker.md).
 */
const esquema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.url(),
  API_URL: z.url(),
  COOKIE_DOMAIN: z.string().optional().default(''),
  APP_TIMEZONE: z.string().default('UTC'),
  DATABASE_PATH: z.string().min(1).default('/data/financial-control.db'),

  ADMIN_USERNAME: z.string().min(1),
  ADMIN_PASSWORD_HASH: z.preprocess(
    sinComillas,
    z.string().startsWith('$argon2', 'Debe ser un hash Argon2 (npm run hash-password)'),
  ),
  JWT_SECRET: z.string().min(32, 'Usa al menos 32 caracteres aleatorios'),
  SESSION_DAYS: z.coerce.number().int().positive().default(30),
  ENCRYPTION_KEY: z
    .string()
    .refine((valor) => Buffer.from(valor, 'base64').length === 32, 'Debe ser 32 bytes en base64'),

  // Fase 3 (push) y fase 5 (Gmail): opcionales hasta que se usen.
  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.preprocess(sinComillas, z.string().optional()),
  ALERTS_CRON: z.string().default('0 8 * * *'),
  BACKUP_CRON: z.string().default('0 3 * * *'),
  BACKUP_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GMAIL_SYNC_CRON: z.string().default('*/15 * * * *'),
});

/** Configuración ya validada y tipada. */
export type Env = z.infer<typeof esquema>;

/**
 * Valida `process.env`. Si hay errores, los lista y termina el proceso: es preferible no
 * arrancar a funcionar con una configuración incompleta.
 */
function cargarEnv(): Env {
  const resultado = esquema.safeParse(process.env);
  if (!resultado.success) {
    const detalle = resultado.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    console.error(`Variables de entorno inválidas:\n${detalle}`);
    process.exit(1);
  }
  return resultado.data;
}

/** Configuración de la API, cargada una sola vez al importar este módulo. */
export const env = cargarEnv();

/** true cuando NODE_ENV=production (cookies Secure, logs en JSON). */
export const esProduccion = env.NODE_ENV === 'production';
