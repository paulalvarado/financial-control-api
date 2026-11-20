/**
 * Utilidades compartidas por las pruebas de la API.
 */
import { crearApp } from '../src/app.js';
import { abrirBaseDeDatos } from '../src/db/client.js';
import { aplicarMigraciones } from '../src/db/migrate.js';
import { sembrar } from '../src/db/seed.js';

export const ORIGEN_APP = 'http://localhost:5173';

/** App con una base SQLite en memoria, migrada y con datos iniciales. */
export function crearAppDePrueba() {
  const { db, sqlite } = abrirBaseDeDatos(':memory:');
  aplicarMigraciones(db);
  sembrar(db);
  return { app: crearApp({ db, sqlite }), db, sqlite };
}

/** Forma de las respuestas de la API: { data } en éxito o { error } en fallo. */
export interface CuerpoApi {
  // biome-ignore lint/suspicious/noExplicitAny: cada prueba inspecciona su propio `data`.
  data?: any;
  error?: { code: string; message: string; details?: Record<string, string> };
}

/** Lee el cuerpo JSON de una respuesta con la forma estándar de la API. */
export async function leerJson(respuesta: Response): Promise<CuerpoApi> {
  return (await respuesta.json()) as CuerpoApi;
}

/** Extrae "nombre=valor" del Set-Cookie para reenviarlo en la siguiente petición. */
export function cookieDe(respuesta: Response) {
  return respuesta.headers.get('set-cookie')?.split(';')[0] ?? '';
}

export function postJson(ruta: string, cuerpo: unknown, cabeceras: Record<string, string> = {}) {
  return new Request(`http://localhost${ruta}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGEN_APP, ...cabeceras },
    body: JSON.stringify(cuerpo),
  });
}
