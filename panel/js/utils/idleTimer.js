// panel/js/utils/idleTimer.js
// RF-3 (Spec 027): Temporizador de inactividad clínica (90 min) con aviso preventivo a los 89 min
// Construido estrictamente con document.createElement y textContent (cero innerHTML, ASR = 0%)

export const TIEMPO_INACTIVIDAD_MS = 90 * 60 * 1000;
export const TIEMPO_ADVERTENCIA_MS = 89 * 60 * 1000;
export const THROTTLE_EVENTOS_MS = 5 * 1000;
export const CLAVE_TOKEN = 'psicolau_token';
export const CLAVE_MENSAJE_INACTIVIDAD = 'psicolau_mensaje_inactividad';

const MENSAJE_CIERRE_INACTIVIDAD =
  'Tu sesión se cerró automáticamente tras 90 minutos de inactividad para proteger la confidencialidad de los expedientes clínicos.';

const EVENTOS_ACTIVIDAD = ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'];

let timerAdvertencia = null;
let timerCierre = null;
let ultimoEventoMs = 0;
let listenersActivos = false;
let advertenciaVisible = false;

/**
 * Verifica si existe una sesión clínica activa en localStorage.
 * @returns {boolean}
 */
function tieneSesionActiva() {
  try {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(CLAVE_TOKEN));
  } catch {
    return false;
  }
}

/**
 * Limpia los temporizadores de advertencia y cierre pendientes.
 */
function limpiarTimers() {
  if (timerAdvertencia !== null) {
    clearTimeout(timerAdvertencia);
    timerAdvertencia = null;
  }
  if (timerCierre !== null) {
    clearTimeout(timerCierre);
    timerCierre = null;
  }
}

/**
 * Oculta el modal institucional de advertencia por inactividad si está presente en el DOM.
 */
function ocultarModalAdvertencia() {
  if (typeof document === 'undefined') return;
  const modal = document.getElementById('modalAdvertenciaInactividad');
  if (modal && modal.style) {
    modal.style.display = 'none';
  }
}

/**
 * Construye (si no existe) el modal institucional #modalAdvertenciaInactividad
 * usando exclusivamente createElement y textContent con la paleta oficial de PsicoLau.
 * @returns {HTMLElement|null}
 */
function obtenerOCrearModalAdvertencia() {
  if (typeof document === 'undefined' || !document.body) return null;

  const existente = document.getElementById('modalAdvertenciaInactividad');
  if (existente) return existente;

  const modal = document.createElement('div');
  modal.id = 'modalAdvertenciaInactividad';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'tituloAdvertenciaInactividad');
  modal.setAttribute('aria-describedby', 'mensajeAdvertenciaInactividad');
  Object.assign(modal.style, {
    display: 'none',
    position: 'fixed',
    top: '0',
    left: '0',
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(74, 74, 74, 0.58)',
    zIndex: '11000',
    justifyContent: 'center',
    alignItems: 'center',
    padding: '1rem',
    boxSizing: 'border-box'
  });

  const tarjeta = document.createElement('div');
  Object.assign(tarjeta.style, {
    backgroundColor: '#FDFBF9',
    color: '#4A4A4A',
    borderRadius: '16px',
    padding: '1.75rem',
    width: '100%',
    maxWidth: '420px',
    textAlign: 'center',
    boxShadow: '0 20px 50px rgba(74, 74, 74, 0.25)',
    borderTop: '4px solid #EC5E86',
    fontFamily: "'Inter', 'Outfit', sans-serif"
  });

  const badge = document.createElement('div');
  badge.setAttribute('aria-hidden', 'true');
  Object.assign(badge.style, {
    width: '52px',
    height: '52px',
    borderRadius: '50%',
    backgroundColor: 'rgba(236, 94, 134, 0.12)',
    color: '#EC5E86',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '1.35rem',
    marginBottom: '0.85rem'
  });
  const icono = document.createElement('i');
  icono.className = 'fa-solid fa-shield-halved';
  icono.setAttribute('aria-hidden', 'true');
  badge.appendChild(icono);

  const titulo = document.createElement('h3');
  titulo.id = 'tituloAdvertenciaInactividad';
  titulo.textContent = '¿Sigues trabajando?';
  Object.assign(titulo.style, {
    margin: '0 0 0.6rem 0',
    fontSize: '1.25rem',
    fontWeight: '700',
    color: '#EC5E86'
  });

  const mensaje = document.createElement('p');
  mensaje.id = 'mensajeAdvertenciaInactividad';
  mensaje.textContent =
    'Por seguridad y confidencialidad médica, tu sesión se cerrará automáticamente en 1 minuto debido a inactividad (90 min).';
  Object.assign(mensaje.style, {
    margin: '0 0 1.4rem 0',
    fontSize: '0.95rem',
    lineHeight: '1.5',
    color: '#4A4A4A'
  });

  const acciones = document.createElement('div');
  Object.assign(acciones.style, {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.65rem'
  });

  const btnContinuar = document.createElement('button');
  btnContinuar.id = 'btnContinuarSesion';
  btnContinuar.type = 'button';
  btnContinuar.textContent = 'Seguir trabajando';
  Object.assign(btnContinuar.style, {
    width: '100%',
    minHeight: '44px',
    padding: '0.7rem 1.2rem',
    border: 'none',
    borderRadius: '10px',
    backgroundColor: '#1E94A8',
    color: '#FFFFFF',
    fontSize: '0.95rem',
    fontWeight: '600',
    cursor: 'pointer',
    fontFamily: 'inherit'
  });
  btnContinuar.addEventListener('click', () => {
    resetearTemporizador(true);
  });

  const btnCerrarAhora = document.createElement('button');
  btnCerrarAhora.id = 'btnCerrarSesionAhora';
  btnCerrarAhora.type = 'button';
  btnCerrarAhora.textContent = 'Cerrar sesión ahora';
  Object.assign(btnCerrarAhora.style, {
    width: '100%',
    minHeight: '44px',
    padding: '0.7rem 1.2rem',
    border: '1px solid #EC5E86',
    borderRadius: '10px',
    backgroundColor: '#FDFBF9',
    color: '#EC5E86',
    fontSize: '0.92rem',
    fontWeight: '600',
    cursor: 'pointer',
    fontFamily: 'inherit'
  });
  btnCerrarAhora.addEventListener('click', () => {
    ejecutarCierrePorInactividad();
  });

  acciones.appendChild(btnContinuar);
  acciones.appendChild(btnCerrarAhora);

  tarjeta.appendChild(badge);
  tarjeta.appendChild(titulo);
  tarjeta.appendChild(mensaje);
  tarjeta.appendChild(acciones);
  modal.appendChild(tarjeta);

  document.body.appendChild(modal);
  return modal;
}

