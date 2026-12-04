// panel/js/agenda/ui/bindings/formsInputsBindings.js
// Spec 030 (RF-1): Delegación de backdrops, input, change y submit para el panel clínico

/**
 * Invoca de manera segura una función expuesta en `window`.
 * @param {string} fnName
 * @param {...unknown} args
 * @returns {unknown}
 */
export function callGlobal(fnName, ...args) {
  if (typeof window !== 'undefined' && typeof window[fnName] === 'function') {
    return window[fnName](...args);
  }
  return undefined;
}

const BACKDROP_HANDLERS = {
  'cerrar-cambiar-password': () => callGlobal('cerrarModalCambiarPassword'),
  'cerrar-config-recordatorios': () => callGlobal('cerrarModalConfigRecordatorios')
};

const INPUT_HANDLERS = {
  'filtrar-citas-tabla': (el) => callGlobal('filtrarCitasEnTabla', el.value),
  'manejar-input-nombre-paciente': (el) => callGlobal('manejarInputNombrePaciente', el.value),
  'calcular-total-grupal': () => callGlobal('calcularTotalGrupal'),
  'filtrar-directorio-expedientes': (el) => callGlobal('filtrarDirectorioExpedientes', el.value),
  'buscar-notas-expediente': (el) => callGlobal('buscarEnNotasExpediente', el.value),
  'guardar-notas-consultorio': (el) => callGlobal('guardarNotasConsultorio', el.value)
};

const CHANGE_HANDLERS = {
  'actualizar-periodo-reporte': () => callGlobal('actualizarPeriodoReporte'),
  'manejar-input-nombre-paciente': (el) => callGlobal('manejarInputNombrePaciente', el.value),
  'actualizar-placeholder-telefono': (el) => callGlobal('actualizarPlaceholderTelefono', el.value),
  'toggle-opciones-recurrencia': (el) => callGlobal('toggleOpcionesRecurrencia', Boolean(el.checked))
};

const SUBMIT_HANDLERS = {
  'guardar-cambio-password': (event) => callGlobal('guardarCambioPassword', event),
  'guardar-config-recordatorios': (event) => callGlobal('guardarConfigRecordatorios', event),
  'guardar-datos-pago': (event) => callGlobal('guardarDatosPago', event),
  'guardar-nota-expediente': (event) => callGlobal('guardarNotaExpediente', event),
  'guardar-edicion-detalle': (event) => callGlobal('guardarEdicionInSituDetalle', event)
};

function resolverElementoAccion(target, selector, dataKey) {
  if (!target) return null;
  if (typeof target.closest === 'function') {
    return target.closest(selector);
  }
  return target.dataset?.[dataKey] ? target : null;
}

export function manejarBackdrop(action, event) {
  const handler = BACKDROP_HANDLERS[action];
  if (!handler) return false;
  handler(event);
  return true;
}

export function manejarEventoInput(event) {
  const el = resolverElementoAccion(event?.target, '[data-input-action]', 'inputAction');
  if (!el) return false;
  const handler = INPUT_HANDLERS[el.dataset?.inputAction];
  if (!handler) return false;
  handler(el, event);
  return true;
}

export function manejarEventoChange(event) {
  const el = resolverElementoAccion(event?.target, '[data-change-action]', 'changeAction');
  if (!el) return false;
  const handler = CHANGE_HANDLERS[el.dataset?.changeAction];
  if (!handler) return false;
  handler(el, event);
  return true;
}

export function manejarEventoSubmit(event) {
  const form = resolverElementoAccion(event?.target, '[data-submit-action]', 'submitAction');
  if (!form) return false;
  const handler = SUBMIT_HANDLERS[form.dataset?.submitAction];
  if (!handler) return false;
  event?.preventDefault?.();
  handler(event, form);
  return true;
}
