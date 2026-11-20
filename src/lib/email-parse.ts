/**
 * Extracción de datos de gastos desde correos (lógica pura, probada aparte):
 * normalización de montos, coincidencia de remitente/asunto, aplicación de reglas y armado de la
 * consulta de búsqueda de Gmail.
 */

/** Regla de extracción (lo mínimo que necesita el parser). */
export interface ReglaExtraccion {
  fromPattern: string;
  subjectPattern?: string | null;
  amountRegex: string;
  merchantRegex?: string | null;
}

/** Datos extraídos de un correo. */
export interface DatosExtraidos {
  amountCents: number;
  merchant: string | null;
  currency: string;
}

/** Expresión de monto genérica: "$12.50", "USD 1,234.56", "US$ 9.99". */
export const REGEX_MONTO_GENERICA = String.raw`(?:US\$|USD|\$)\s?([\d.,]+\d)`;

/** Longitud máxima del texto analizado (protege de correos enormes). */
const MAX_TEXTO = 20_000;

/**
 * Convierte un monto escrito a centavos aceptando "1,234.56", "1.234,56", "1234", "12,5".
 * Regla: el último separador seguido de 1–2 dígitos es el decimal; los demás son de miles.
 *
 * @returns Centavos, o null si no es un monto válido o es 0.
 */
export function normalizarMonto(texto: string): number | null {
  const limpio = texto.replace(/[^\d.,]/g, '');
  if (!/\d/.test(limpio)) return null;

  const coincidencia = limpio.match(/^(.*?)[.,](\d{1,2})$/);
  const enteros = (coincidencia ? coincidencia[1] : limpio)?.replace(/[.,]/g, '') ?? '';
  const decimales = coincidencia ? (coincidencia[2] ?? '').padEnd(2, '0') : '00';
  if (!/^\d*$/.test(enteros) || enteros.length > 10) return null;

  const centavos = Number(enteros || '0') * 100 + Number(decimales);
  return centavos > 0 ? centavos : null;
}

/** true si `texto` contiene alguno de los patrones separados por coma (sin distinguir mayúsculas). */
export function contieneAlguno(texto: string, patrones: string): boolean {
  const minusculas = texto.toLowerCase();
  return patrones
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .some((p) => minusculas.includes(p));
}

/** true si el correo corresponde a la regla (remitente y, si lo tiene, asunto). */
export function reglaCoincide(regla: ReglaExtraccion, remitente: string, asunto: string): boolean {
  if (!contieneAlguno(remitente, regla.fromPattern)) return false;
  return !regla.subjectPattern || contieneAlguno(asunto, regla.subjectPattern);
}

/**
 * Valida una expresión regular escrita por el usuario.
 *
 * @returns Mensaje de error o null si es válida.
 */
export function validarRegex(fuente: string): string | null {
  try {
    new RegExp(fuente, 'i');
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Expresión inválida';
  }
}

/**
 * Aplica una regla al asunto + cuerpo de un correo.
 *
 * @returns Monto, comercio y moneda; o null si no se encontró un monto.
 */
export function extraerDatos(regla: ReglaExtraccion, asunto: string, cuerpo: string): DatosExtraidos | null {
  const texto = `${asunto}\n${cuerpo}`.slice(0, MAX_TEXTO);
  const monto = texto.match(new RegExp(regla.amountRegex, 'i'));
  const centavos = monto?.[1] ? normalizarMonto(monto[1]) : null;
  if (!centavos) return null;

  let comercio: string | null = null;
  if (regla.merchantRegex) {
    const encontrado = texto.match(new RegExp(regla.merchantRegex, 'i'))?.[1];
    comercio = encontrado ? encontrado.trim().replace(/\s+/g, ' ').slice(0, 80) : null;
  }

  const moneda = /\b(EUR|€)\b/i.test(monto?.[0] ?? '') ? 'EUR' : 'USD';
  return { amountCents: centavos, merchant: comercio, currency: moneda };
}

/** Entidades HTML frecuentes en correos. */
const ENTIDADES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&aacute;': 'á',
  '&eacute;': 'é',
  '&iacute;': 'í',
  '&oacute;': 'ó',
  '&uacute;': 'ú',
  '&ntilde;': 'ñ',
};

/**
 * Convierte HTML de un correo a texto plano (quita estilos, scripts y etiquetas).
 */
export function htmlATexto(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTIDADES[e.toLowerCase()] ?? ' ')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((linea) => linea.trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Consulta de búsqueda de Gmail con los remitentes de las reglas activas.
 *
 * @param desdeSegundos Fecha (epoch en segundos) desde la que buscar; sin ella, últimos 7 días.
 */
export function construirConsulta(reglas: Pick<ReglaExtraccion, 'fromPattern'>[], desdeSegundos?: number): string {
  const remitentes = [
    ...new Set(
      reglas.flatMap((r) =>
        r.fromPattern
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean),
      ),
    ),
  ];
  const desde = desdeSegundos ? `after:${desdeSegundos}` : 'newer_than:7d';
  return `from:(${remitentes.join(' OR ')}) ${desde}`;
}
