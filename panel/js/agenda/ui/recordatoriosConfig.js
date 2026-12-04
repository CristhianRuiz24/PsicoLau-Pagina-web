// panel/js/agenda/ui/recordatoriosConfig.js
// Spec 028 (RF-4): Configuración de políticas de puntualidad y cancelación/reagenda en el panel clínico

import { asegurarModal } from '../utils/modalLoader.js?v=1.06';
import { mostrarToast } from '../../utils/toastManager.js?v=1.06';
import { detenerIdleTimer } from '../../utils/idleTimer.js?v=1.06';

const MINUTOS_PUNTUALIDAD_PERMITIDOS = new Set([0, 5, 10, 15]);
const REGEX_CARACTERES_PROHIBIDOS = /[<>\{\}]/;

export const DEFAULT_CONFIG_RECORDATORIOS = Object.freeze({
  politicaCancelacion: 'Si necesitas reagendar, te solicitamos notificar con al menos 24 horas de anticipación.',
  tiempoPuntualidadMinutos: 5,
  incluirPuntualidadEmail: true,
  incluirPuntualidadWhatsapp: true,
  incluirPoliticaEmail: true,
  incluirPoliticaWhatsapp: true
});

function obtenerApiUrl() {
  if (typeof window !== 'undefined' && window.API_URL) return window.API_URL;
  if (typeof API_URL !== 'undefined' && API_URL) return API_URL;
  return '/api';
}

function obtenerToken() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('psicolau_token') : null;
  } catch {
    return null;
  }
}

function redirigirPorSesionExpirada() {
  detenerIdleTimer();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('psicolau_token');
    }
  } catch {
    // Ignorar errores de almacenamiento restringido
  }
  if (typeof window !== 'undefined' && window.location) {
    window.location.href = '/panel/index.html';
  }
}

function normalizarConfig(raw) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const minutos = Number(src.tiempoPuntualidadMinutos);
  return {
    politicaCancelacion: typeof src.politicaCancelacion === 'string'
      ? src.politicaCancelacion
      : DEFAULT_CONFIG_RECORDATORIOS.politicaCancelacion,
    tiempoPuntualidadMinutos: MINUTOS_PUNTUALIDAD_PERMITIDOS.has(minutos)
      ? minutos
      : DEFAULT_CONFIG_RECORDATORIOS.tiempoPuntualidadMinutos,
    incluirPuntualidadEmail: src.incluirPuntualidadEmail !== undefined
      ? Boolean(src.incluirPuntualidadEmail)
      : DEFAULT_CONFIG_RECORDATORIOS.incluirPuntualidadEmail,
    incluirPuntualidadWhatsapp: src.incluirPuntualidadWhatsapp !== undefined
      ? Boolean(src.incluirPuntualidadWhatsapp)
      : DEFAULT_CONFIG_RECORDATORIOS.incluirPuntualidadWhatsapp,
    incluirPoliticaEmail: src.incluirPoliticaEmail !== undefined
      ? Boolean(src.incluirPoliticaEmail)
      : DEFAULT_CONFIG_RECORDATORIOS.incluirPoliticaEmail,
    incluirPoliticaWhatsapp: src.incluirPoliticaWhatsapp !== undefined
      ? Boolean(src.incluirPoliticaWhatsapp)
      : DEFAULT_CONFIG_RECORDATORIOS.incluirPoliticaWhatsapp
  };
}

function mostrarAlertaModal(mensaje) {
  if (typeof document === 'undefined') return;
  const alerta = document.getElementById('alertaConfigRecordatorios');
  if (!alerta) return;

  if (!mensaje) {
    alerta.style.display = 'none';
    alerta.textContent = '';
    return;
  }

  alerta.textContent = String(mensaje);
  alerta.style.display = 'block';
  alerta.style.background = '#fee2e2';
  alerta.style.color = '#991b1b';
  alerta.style.border = '1px solid #fecaca';
}

