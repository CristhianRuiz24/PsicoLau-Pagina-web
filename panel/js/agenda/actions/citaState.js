// panel/js/agenda/actions/citaState.js
// Fachada de acciones de citas: series recurrentes, eliminación y re-exportación modular

import { obtenerNotasVisiblesCita } from '../utils/citaNotes.js?v=1.06';
import { cerrarModal } from '../form/modal.js?v=1.06';
import { mostrarToast } from '../../utils/toastManager.js?v=1.06';
import {
  cancelacionesPendientes,
  getCancelacionesPendientes,
  abrirZoomSesion as abrirZoomSesionBase,
  toggleCompletarCita,
  toggleCancelarCita,
  toggleReactivarCita,
  reactivarCita
} from './citaToggleActions.js?v=1.06';
import {
  agendarEnCelda,
  editarCita as editarCitaBase,
  revisarCitaCancelada as revisarCitaCanceladaBase
} from './citaModalActions.js?v=1.06';

export {
  cancelacionesPendientes,
  getCancelacionesPendientes,
  toggleCompletarCita,
  toggleCancelarCita,
  toggleReactivarCita,
  agendarEnCelda,
  reactivarCita
};

export function abrirZoomSesion(citaId, event) {
  return abrirZoomSesionBase(citaId, event, { onEditarCita: editarCita });
}

export function editarCita(id) {
  return editarCitaBase(id, { onEliminar: eliminarCita });
}

export function revisarCitaCancelada(id) {
  return revisarCitaCanceladaBase(id, { onEliminarDefinitivo: eliminarDefinitivamente });
}

export function detectarCitasFuturasEnMemoria(cita) {
  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  if (!cita || !cache.length) return [];

  const fechaCitaTime = new Date(cita.fechaHora).getTime();

  if (cita.serieId) {
    return cache.filter(c =>
      c.serieId === cita.serieId &&
      c.id !== cita.id &&
      new Date(c.fechaHora).getTime() >= fechaCitaTime &&
      c.estado_cita !== 'CANCELADA'
    );
  }

  const textoSerie = `${obtenerNotasVisiblesCita(cita)} ${cita.categoria || ''}`;
  const match = textoSerie.match(/\(Sesión\s+(\d+)\/(\d+)\)/i);
  if (match && cita.pacienteId) {
    const totalSerie = parseInt(match[2], 10);
    const sesionActual = parseInt(match[1], 10);
    if (totalSerie > 1 && sesionActual < totalSerie) {
      const regex = new RegExp(`\\(Sesión\\s+\\d+\\/${totalSerie}\\)`, 'i');
      return cache.filter(c =>
        c.pacienteId === cita.pacienteId &&
        c.id !== cita.id &&
        new Date(c.fechaHora).getTime() >= fechaCitaTime &&
        c.estado_cita !== 'CANCELADA' &&
        regex.test(`${obtenerNotasVisiblesCita(c)} ${c.categoria || ''}`)
      );
    }
  }

  return [];
}

