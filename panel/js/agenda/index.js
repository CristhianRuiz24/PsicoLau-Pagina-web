// panel/js/agenda/index.js
// RF-01, RF-21, RF-23: Punto de entrada principal ESM para la Suite de Agenda Clínica PsicoLau

// 1. Importación de submódulos
import { PALETA_COLORES, getColoresPersonalizados, guardarColorPersonalizado, renderSwatches, getContrastColor, obtenerSiguienteColorDisponible } from './utils/colors.js?v=1.05';
import { parsearTelefono, actualizarPlaceholderTelefono } from './utils/phone.js?v=1.05';
import { obtenerNotasVisiblesCita } from './utils/citaNotes.js?v=1.05';
import { asegurarModal } from './utils/modalLoader.js?v=1.05';
import { horasSlots, renderEasyTable, cambiarSemana, irHoy, setFiltroDias, actualizarUIFiltroDias, imprimirAgenda, actualizarIndicadorScrollTabla, centrarColumnaHoyEnMovil, desactivarModoEnfoque, irAFechaDeCita } from './render/weeklyTable.js?v=1.05';
import { renderAppointmentCard } from './render/appointmentCard.js?v=1.05';
import { establecerMontoCortesia, actualizarDatalistPacientes, manejarInputNombrePaciente, autoDetectarColorPaciente, calcularTotalGrupal } from './form/autocomplete.js?v=1.05';
import { abrirModal, cerrarModal, seleccionarTipoRegistro, setModoFormulario, mostrarModalDirecto, toggleOpcionesRecurrencia, seleccionarEstadoModal } from './form/modal.js?v=1.05';
import { initSubmitHandler, procesarSubmitCita } from './form/submitHandler.js?v=1.05';
import { abrirZoomSesion, toggleCompletarCita, toggleCancelarCita, toggleReactivarCita, agendarEnCelda, editarCita, revisarCitaCancelada, reactivarCita, detectarCitasFuturasEnMemoria, pedirAlcanceSerie, eliminarCita, eliminarDefinitivamente } from './actions/citaState.js?v=1.05';
import { toggleNotasSemana, cargarNotasConsultorio, guardarNotasConsultorio } from './ui/notasSemana.js?v=1.05';
import { initActionBindings } from './ui/actionBindings.js?v=1.05';
import {
  DEFAULT_CONFIG_RECORDATORIOS,
  cargarConfigRecordatoriosEnSegundoPlano,
  abrirModalConfigRecordatorios,
  cerrarModalConfigRecordatorios,
  guardarConfigRecordatorios
} from './ui/recordatoriosConfig.js?v=1.05';
import { iniciarIdleTimer, detenerIdleTimer } from '../utils/idleTimer.js?v=1.05';

// 2. Exportación de funciones y constantes
export {
  PALETA_COLORES,
  getColoresPersonalizados,
  guardarColorPersonalizado,
  renderSwatches,
  getContrastColor,
  obtenerSiguienteColorDisponible,
  parsearTelefono,
  actualizarPlaceholderTelefono,
  obtenerNotasVisiblesCita,
  asegurarModal,
  horasSlots,
  renderEasyTable,
  cambiarSemana,
  irHoy,
  setFiltroDias,
  actualizarUIFiltroDias,
  imprimirAgenda,
  actualizarIndicadorScrollTabla,
  centrarColumnaHoyEnMovil,
  desactivarModoEnfoque,
  irAFechaDeCita,
  renderAppointmentCard,
  establecerMontoCortesia,
  actualizarDatalistPacientes,
  manejarInputNombrePaciente,
  autoDetectarColorPaciente,
  calcularTotalGrupal,
  abrirModal,
  cerrarModal,
  seleccionarTipoRegistro,
  setModoFormulario,
  mostrarModalDirecto,
  toggleOpcionesRecurrencia,
  seleccionarEstadoModal,
  initSubmitHandler,
  procesarSubmitCita,
  abrirZoomSesion,
  toggleCompletarCita,
  toggleCancelarCita,
  toggleReactivarCita,
  agendarEnCelda,
  editarCita,
  revisarCitaCancelada,
  reactivarCita,
  detectarCitasFuturasEnMemoria,
  pedirAlcanceSerie,
  eliminarCita,
  eliminarDefinitivamente,
  toggleNotasSemana,
  initActionBindings,
  cargarNotasConsultorio,
  guardarNotasConsultorio,
  DEFAULT_CONFIG_RECORDATORIOS,
  cargarConfigRecordatoriosEnSegundoPlano,
  abrirModalConfigRecordatorios,
  cerrarModalConfigRecordatorios,
  guardarConfigRecordatorios,
  iniciarIdleTimer,
  detenerIdleTimer
};

import { abrirModalDatosPago, abrirModalAuditoriaPagos } from '../pagos/index.js?v=1.05';

// 3. Lazy loaders para modales desacoplados
export { abrirModalAuditoriaPagos, abrirModalDatosPago };

export async function abrirModalCambiarPassword() {
  await asegurarModal('modalCambiarPassword', '/panel/partials/modals/modal-cambiar-password.html');
  const modal = document.getElementById('modalCambiarPassword');
  const form = document.getElementById('formCambiarPassword');
  if (form) form.reset();

  const alerta = document.getElementById('alertaCambioPassword');
  if (alerta) {
    alerta.style.display = 'none';
    alerta.textContent = '';
  }

  ['cp_passwordActual', 'cp_passwordNueva', 'cp_confirmarPassword'].forEach(id => {
    const input = document.getElementById(id);
    if (input) input.type = 'password';
  });
  ['icon_cp_actual', 'icon_cp_nueva', 'icon_cp_confirmar'].forEach(id => {
    const icon = document.getElementById(id);
    if (icon) icon.className = 'fa-regular fa-eye';
  });

  if (modal) modal.style.display = 'flex';
  setTimeout(() => {
    document.getElementById('cp_passwordActual')?.focus();
  }, 100);
}