function aplicarConfigEnFormulario(config) {
  if (typeof document === 'undefined') return;
  const cfg = normalizarConfig(config);

  const selectMinutos = document.getElementById('cr_puntualidad_minutos');
  const textareaPolitica = document.getElementById('cr_politica_cancelacion');
  const chkPuntEmail = document.getElementById('cr_puntualidad_email');
  const chkPuntWa = document.getElementById('cr_puntualidad_whatsapp');
  const chkPolEmail = document.getElementById('cr_politica_email');
  const chkPolWa = document.getElementById('cr_politica_whatsapp');

  if (selectMinutos) selectMinutos.value = String(cfg.tiempoPuntualidadMinutos);
  if (textareaPolitica) textareaPolitica.value = cfg.politicaCancelacion;
  if (chkPuntEmail) chkPuntEmail.checked = cfg.incluirPuntualidadEmail;
  if (chkPuntWa) chkPuntWa.checked = cfg.incluirPuntualidadWhatsapp;
  if (chkPolEmail) chkPolEmail.checked = cfg.incluirPoliticaEmail;
  if (chkPolWa) chkPolWa.checked = cfg.incluirPoliticaWhatsapp;
}

function notificarExito(mensaje) {
  if (typeof window !== 'undefined' && window.toast && typeof window.toast.success === 'function') {
    window.toast.success(mensaje);
    return;
  }
  mostrarToast(mensaje, 'success');
}

/**
 * Precarga la configuración de recordatorios en segundo plano para tenerla lista en WhatsApp y en el modal.
 * @returns {Promise<Object>}
 */
export async function cargarConfigRecordatoriosEnSegundoPlano() {
  const fallback = { ...DEFAULT_CONFIG_RECORDATORIOS };
  const token = obtenerToken();

  if (!token || typeof fetch !== 'function') {
    if (typeof window !== 'undefined' && !window.configuracionRecordatorios) {
      window.configuracionRecordatorios = fallback;
    }
    return fallback;
  }

  try {
    const res = await fetch(`${obtenerApiUrl()}/configuracion/recordatorios`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (res.status === 401) {
      redirigirPorSesionExpirada();
      return fallback;
    }

    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success && data?.data) {
      const normalizada = normalizarConfig(data.data);
      if (typeof window !== 'undefined') {
        window.configuracionRecordatorios = normalizada;
      }
      return normalizada;
    }
  } catch {
    // Silencioso en segundo plano: mantener respaldo seguro
  }

  if (typeof window !== 'undefined' && !window.configuracionRecordatorios) {
    window.configuracionRecordatorios = fallback;
  }
  return (typeof window !== 'undefined' && window.configuracionRecordatorios)
    ? window.configuracionRecordatorios
    : fallback;
}

/**
 * Abre el modal de configuración de recordatorios cargándolo bajo demanda (Regla §6.10).
 */
