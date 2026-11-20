/**
 * Cifrado simétrico AES-256-GCM para secretos guardados en la base (p. ej. el refresh token de
 * Gmail). La clave es ENCRYPTION_KEY (32 bytes en base64). GCM autentica el contenido: si alguien
 * altera el texto cifrado, descifrar falla en lugar de devolver basura.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITMO = 'aes-256-gcm';

/** Clave de 32 bytes a partir del .env. */
function clave(): Buffer {
  return Buffer.from(env.ENCRYPTION_KEY, 'base64');
}

/**
 * Cifra un texto. Resultado: `iv.tag.datos` en base64url (IV aleatorio de 12 bytes por mensaje).
 */
export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const cifrador = createCipheriv(ALGORITMO, clave(), iv);
  const datos = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
  return [iv, cifrador.getAuthTag(), datos].map((b) => b.toString('base64url')).join('.');
}

/**
 * Descifra un texto producido por `cifrar`.
 *
 * @throws Error si el formato es inválido o el contenido fue alterado.
 */
export function descifrar(cifrado: string): string {
  const [iv, etiqueta, datos] = cifrado.split('.').map((p) => Buffer.from(p, 'base64url'));
  if (!iv || !etiqueta || !datos) throw new Error('Texto cifrado con formato inválido');
  const descifrador = createDecipheriv(ALGORITMO, clave(), iv);
  descifrador.setAuthTag(etiqueta);
  return Buffer.concat([descifrador.update(datos), descifrador.final()]).toString('utf8');
}
