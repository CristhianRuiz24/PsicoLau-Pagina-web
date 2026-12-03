// panel/js/agenda/utils/citaNotes.js
// Spec 028 (RF-3): Lectura retrocompatible de observaciones de cita (cita.notas con respaldo a cita.categoria)

const REGEX_PREFIJO_ESTRUCTURAL = /^\[(BLOQUEO|GRUPAL|EVALUACION)\]\s*/i;

/**
 * Obtiene las observaciones visibles de una cita priorizando `cita.notas` (descifrada por backend)
 * y recurriendo al texto legado en `cita.categoria` limpio de prefijos cuando `cita.notas` es null/undefined.
 * @param {Object|null|undefined} cita
 * @returns {string}
 */
export function obtenerNotasVisiblesCita(cita) {
  if (!cita || typeof cita !== 'object') return '';
  if (typeof cita.notas === 'string') {
    return cita.notas.trim();
  }
  if (cita.notas === null || cita.notas === undefined) {
    return String(cita.categoria || '')
      .replace(REGEX_PREFIJO_ESTRUCTURAL, '')
      .trim();
  }
  return '';
}

if (typeof window !== 'undefined') {
  window.obtenerNotasVisiblesCita = obtenerNotasVisiblesCita;
}
