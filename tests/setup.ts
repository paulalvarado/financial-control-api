/**
 * Configuración global de Vitest para la API.
 */
// Variables de entorno de prueba: se fijan antes de importar config/env.
// El hash corresponde a la contraseña "clave-de-prueba-123".
process.env.NODE_ENV = 'test';
process.env.APP_URL = 'http://localhost:5173';
process.env.API_URL = 'http://localhost:3000';
process.env.DATABASE_PATH = ':memory:';
process.env.ADMIN_USERNAME = 'admin';
process.env.JWT_SECRET = 'secreto-de-pruebas-con-mas-de-32-caracteres';
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.ADMIN_PASSWORD_HASH ??= '';