export async function pedirAlcanceSerie(accion = 'EDITAR', totalFuturas = 0, nombrePaciente = '') {
  const modal = document.getElementById('modalAlcanceSerie');
  if (!modal) {
    mostrarToast('No se pudo abrir el diálogo de confirmación.', 'error', 3500);
    return null;
  }

  return new Promise((resolve) => {
    const iconContainer = document.getElementById('modalAlcanceIconContainer');
    const iconEl = document.getElementById('modalAlcanceIcon');
    const titulo = document.getElementById('modalAlcanceTitulo');
    const desc = document.getElementById('modalAlcanceDescripcion');
    const btnSolo = document.getElementById('btnAlcanceSoloEsta');
    const btnSerie = document.getElementById('btnAlcanceEstaYSiguientes');
    const lblSolo = document.getElementById('lblAlcanceSoloEsta');
    const lblSerie = document.getElementById('lblAlcanceEstaYSiguientes');
    const btnCancelar = document.getElementById('btnAlcanceCancelar');

    if (accion === 'ELIMINAR_DEFINITIVO') {
      if (iconContainer) {
        iconContainer.style.background = '#fee2e2';
        iconContainer.style.color = '#dc2626';
      }
      if (iconEl) iconEl.className = 'fa-solid fa-triangle-exclamation';
      if (titulo) titulo.textContent = 'Eliminar Cita Permanentemente';
      if (desc) {
        desc.textContent = nombrePaciente
          ? `¿Deseas eliminar definitivamente la cita de "${nombrePaciente}"? Esta acción borrará el registro de la base de datos y no se podrá recuperar.`
          : '¿Deseas eliminar esta cita de forma definitiva? Esta acción borrará el registro de la base de datos y no se podrá recuperar.';
      }
      if (lblSolo) lblSolo.textContent = 'Sí, eliminar definitivamente';
      if (btnSolo) {
        btnSolo.style.display = 'inline-flex';
        btnSolo.className = 'btn btn-alcance-eliminar-serie';
      }
      if (btnSerie) btnSerie.style.display = 'none';
      if (btnCancelar) btnCancelar.textContent = 'Cancelar';
    } else if (accion === 'ELIMINAR_INDIVIDUAL') {
      if (iconContainer) {
        iconContainer.style.background = '#fee2e2';
        iconContainer.style.color = '#dc2626';
      }
      if (iconEl) iconEl.className = 'fa-solid fa-trash-can';
      if (titulo) titulo.textContent = 'Eliminar Cita';
      if (desc) desc.textContent = nombrePaciente
        ? `¿Confirmas que deseas eliminar la cita de "${nombrePaciente}" de la agenda?`
        : '¿Confirmas que deseas eliminar esta cita de la agenda?';
      if (lblSolo) lblSolo.textContent = 'Sí, eliminar cita';
      if (btnSolo) {
        btnSolo.style.display = 'inline-flex';
        btnSolo.className = 'btn btn-alcance-eliminar-serie';
      }
      if (btnSerie) btnSerie.style.display = 'none';
      if (btnCancelar) btnCancelar.textContent = 'Cancelar';
    } else if (accion === 'ELIMINAR' || accion === 'CANCELAR') {
      if (iconContainer) {
        iconContainer.style.background = '#fee2e2';
        iconContainer.style.color = '#dc2626';
      }
      if (iconEl) iconEl.className = 'fa-solid fa-trash-can';
      if (titulo) titulo.textContent = 'Borrar Cita Recurrente';
      if (desc) desc.textContent = `Esta cita pertenece a una serie con ${totalFuturas} sesión(es) futura(s). ¿Qué deseas borrar?`;
      if (lblSolo) lblSolo.textContent = 'Borrar solo esta cita';
      if (lblSerie) lblSerie.textContent = `Borrar esta y la${totalFuturas === 1 ? '' : 's'} ${totalFuturas} siguiente${totalFuturas === 1 ? '' : 's'}`;
      if (btnSolo) {
        btnSolo.style.display = 'inline-flex';
        btnSolo.className = 'btn btn-alcance-solo';
      }
      if (btnSerie) {
        btnSerie.style.display = 'inline-flex';
        btnSerie.className = 'btn btn-alcance-eliminar-serie';
      }
      if (btnCancelar) btnCancelar.textContent = 'Cancelar';
    } else {
      if (iconContainer) {
        iconContainer.style.background = '#ede9fe';
        iconContainer.style.color = '#7c3aed';
      }
      if (iconEl) iconEl.className = 'fa-solid fa-repeat';
      if (titulo) titulo.textContent = 'Guardar Cambios en Serie';
      if (desc) desc.textContent = `Esta cita pertenece a una serie con ${totalFuturas} sesión(es) futura(s). ¿A cuáles sesiones deseas aplicar los cambios?`;
      if (lblSolo) lblSolo.textContent = 'Solo a esta cita';
      if (lblSerie) lblSerie.textContent = `A esta y las ${totalFuturas} siguientes`;
      if (btnSolo) {
        btnSolo.style.display = 'inline-flex';
        btnSolo.className = 'btn btn-alcance-solo';
      }
      if (btnSerie) {
        btnSerie.style.display = 'inline-flex';
        btnSerie.className = 'btn btn-alcance-serie';
      }
      if (btnCancelar) btnCancelar.textContent = 'Cancelar';
    }

    modal.style.display = 'flex';

    const cleanup = (resultado) => {
      modal.style.display = 'none';
      if (btnSerie) btnSerie.style.display = 'inline-flex';
      if (btnSolo) btnSolo.onclick = null;
      if (btnSerie) btnSerie.onclick = null;
      if (btnCancelar) btnCancelar.onclick = null;
      resolve(resultado);
    };

    if (btnSolo) btnSolo.onclick = () => cleanup('SOLO_ESTA');
    if (btnSerie) btnSerie.onclick = () => cleanup('ESTA_Y_SIGUIENTES');
    if (btnCancelar) btnCancelar.onclick = () => cleanup(null);
  });
}