export async function abrirModalConfigRecordatorios() {
  await asegurarModal('modalConfigRecordatorios', '/panel/partials/modals/modal-config-recordatorios.html');

  const modal = document.getElementById('modalConfigRecordatorios');
  mostrarAlertaModal('');

  const cacheInicial = (typeof window !== 'undefined' && window.configuracionRecordatorios)
    ? window.configuracionRecordatorios
    : DEFAULT_CONFIG_RECORDATORIOS;
  aplicarConfigEnFormulario(cacheInicial);

  if (modal) {
    modal.style.display = 'flex';
  }

  const token = obtenerToken();
  if (token && typeof fetch === 'function') {
    try {
      const res = await fetch(`${obtenerApiUrl()}/configuracion/recordatorios`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (res.status === 401) {
        redirigirPorSesionExpirada();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data?.data) {
        const fresca = normalizarConfig(data.data);
        if (typeof window !== 'undefined') {
          window.configuracionRecordatorios = fresca;
        }
        aplicarConfigEnFormulario(fresca);
      }
    } catch {
      // Si falla la red, mantener valores en caché o por defecto
    }
  }

  setTimeout(() => {
    document.getElementById('cr_puntualidad_minutos')?.focus();
  }, 100);
}

/**
 * Cierra el modal de configuración de recordatorios.
 */
export function cerrarModalConfigRecordatorios() {
  if (typeof document === 'undefined') return;
  const modal = document.getElementById('modalConfigRecordatorios');
  if (modal) modal.style.display = 'none';
}

/**
 * Valida y guarda la configuración de recordatorios en el servidor.
 * @param {Event} [e]
 */
export async function guardarConfigRecordatorios(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  mostrarAlertaModal('');

  const selectMinutos = document.getElementById('cr_puntualidad_minutos');
  const textareaPolitica = document.getElementById('cr_politica_cancelacion');
  const chkPuntEmail = document.getElementById('cr_puntualidad_email');
  const chkPuntWa = document.getElementById('cr_puntualidad_whatsapp');
  const chkPolEmail = document.getElementById('cr_politica_email');
  const chkPolWa = document.getElementById('cr_politica_whatsapp');

  const tiempoPuntualidadMinutos = Number.parseInt(selectMinutos?.value ?? '', 10);
  const politicaCancelacion = String(textareaPolitica?.value ?? '').trim();

  if (!MINUTOS_PUNTUALIDAD_PERMITIDOS.has(tiempoPuntualidadMinutos)) {
    mostrarAlertaModal('Selecciona un tiempo de puntualidad válido (0, 5, 10 o 15 minutos).');
    selectMinutos?.focus();
    return;
  }

  if (politicaCancelacion.length > 600) {
    mostrarAlertaModal('La política de cancelación no puede exceder 600 caracteres.');
    textareaPolitica?.focus();
    return;
  }

  if (REGEX_CARACTERES_PROHIBIDOS.test(politicaCancelacion)) {
    mostrarAlertaModal('La política de cancelación contiene caracteres no permitidos (<, >, {, }).');
    textareaPolitica?.focus();
    return;
  }

  const token = obtenerToken();
  if (!token) {
    redirigirPorSesionExpirada();
    return;
  }

  const cfgActual = normalizarConfig(typeof window !== 'undefined' ? window.configuracionRecordatorios : null);
  const payload = {
    tiempoPuntualidadMinutos,
    politicaCancelacion,
    incluirPuntualidadEmail: chkPuntEmail ? Boolean(chkPuntEmail.checked) : cfgActual.incluirPuntualidadEmail,
    incluirPuntualidadWhatsapp: Boolean(chkPuntWa?.checked),
    incluirPoliticaEmail: chkPolEmail ? Boolean(chkPolEmail.checked) : cfgActual.incluirPoliticaEmail,
    incluirPoliticaWhatsapp: Boolean(chkPolWa?.checked)
  };

  const btnSubmit = document.getElementById('btnGuardarConfigRecordatorios');
  const lblBtn = document.getElementById('lblBtnGuardarConfigRecordatorios');

  try {
    if (btnSubmit) btnSubmit.disabled = true;
    if (lblBtn) lblBtn.textContent = 'Guardando...';

    const res = await fetch(`${obtenerApiUrl()}/configuracion/recordatorios`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    if (res.status === 401) {
      redirigirPorSesionExpirada();
      return;
    }

    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success) {
      const guardada = normalizarConfig(data.data || payload);
      if (typeof window !== 'undefined') {
        window.configuracionRecordatorios = guardada;
      }
      cerrarModalConfigRecordatorios();
      notificarExito('Configuración de recordatorios guardada.');
    } else {
      mostrarAlertaModal(data?.message || 'No se pudo guardar la configuración de recordatorios.');
    }
  } catch {
    mostrarAlertaModal('Error de conexión con el servidor. Intenta de nuevo.');
  } finally {
    if (btnSubmit) btnSubmit.disabled = false;
    if (lblBtn) lblBtn.textContent = 'Guardar Configuración';
  }
}

if (typeof window !== 'undefined') {
  window.cargarConfigRecordatoriosEnSegundoPlano = cargarConfigRecordatoriosEnSegundoPlano;
  window.abrirModalConfigRecordatorios = abrirModalConfigRecordatorios;
  window.cerrarModalConfigRecordatorios = cerrarModalConfigRecordatorios;
  window.guardarConfigRecordatorios = guardarConfigRecordatorios;
}
