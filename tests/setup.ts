/**
 * Configuración global de Vitest para la API.
 * Las variables de entorno de prueba se fijan antes de que cualquier prueba importe config/env.
 */
import { hashSync } from '@node-rs/argon2';

/** Contraseña del administrador en las pruebas. */
export const CONTRASENA_PRUEBA = 'clave-de-prueba-123';

process.env.NODE_ENV = 'test';
process.env.APP_URL = 'http://localhost:5173';
process.env.API_URL = 'http://localhost:3000';
process.env.APP_TIMEZONE = 'America/El_Salvador';
process.env.DATABASE_PATH = ':memory:';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD_HASH = hashSync(CONTRASENA_PRUEBA, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
process.env.JWT_SECRET = 'secreto-de-pruebas-con-mas-de-32-caracteres';
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.GOOGLE_CLIENT_ID = 'cliente-de-prueba.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'secreto-de-prueba';
// Push sin configurar: las pruebas nunca deben llamar a Firebase aunque el .env real tenga la
// cuenta de servicio (docker compose la carga en el contenedor).
delete process.env.FIREBASE_PROJECT_ID;
delete process.env.FIREBASE_CLIENT_EMAIL;
delete process.env.FIREBASE_PRIVATE_KEY;
