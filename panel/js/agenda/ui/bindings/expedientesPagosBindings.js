// panel/js/agenda/ui/bindings/expedientesPagosBindings.js
// Spec 030 (RF-1): Delegación de acciones de expedientes, notas clínicas, pagos, auditoría y reporte

import { callGlobal } from './formsInputsBindings.js?v=1.05';

const EXPEDIENTES_PAGOS_ACTIONS = {
  // Directorio y expediente de paciente
  'abrir-directorio-expedientes': () => callGlobal('abrirDirectorioExpedientes'),
  'cerrar-directorio-expedientes': () => callGlobal('cerrarDirectorioExpedientes'),
  'volver-directorio-expedientes': () => callGlobal('volverAlDirectorioExpedientes'),
  'toggle-maximizar-expediente': () => callGlobal('toggleMaximizarModalExpediente'),
  'cerrar-modal-expediente': () => callGlobal('cerrarModalExpediente'),
  'mostrar-formulario-nota': () => callGlobal('mostrarFormularioNuevaNota'),
  'ocultar-formulario-nota': () => callGlobal('ocultarFormularioNota'),
  'abrir-expediente-por-cita': (ds, event) => callGlobal('abrirExpedientePorCita', Number(ds.id), event),
  'abrir-expediente-por-id': (ds) => callGlobal('abrirExpedientePorId', Number(ds.id)),
  'eliminar-paciente-directorio': (ds) => {
    const citasCount = ds.citasCount !== undefined ? Number(ds.citasCount) : undefined;
    return callGlobal('eliminarPacienteDirectorio', Number(ds.id), ds.nombre, citasCount);
  },
  'eliminar-paciente-expediente-activo': () => {
    const paciente = typeof window !== 'undefined'
      ? (window.getPacienteActivoExpediente?.() || window.pacienteActivoExpediente)
      : null;
    if (paciente) {
      return callGlobal('eliminarPacienteDirectorio', paciente.id, paciente.nombre);
    }
    return undefined;
  },

  // Notas y detalle de sesión
  'abrir-detalle-sesion': (ds) => callGlobal('abrirDetalleSesion', Number(ds.id)),
  'imprimir-nota-individual': (ds) => callGlobal('imprimirNotaIndividual', Number(ds.id)),
  'descargar-nota-individual-txt': (ds) => callGlobal('descargarNotaIndividualTxt', Number(ds.id)),
  'editar-nota-expediente-modal': (ds) => callGlobal('editarNotaExpedienteModal', Number(ds.id)),
  'eliminar-nota-expediente-confirm': (ds) => callGlobal('eliminarNotaExpedienteConfirm', Number(ds.id)),
  'guardar-edicion-detalle-submit': (_ds, event) => callGlobal('guardarEdicionInSituDetalle', event),
  'cancelar-edicion-detalle': () => callGlobal('cancelarEdicionInSituDetalle'),
  'toggle-agrandar-detalle-sesion': () => callGlobal('toggleAgrandarDetalleSesion'),
  'imprimir-nota-actual-detalle': () => callGlobal('imprimirNotaActualDetalle'),
  'descargar-nota-actual-txt': () => callGlobal('descargarNotaActualTxt'),
  'editar-nota-desde-detalle': () => callGlobal('editarNotaDesdeDetalle'),
  'cerrar-detalle-sesion': () => callGlobal('cerrarDetalleSesion'),

  // Datos de pago, auditoría y reporte mensual
  'abrir-datos-pago': () => callGlobal('abrirModalDatosPago'),
  'cerrar-datos-pago': () => callGlobal('cerrarModalDatosPago'),
  'abrir-auditoria-pagos': () => callGlobal('abrirModalAuditoriaPagos'),
  'cerrar-auditoria-pagos': () => callGlobal('cerrarModalAuditoriaPagos'),
  'abrir-datos-pago-desde-auditoria': () => {
    callGlobal('cerrarModalAuditoriaPagos');
    return callGlobal('abrirModalDatosPago');
  },
  'cambiar-filtro-auditoria': (ds) => callGlobal('cambiarFiltroAuditoria', ds.filtro),
  'toggle-pago-auditoria': (ds) => callGlobal('togglePagoDesdeAuditoria', Number(ds.id)),
  'abrir-reporte-mensual': () => callGlobal('abrirModalReporteMensual'),
  'cerrar-reporte-mensual': () => callGlobal('cerrarModalReporteMensual'),
  'cambiar-mes-reporte': (ds) => callGlobal('cambiarMesReporte', Number(ds.delta)),
  'ir-mes-actual-reporte': () => callGlobal('irMesActualReporte'),
  'copiar-reporte-contadora': () => callGlobal('copiarReporteParaContadora'),
  'descargar-reporte-csv': () => callGlobal('descargarReporteCSV'),
  'imprimir-reporte-mensual': () => callGlobal('imprimirReporteMensual'),
  'toggle-pago-reporte': (ds) => callGlobal('togglePagoDesdeReporte', Number(ds.id))
};

export function manejarAccionExpedientesYPagos(action, dataset = {}, event = null) {
  const handler = EXPEDIENTES_PAGOS_ACTIONS[action];
  if (!handler) return false;
  handler(dataset, event);
  return true;
}
