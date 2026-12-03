// panel/js/utils/toastManager.js
// Sistema de notificaciones toast no bloqueantes construido con DOM seguro (createElement + textContent, ASR = 0%)

const TIPOS_VALIDOS = new Set(['success', 'error', 'warning', 'info']);

const ICONOS_POR_TIPO = {
  success: 'fa-solid fa-circle-check',
  error: 'fa-solid fa-circle-exclamation',
  warning: 'fa-solid fa-triangle-exclamation',
  info: 'fa-solid fa-circle-info'
};

const timersPorToast = new WeakMap();

/**
 * Obtiene o crea el contenedor accesible #toastContainer en el DOM.
 * @returns {HTMLElement|null}
 */
function obtenerContenedor() {
  if (typeof document === 'undefined' || !document.body) return null;

  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', 'Notificaciones');
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  return container;
}

/**
 * Elimina un nodo toast del DOM de forma segura.
 * @param {HTMLElement} toastEl
 */
function removerNodoToast(toastEl) {
  if (!toastEl) return;
  if (typeof toastEl.remove === 'function') {
    toastEl.remove();
  } else if (toastEl.parentNode && typeof toastEl.parentNode.removeChild === 'function') {
    toastEl.parentNode.removeChild(toastEl);
  }
}

/**
 * Oculta y elimina un toast individual limpiando su temporizador activo.
 * @param {HTMLElement} toastEl
 */
export function ocultarToast(toastEl) {
  if (!toastEl) return;

  const timerId = timersPorToast.get(toastEl);
  if (timerId) {
    clearTimeout(timerId);
    timersPorToast.delete(toastEl);
  }

  if (toastEl.classList) {
    toastEl.classList.remove('toast-visible');
    toastEl.classList.add('toast-hiding');
  }

  setTimeout(() => {
    removerNodoToast(toastEl);
  }, 220);
}

/**
 * Elimina inmediatamente todos los toasts visibles en #toastContainer.
 */
export function ocultarTodosLosToasts() {
  if (typeof document === 'undefined') return;
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const hijos = Array.from(container.children || container.childNodes || []);
  for (const hijo of hijos) {
    const timerId = timersPorToast.get(hijo);
    if (timerId) {
      clearTimeout(timerId);
      timersPorToast.delete(hijo);
    }
    removerNodoToast(hijo);
  }
}

/**
 * Muestra una notificación toast no bloqueante construida estrictamente con createElement y textContent.
 * @param {string} mensaje - Texto plano a mostrar en la notificación.
 * @param {'success'|'error'|'warning'|'info'} [tipo='info'] - Variante visual del toast.
 * @param {number} [duracion=4000] - Duración en ms antes de ocultarse automáticamente (<= 0 para persistente).
 * @param {{ texto: string, icono?: string, callback?: Function }|null} [accion=null] - Botón de acción opcional (ej. Deshacer).
 * @returns {HTMLElement|null} Elemento toast creado o null si no hay DOM disponible.
 */
export function mostrarToast(mensaje, tipo = 'info', duracion = 4000, accion = null) {
  const container = obtenerContenedor();
  if (!container) return null;

  const tipoSeguro = TIPOS_VALIDOS.has(tipo) ? tipo : 'info';

  const toastEl = document.createElement('div');
  toastEl.className = `toast toast-${tipoSeguro}`;
  toastEl.setAttribute('role', 'alert');
  toastEl.setAttribute('aria-live', tipoSeguro === 'error' ? 'assertive' : 'polite');

  const iconoEl = document.createElement('i');
  iconoEl.className = `toast-icon ${ICONOS_POR_TIPO[tipoSeguro]}`;
  iconoEl.setAttribute('aria-hidden', 'true');
  toastEl.appendChild(iconoEl);

  const mensajeEl = document.createElement('span');
  mensajeEl.className = 'toast-message';
  mensajeEl.textContent = mensaje === null || mensaje === undefined ? '' : String(mensaje);
  toastEl.appendChild(mensajeEl);

  if (accion && typeof accion === 'object' && accion.texto) {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action-btn';

    if (typeof accion.icono === 'string' && accion.icono.trim()) {
      const actionIcon = document.createElement('i');
      actionIcon.className = accion.icono.trim();
      actionIcon.setAttribute('aria-hidden', 'true');
      actionBtn.appendChild(actionIcon);

      const actionLabel = document.createElement('span');
      actionLabel.textContent = String(accion.texto);
      actionBtn.appendChild(actionLabel);
    } else {
      actionBtn.textContent = String(accion.texto);
    }

    actionBtn.addEventListener('click', (ev) => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      ocultarToast(toastEl);
      if (typeof accion.callback === 'function') {
        accion.callback();
      }
    });

    toastEl.appendChild(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Cerrar notificación');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', (ev) => {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    ocultarToast(toastEl);
  });
  toastEl.appendChild(closeBtn);

  container.appendChild(toastEl);

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (toastEl.classList) toastEl.classList.add('toast-visible');
    });
  } else if (toastEl.classList) {
    toastEl.classList.add('toast-visible');
  }

  if (typeof duracion === 'number' && Number.isFinite(duracion) && duracion > 0) {
    const timerId = setTimeout(() => {
      ocultarToast(toastEl);
    }, duracion);
    timersPorToast.set(toastEl, timerId);
  }

  return toastEl;
}

export const toast = {
  success: (mensaje, duracion = 4000, accion = null) => mostrarToast(mensaje, 'success', duracion, accion),
  error: (mensaje, duracion = 4000, accion = null) => mostrarToast(mensaje, 'error', duracion, accion),
  warning: (mensaje, duracion = 4000, accion = null) => mostrarToast(mensaje, 'warning', duracion, accion),
  info: (mensaje, duracion = 4000, accion = null) => mostrarToast(mensaje, 'info', duracion, accion)
};

if (typeof window !== 'undefined') {
  window.toastManager = {
    mostrarToast,
    ocultarToast,
    ocultarTodosLosToasts,
    toast
  };
  window.toast = toast;
}
