/**
 * Cliente mínimo de Google OAuth 2.0 y Gmail API (solo lectura) con `fetch`, sin `googleapis`.
 * Alcance pedido: `gmail.readonly` (no puede enviar, borrar ni modificar correos).
 */
import { env } from '../config/env.js';
import { htmlATexto } from './email-parse.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const ALCANCE = 'https://www.googleapis.com/auth/gmail.readonly';

/** Correo leído: encabezados, fecha y texto plano. */
export interface CorreoLeido {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  receivedAt: string;
  text: string;
}

/** true si el .env tiene las credenciales OAuth de Google. */
export function gmailConfigurado(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/** URL a la que Google redirige después del consentimiento. */
export function urlRetorno(): string {
  return `${env.API_URL}/api/v1/gmail/callback`;
}

/**
 * URL de consentimiento de Google. `access_type=offline` + `prompt=consent` garantizan que Google
 * entregue un refresh token.
 *
 * @param estado Valor firmado que se valida en el callback (protección CSRF).
 */
export function urlAutorizacion(estado: string): string {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: urlRetorno(),
    response_type: 'code',
    scope: ALCANCE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: estado,
  });
  return `${AUTH_URL}?${params}`;
}

/** POST de formulario al endpoint de tokens de Google. */
async function pedirToken(parametros: Record<string, string>) {
  const respuesta = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? '',
      client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
      ...parametros,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await respuesta.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!respuesta.ok || !json.access_token) {
    throw new Error(`Google rechazó la solicitud: ${json.error_description ?? json.error ?? respuesta.status}`);
  }
  return json;
}

/**
 * Canjea el código del callback por tokens.
 *
 * @returns Access token y refresh token (este último es el que se guarda cifrado).
 */
export async function canjearCodigo(codigo: string) {
  const json = await pedirToken({ code: codigo, grant_type: 'authorization_code', redirect_uri: urlRetorno() });
  if (!json.refresh_token) throw new Error('Google no entregó un refresh token; vuelve a conectar la cuenta');
  return { accessToken: json.access_token as string, refreshToken: json.refresh_token };
}

/** Caché del access token (dura ~1 h). */
let cacheAcceso: { refresh: string; token: string; expira: number } | null = null;

/**
 * Access token a partir del refresh token (reutiliza el vigente).
 */
export async function tokenDeAcceso(refreshToken: string): Promise<string> {
  if (cacheAcceso && cacheAcceso.refresh === refreshToken && cacheAcceso.expira > Date.now() + 60_000) {
    return cacheAcceso.token;
  }
  const json = await pedirToken({ refresh_token: refreshToken, grant_type: 'refresh_token' });
  cacheAcceso = {
    refresh: refreshToken,
    token: json.access_token as string,
    expira: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
  return cacheAcceso.token;
}

/** GET autenticado a la Gmail API. */
async function gmail<T>(accessToken: string, ruta: string): Promise<T> {
  const respuesta = await fetch(`${GMAIL_URL}${ruta}`, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!respuesta.ok) throw new Error(`Gmail respondió ${respuesta.status} en ${ruta.split('?')[0]}`);
  return (await respuesta.json()) as T;
}

/** Dirección de correo de la cuenta conectada. */
export async function correoDeLaCuenta(accessToken: string): Promise<string> {
  return (await gmail<{ emailAddress: string }>(accessToken, '/profile')).emailAddress;
}

/**
 * Ids de mensajes que coinciden con una búsqueda de Gmail (máx. `limite`).
 */
export async function buscarMensajes(accessToken: string, consulta: string, limite = 50): Promise<string[]> {
  const params = new URLSearchParams({ q: consulta, maxResults: String(limite) });
  const json = await gmail<{ messages?: { id: string }[] }>(accessToken, `/messages?${params}`);
  return (json.messages ?? []).map((m) => m.id);
}

/** Parte MIME de un mensaje de la Gmail API. */
interface ParteMime {
  mimeType?: string;
  body?: { data?: string };
  parts?: ParteMime[];
  headers?: { name: string; value: string }[];
}

/** Busca recursivamente el primer cuerpo del tipo indicado. */
function buscarCuerpo(parte: ParteMime, tipo: string): string | null {
  if (parte.mimeType === tipo && parte.body?.data) return Buffer.from(parte.body.data, 'base64url').toString('utf8');
  for (const hija of parte.parts ?? []) {
    const encontrado = buscarCuerpo(hija, tipo);
    if (encontrado) return encontrado;
  }
  return null;
}

/**
 * Lee un mensaje: remitente, asunto, fecha y texto plano (o el HTML convertido a texto).
 */
export async function leerMensaje(accessToken: string, id: string): Promise<CorreoLeido> {
  const json = await gmail<{ id: string; snippet?: string; internalDate?: string; payload?: ParteMime }>(
    accessToken,
    `/messages/${id}?format=full`,
  );
  const encabezados = json.payload?.headers ?? [];
  const encabezado = (nombre: string) =>
    encabezados.find((h) => h.name.toLowerCase() === nombre.toLowerCase())?.value ?? '';
  const payload = json.payload ?? {};
  const texto = buscarCuerpo(payload, 'text/plain') ?? htmlATexto(buscarCuerpo(payload, 'text/html') ?? '');

  return {
    id: json.id,
    from: encabezado('From'),
    subject: encabezado('Subject'),
    snippet: (json.snippet ?? '').slice(0, 200),
    receivedAt: new Date(Number(json.internalDate ?? Date.now())).toISOString(),
    text: texto,
  };
}

/** Revoca el token en Google (desconectar). Si falla, no impide borrar el token local. */
export async function revocarToken(token: string): Promise<void> {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}
