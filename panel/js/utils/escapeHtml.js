// panel/js/utils/escapeHtml.js
// Utilidad centralizada de escape HTML y sanitización de URLs seguras contra XSS

/**
 * Escapa caracteres HTML peligrosos (&, <, >, ", ') para interpolación segura en plantillas DOM.
 * @param {*} str Valor a escapar.
 * @returns {string} Cadena escapada de forma segura.
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export const escapeHtmlText = escapeHtml;

/**
 * Valida y normaliza una URL externa permitiendo únicamente los protocolos http:// o https://.
 * Si la URL no incluye protocolo y no contiene un esquema alternativo, antepone https://.
 * Rechaza esquemas peligrosos (javascript:, data:, vbscript:, etc.) devolviendo null.
 * @param {*} url URL a validar.
 * @returns {string|null} URL segura normalizada o null si es inválida/insegura.
 */
export function sanitizarUrlSegura(url) {
  if (typeof url !== 'string') return null;
  const raw = url.trim();
  if (!raw) return null;

  // Rechazar caracteres de control o tabuladores/saltos de línea que puedan ofuscar esquemas
  if (/[\u0000-\u001F\u007F]/.test(raw)) return null;

  // Rechazar URLs protocol-relative (ej. //evil.com)
  if (raw.startsWith('//')) return null;

  // Si ya declara un esquema explícito (scheme:...), solo se admite http:// o https://
  const tieneEsquema = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
  const esHttpOHttps = /^https?:\/\//i.test(raw);
  if (tieneEsquema && !esHttpOHttps) return null;

  const candidata = esHttpOHttps ? raw : `https://${raw}`;

  try {
    const parsed = new URL(candidata);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  window.escapeHtml = escapeHtml;
  window.escapeHtmlText = escapeHtml;
}