/**
 * Muestra el modal institucional de advertencia al cumplirse 89 minutos de inactividad.
 */
function mostrarModalAdvertencia() {
  advertenciaVisible = true;
  const modal = obtenerOCrearModalAdvertencia();
  if (!modal) return;

  if (modal.style) {
    modal.style.display = 'flex';
  }
  const btnContinuar = document.getElementById('btnContinuarSesion');
  if (btnContinuar && typeof btnContinuar.focus === 'function') {
    btnContinuar.focus();
  }
}

/**
 * Manejador de eventos de actividad con throttling de 5 segundos.
 */
function manejarActividad() {
  if (advertenciaVisible) return;
  resetearTemporizador(false);
}

/**
 * Ejecuta el cierre de sesión automático por inactividad:
 * limpia timers y listeners, envía POST /auth/logout en best-effort (keepalive),
 * remueve el token, guarda el aviso en sessionStorage y redirige a /panel/index.html.
 */
export function ejecutarCierrePorInactividad() {
  detenerIdleTimer();

  let tokenActual = null;
  try {
    if (typeof localStorage !== 'undefined') {
      tokenActual = localStorage.getItem(CLAVE_TOKEN);
    }
  } catch {
    // Ignorar errores de acceso restringido a storage
  }

  if (tokenActual && typeof fetch === 'function') {
    const apiUrl = (typeof window !== 'undefined' && window.API_URL)
      ? window.API_URL
      : (typeof API_URL !== 'undefined' ? API_URL : '/api');
    try {
      Promise.resolve(
        fetch(`${apiUrl}/auth/logout`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${tokenActual}` },
          keepalive: true
        })
      ).catch(() => {});
    } catch {
      // Best-effort: nunca bloquear ni lanzar errores si falla la red
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CLAVE_TOKEN);
    }
  } catch {
    // Ignorar errores de acceso restringido a storage
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(CLAVE_MENSAJE_INACTIVIDAD, MENSAJE_CIERRE_INACTIVIDAD);
    }
  } catch {
    // Ignorar errores de acceso restringido a storage
  }

  if (typeof window !== 'undefined' && window.location) {
    window.location.href = '/panel/index.html';
  }
}

/**
 * Reinicia los temporizadores de advertencia (89 min) y cierre (90 min).
 * @param {boolean} [forzar=false] - Si es true, omite el throttle y oculta la advertencia activa.
 * @returns {boolean} true si se reprogramaron los temporizadores, false si fue omitido o sin sesión.
 */
export function resetearTemporizador(forzar = false) {
  if (!tieneSesionActiva()) {
    detenerIdleTimer();
    return false;
  }

  if (advertenciaVisible && !forzar) {
    return false;
  }

  const ahora = Date.now();
  if (!forzar && ultimoEventoMs > 0 && (ahora - ultimoEventoMs) < THROTTLE_EVENTOS_MS) {
    return false;
  }

  ultimoEventoMs = ahora;

  if (advertenciaVisible) {
    advertenciaVisible = false;
    ocultarModalAdvertencia();
  }

  limpiarTimers();

  timerAdvertencia = setTimeout(() => {
    mostrarModalAdvertencia();
  }, TIEMPO_ADVERTENCIA_MS);

  timerCierre = setTimeout(() => {
    ejecutarCierrePorInactividad();
  }, TIEMPO_INACTIVIDAD_MS);

  return true;
}

/**
 * Detiene el monitoreo de inactividad, remueve listeners y limpia los temporizadores.
 */
export function detenerIdleTimer() {
  limpiarTimers();
  advertenciaVisible = false;
  ultimoEventoMs = 0;
  ocultarModalAdvertencia();

  if (listenersActivos && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    for (const evento of EVENTOS_ACTIVIDAD) {
      document.removeEventListener(evento, manejarActividad, { passive: true });
    }
  }
  listenersActivos = false;
}

/**
 * Inicia el temporizador de inactividad clínica de 90 minutos si existe una sesión activa.
 * @returns {boolean} true si el monitoreo quedó activo, false si no hay token de sesión.
 */
export function iniciarIdleTimer() {
  if (!tieneSesionActiva()) {
    detenerIdleTimer();
    return false;
  }

  detenerIdleTimer();

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    for (const evento of EVENTOS_ACTIVIDAD) {
      document.addEventListener(evento, manejarActividad, { passive: true });
    }
    listenersActivos = true;
  }

  return resetearTemporizador(true);
}

if (typeof window !== 'undefined') {
  window.idleTimer = {
    iniciarIdleTimer,
    detenerIdleTimer,
    resetearTemporizador,
    ejecutarCierrePorInactividad
  };
}