export async function eliminarCita(id, event) {
  if (event) {
    if (typeof event.stopPropagation === 'function') event.stopPropagation();
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }

  const numId = parseInt(id, 10);
  if (!numId || isNaN(numId)) {
    console.error('ID de cita inválido para eliminar:', id);
    return;
  }

  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === numId);
  const futuras = cita ? detectarCitasFuturasEnMemoria(cita) : [];

  let alcance = 'SOLO_ESTA';
  if (futuras.length > 0) {
    const seleccion = await pedirAlcanceSerie('ELIMINAR', futuras.length);
    if (!seleccion) return;
    alcance = seleccion;
  } else {
    const nombrePaciente = cita?.paciente?.nombre?.replace(/^\[(BLOQUEO|GRUPAL|EVALUACION)\]\s*/i, '').trim() || '';
    const seleccion = await pedirAlcanceSerie('ELIMINAR_INDIVIDUAL', 0, nombrePaciente);
    if (!seleccion) return;
    alcance = seleccion;
  }

  const token = localStorage.getItem('psicolau_token');
  const apiUrl = (typeof window !== 'undefined' && window.API_URL) ? window.API_URL : '/api';
  try {
    const response = await fetch(`${apiUrl}/agenda/citas/${numId}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ alcance })
    });
    const data = await response.json();
    if (data.success) {
      cerrarModal();
      if (typeof window !== 'undefined' && typeof window.initAgenda === 'function') {
        await window.initAgenda();
      }

      const queryActual = (document.getElementById('busquedaInput')?.value || '').trim();
      if (queryActual && typeof window !== 'undefined' && typeof window.filtrarCitasEnTabla === 'function') {
        window.filtrarCitasEnTabla(queryActual);
      }
    } else {
      mostrarToast(data.message || 'Error al eliminar la cita', 'error', 4000);
    }
  } catch (error) {
    console.error('Error al eliminar cita:', error);
    mostrarToast('Error de conexión al intentar eliminar la cita', 'error', 4000);
  }
}

export async function eliminarDefinitivamente(id, event) {
  if (event) {
    if (typeof event.stopPropagation === 'function') event.stopPropagation();
    if (typeof event.preventDefault === 'function') event.preventDefault();
  }

  const numId = parseInt(id, 10);
  if (!numId || isNaN(numId)) return;

  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === numId);
  const nombrePaciente = cita?.paciente?.nombre?.replace(/^\[(BLOQUEO|GRUPAL|EVALUACION)\]\s*/i, '').trim() || '';

  const seleccion = await pedirAlcanceSerie('ELIMINAR_DEFINITIVO', 0, nombrePaciente);
  if (seleccion !== 'SOLO_ESTA') return;

  const token = localStorage.getItem('psicolau_token');
  const apiUrl = (typeof window !== 'undefined' && window.API_URL) ? window.API_URL : '/api';
  try {
    const response = await fetch(`${apiUrl}/agenda/citas/${numId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    const data = await response.json();
    if (data.success) {
      cerrarModal();
      if (typeof window !== 'undefined' && typeof window.initAgenda === 'function') {
        await window.initAgenda();
      }
      const queryActual = (document.getElementById('busquedaInput')?.value || '').trim();
      if (queryActual && typeof window !== 'undefined' && typeof window.filtrarCitasEnTabla === 'function') {
        window.filtrarCitasEnTabla(queryActual);
      }
      mostrarToast('Cita eliminada definitivamente.', 'success', 3500);
    } else {
      mostrarToast(data.message || 'Error al eliminar definitivamente la cita', 'error', 4000);
    }
  } catch (error) {
    console.error('Error al eliminar definitivamente cita:', error);
    mostrarToast('Error de conexión al intentar eliminar definitivamente la cita', 'error', 4000);
  }
}

// Compatibilidad global
if (typeof window !== 'undefined') {
  window.abrirZoomSesion = abrirZoomSesion;
  window.toggleCompletarCita = toggleCompletarCita;
  window.toggleCancelarCita = toggleCancelarCita;
  window.toggleReactivarCita = toggleReactivarCita;
  window.agendarEnCelda = agendarEnCelda;
  window.editarCita = editarCita;
  window.revisarCitaCancelada = revisarCitaCancelada;
  window.reactivarCita = reactivarCita;
  window.detectarCitasFuturasEnMemoria = detectarCitasFuturasEnMemoria;
  window.pedirAlcanceSerie = pedirAlcanceSerie;
  window.eliminarCita = eliminarCita;
  window.eliminarDefinitivamente = eliminarDefinitivamente;
}
