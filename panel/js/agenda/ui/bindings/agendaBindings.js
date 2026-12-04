// panel/js/agenda/ui/bindings/agendaBindings.js
// Spec 030 (RF-1): Delegación de acciones de agenda, citas, modal nueva cita, recordatorios y auth

import { callGlobal } from './formsInputsBindings.js?v=1.06';

const AGENDA_ACTIONS = {
  'limpiar-busqueda': () => callGlobal('limpiarBusqueda'),
  'toggle-notas-semana': () => callGlobal('toggleNotasSemana'),
  'abrir-config-recordatorios': () => callGlobal('abrirModalConfigRecordatorios'),
  'cerrar-config-recordatorios': () => callGlobal('cerrarModalConfigRecordatorios'),
  'abrir-cambiar-password': () => callGlobal('abrirModalCambiarPassword'),
  'cerrar-cambiar-password': () => callGlobal('cerrarModalCambiarPassword'),
  'toggle-ver-password': (ds) => callGlobal('toggleVerPassword', ds.inputId, ds.iconId),
  'cambiar-semana': (ds) => callGlobal('cambiarSemana', Number(ds.delta)),
  'ir-hoy': () => callGlobal('irHoy'),
  'set-filtro-dias': (ds) => callGlobal('setFiltroDias', Number(ds.dias)),
  'abrir-modal-cita': () => callGlobal('abrirModal'),
  'cerrar-modal-cita': () => callGlobal('cerrarModal'),
  'init-agenda': () => callGlobal('initAgenda'),
  'agendar-en-celda': (ds) => callGlobal('agendarEnCelda', ds.fecha, ds.hora),
  'seleccionar-tipo-registro': (ds) => callGlobal('seleccionarTipoRegistro', ds.tipo),
  'establecer-monto-cortesia': () => callGlobal('establecerMontoCortesia'),
  'seleccionar-estado-modal': (ds) => callGlobal('seleccionarEstadoModal', ds.estado),
  'eliminar-cita-modal': (_ds, event, el) => {
    const docRef = el?.ownerDocument || (typeof document !== 'undefined' ? document : null);
    const citaId = docRef?.getElementById?.('nc_id')?.value;
    return callGlobal('eliminarCita', citaId, event);
  },

  // Acciones por cita
  'toggle-reactivar-cita': (ds, event) => callGlobal('toggleReactivarCita', Number(ds.id), event),
  'toggle-completar-cita': (ds, event) => callGlobal('toggleCompletarCita', Number(ds.id), event),
  'toggle-cancelar-cita': (ds, event) => callGlobal('toggleCancelarCita', Number(ds.id), event),
  'abrir-zoom-sesion': (ds, event) => callGlobal('abrirZoomSesion', Number(ds.id), event),
  'enviar-whatsapp-recordatorio': (ds, event) => callGlobal('enviarWhatsAppRecordatorio', Number(ds.id), event),
  'enviar-whatsapp-cobro': (ds, event) => callGlobal('enviarWhatsAppCobro', Number(ds.id), event),
  'editar-cita': (ds) => callGlobal('editarCita', Number(ds.id)),
  'eliminar-cita': (ds, event) => callGlobal('eliminarCita', Number(ds.id), event),
  'toggle-pago-directo': (ds, event) => callGlobal('togglePagoDirecto', Number(ds.id), event),

  // Búsqueda global
  'revisar-cita-cancelada': (ds) => callGlobal('revisarCitaCancelada', Number(ds.id)),
  'ir-a-fecha-cita': (ds) => callGlobal('irAFechaDeCita', ds.fecha, Number(ds.id))
};

export function manejarAccionAgenda(action, dataset = {}, event = null, el = null) {
  const handler = AGENDA_ACTIONS[action];
  if (!handler) return false;
  handler(dataset, event, el);
  return true;
}