export function cerrarModalCambiarPassword() {
  const modal = document.getElementById('modalCambiarPassword');
  if (modal) modal.style.display = 'none';
}

export async function abrirDirectorioExpedientes() {
  const expedientesModule = await import('../expedientes/index.js?v=1.05');
  return expedientesModule.abrirDirectorioExpedientes();
}

export async function abrirExpedientePorCita(citaId, event) {
  if (event) event.stopPropagation();
  const expedientesModule = await import('../expedientes/index.js?v=1.05');
  return expedientesModule.abrirExpedientePorCita(citaId);
}

export async function abrirExpedientePorId(pacienteId) {
  const expedientesModule = await import('../expedientes/index.js?v=1.05');
  return expedientesModule.abrirExpedientePorId(pacienteId);
}

export async function logout() {
  detenerIdleTimer();

  let token = null;
  try {
    if (typeof localStorage !== 'undefined') {
      token = localStorage.getItem('psicolau_token');
    }
  } catch {
    // Ignorar errores de acceso restringido a storage
  }

  if (token && typeof fetch === 'function') {
    const apiUrl = (typeof window !== 'undefined' && window.API_URL)
      ? window.API_URL
      : (typeof API_URL !== 'undefined' ? API_URL : '/api');
    try {
      await fetch(`${apiUrl}/auth/logout`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        keepalive: true,
        signal: (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function')
          ? AbortSignal.timeout(2500)
          : undefined
      });
    } catch {
      // Best-effort: no bloquear el cierre local si falla la red
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('psicolau_token');
    }
  } catch {
    // Ignorar errores de acceso restringido a storage
  }

  if (typeof window !== 'undefined' && window.location) {
    window.location.href = '/panel/index.html';
  }
}

// 4. Exposición en window para compatibilidad estricta con HTML legacy (RF-23)
if (typeof window !== 'undefined') {
  // RF-23 Mínimo indispensable
  window.abrirModalAuditoriaPagos = abrirModalAuditoriaPagos;
  window.abrirModalDatosPago = abrirModalDatosPago;
  window.abrirModalCambiarPassword = abrirModalCambiarPassword;
  window.cerrarModalCambiarPassword = cerrarModalCambiarPassword;
  window.abrirModalConfigRecordatorios = abrirModalConfigRecordatorios;
  window.cerrarModalConfigRecordatorios = cerrarModalConfigRecordatorios;
  window.guardarConfigRecordatorios = guardarConfigRecordatorios;
  window.cargarConfigRecordatoriosEnSegundoPlano = cargarConfigRecordatoriosEnSegundoPlano;
  window.obtenerNotasVisiblesCita = obtenerNotasVisiblesCita;
  window.abrirDirectorioExpedientes = abrirDirectorioExpedientes;
  window.abrirExpedientePorCita = abrirExpedientePorCita;
  window.abrirExpedientePorId = abrirExpedientePorId;
  window.toggleNotasSemana = toggleNotasSemana;
  window.logout = logout;

  // Hooks esenciales para la agenda interactiva
  window.abrirModal = abrirModal;
  window.cerrarModal = cerrarModal;
  window.seleccionarTipoRegistro = seleccionarTipoRegistro;
  window.toggleOpcionesRecurrencia = toggleOpcionesRecurrencia;
  window.establecerMontoCortesia = establecerMontoCortesia;
  window.calcularTotalGrupal = calcularTotalGrupal;
  window.editarCita = editarCita;
  window.eliminarCita = eliminarCita;
  window.agendarEnCelda = agendarEnCelda;
  window.abrirZoomSesion = abrirZoomSesion;
  window.toggleCompletarCita = toggleCompletarCita;
  window.toggleCancelarCita = toggleCancelarCita;
  window.toggleReactivarCita = toggleReactivarCita;
  window.cambiarSemana = cambiarSemana;
  window.irHoy = irHoy;
  window.setFiltroDias = setFiltroDias;
  window.imprimirAgenda = imprimirAgenda;
  window.irAFechaDeCita = irAFechaDeCita;
  window.desactivarModoEnfoque = desactivarModoEnfoque;
  window.seleccionarEstadoModal = seleccionarEstadoModal;
  window.renderEasyTable = renderEasyTable;
  window.manejarInputNombrePaciente = manejarInputNombrePaciente;
  window.autoDetectarColorPaciente = autoDetectarColorPaciente;
  window.initSubmitHandler = initSubmitHandler;
  window.procesarSubmitCita = procesarSubmitCita;
}

// Inicializar automáticamente el manejador del formulario de citas y el temporizador de inactividad
function inicializarAgendaModulos() {
  if (typeof document === 'undefined') return;
  initActionBindings(document);
  initSubmitHandler();
  if (typeof localStorage !== 'undefined' && localStorage.getItem('psicolau_token')) {
    iniciarIdleTimer();
    cargarConfigRecordatoriosEnSegundoPlano();
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializarAgendaModulos);
  } else {
    inicializarAgendaModulos();
  }
}

