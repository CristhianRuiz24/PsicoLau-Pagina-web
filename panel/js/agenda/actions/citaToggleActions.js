// panel/js/agenda/actions/citaToggleActions.js
// Submódulo hoja de acciones de estado de citas (completar, cancelar diferido, reactivar y Zoom)

import { renderEasyTable } from '../render/weeklyTable.js?v=1.06';
import { cerrarModal } from '../form/modal.js?v=1.06';
import { mostrarToast } from '../../utils/toastManager.js?v=1.06';

export const cancelacionesPendientes = new Map();

export function getCancelacionesPendientes() {
  return cancelacionesPendientes;
}

export function abrirZoomSesion(citaId, event, callbacks = {}) {
  if (event) event.stopPropagation();
  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === citaId);
  if (!cita) return;

  const link = cita.paciente && cita.paciente.enlaceZoom ? cita.paciente.enlaceZoom.trim() : null;
  if (link) {
    let urlFinal = link;
    if (!urlFinal.startsWith('http://') && !urlFinal.startsWith('https://')) {
      urlFinal = `https://${urlFinal}`;
    }
    window.open(urlFinal, '_blank');
  } else {
    alert(`El paciente "${cita.paciente?.nombre || 'Paciente'}" aún no tiene configurado su enlace de Zoom.\n\nA continuación se abrirá el formulario para que puedas pegarlo en un segundo.`);
    const onEditar = callbacks.onEditarCita || (typeof window !== 'undefined' ? window.editarCita : null);
    if (typeof onEditar === 'function') onEditar(cita.id);
    setTimeout(() => {
      const zoomInput = document.getElementById('nc_enlace_zoom');
      if (zoomInput) zoomInput.focus();
    }, 150);
  }
}

export async function toggleCompletarCita(id, e) {
  if (e) e.stopPropagation();
  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === id);
  if (!cita) return;

  const esActualmenteHecha = cita.estado_cita === 'REALIZADA' || cita.estado_cita === 'CONFIRMADA';
  const nuevoEstado = esActualmenteHecha ? 'PENDIENTE' : 'REALIZADA';
  const esMarcarComoHecha = nuevoEstado === 'REALIZADA';

  if (esMarcarComoHecha) {
    if (typeof window !== 'undefined' && typeof window.reproducirSonidoCompletada === 'function') {
      window.reproducirSonidoCompletada();
    }
    const blockEl = document.getElementById(`cita-block-${id}`);
    if (blockEl) {
      blockEl.classList.remove('anim-pop-complete');
      void blockEl.offsetWidth;
      blockEl.classList.add('anim-pop-complete');
    }
  }

  const token = localStorage.getItem('psicolau_token');
  const apiUrl = (typeof window !== 'undefined' && window.API_URL) ? window.API_URL : '/api';
  try {
    const res = await fetch(`${apiUrl}/agenda/citas/${id}/estado`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ estado_cita: nuevoEstado })
    });
    const data = await res.json();
    if (data.success) {
      cita.estado_cita = nuevoEstado;
      renderEasyTable();

      if (esMarcarComoHecha) {
        setTimeout(() => {
          const newBlock = document.getElementById(`cita-block-${id}`);
          if (newBlock) {
            newBlock.classList.add('anim-pop-complete');
          }
        }, 30);
      }
    }
  } catch (error) {
    console.error('Error al actualizar estado:', error);
  }
}

export async function toggleCancelarCita(id, e) {
  if (e) e.stopPropagation();
  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === id);
  if (!cita) return;

  if (typeof window !== 'undefined' && typeof window.reproducirSonidoPop === 'function') {
    window.reproducirSonidoPop();
  }

  let estadoPrevio = cita.estado_cita || 'PENDIENTE';
  if (cancelacionesPendientes.has(id)) {
    const entradaPrevia = cancelacionesPendientes.get(id);
    clearTimeout(entradaPrevia.timerId);
    cancelacionesPendientes.delete(id);
    if (entradaPrevia.estadoPrevio) {
      estadoPrevio = entradaPrevia.estadoPrevio;
    }
  }

  cita.estado_cita = 'CANCELADA';
  renderEasyTable();

  const timerId = setTimeout(async () => {
    cancelacionesPendientes.delete(id);
    const token = (typeof localStorage !== 'undefined') ? localStorage.getItem('psicolau_token') : null;
    const apiUrl = (typeof window !== 'undefined' && window.API_URL) ? window.API_URL : '/api';
    try {
      const res = await fetch(`${apiUrl}/agenda/citas/${id}/estado`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ estado_cita: 'CANCELADA' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        cita.estado_cita = estadoPrevio;
        renderEasyTable();
        if (typeof window !== 'undefined' && typeof window.initAgenda === 'function') {
          await window.initAgenda();
        }
        mostrarToast(data.message || 'Error al marcar cita como cancelada', 'error', 4000);
      }
    } catch (error) {
      console.error('Error al cancelar cita:', error);
      cita.estado_cita = estadoPrevio;
      renderEasyTable();
      if (typeof window !== 'undefined' && typeof window.initAgenda === 'function') {
        await window.initAgenda();
      }
      mostrarToast('Error de conexión al cancelar la cita.', 'error', 4000);
    }
  }, 5000);

  cancelacionesPendientes.set(id, { timerId, estadoPrevio });

  const nombreCorto = cita.paciente?.nombre
    ? cita.paciente.nombre.replace(/^\[(BLOQUEO|GRUPAL|EVALUACION)\]\s*/i, '').trim()
    : 'la cita';

  mostrarToast(
    `Cita de ${nombreCorto} marcada como cancelada.`,
    'warning',
    5000,
    {
      texto: 'Deshacer',
      icono: 'fa-solid fa-rotate-left',
      callback: () => {
        clearTimeout(timerId);
        cancelacionesPendientes.delete(id);
        cita.estado_cita = estadoPrevio;
        renderEasyTable();
        mostrarToast('Cancelación revertida.', 'info', 2500);
      }
    }
  );
}

export async function toggleReactivarCita(id, e) {
  if (e) e.stopPropagation();
  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === id);
  if (!cita) return;

  if (cancelacionesPendientes.has(id)) {
    const entradaPrevia = cancelacionesPendientes.get(id);
    clearTimeout(entradaPrevia.timerId);
    cancelacionesPendientes.delete(id);
  }

  if (typeof window !== 'undefined' && typeof window.reproducirSonidoPop === 'function') {
    window.reproducirSonidoPop();
  }

  cita.estado_cita = 'PENDIENTE';
  renderEasyTable();

  const token = localStorage.getItem('psicolau_token');
  const apiUrl = (typeof window !== 'undefined' && window.API_URL) ? window.API_URL : '/api';
  try {
    const res = await fetch(`${apiUrl}/agenda/citas/${id}/estado`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ estado_cita: 'PENDIENTE' })
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'Error al reactivar cita');
      if (typeof window !== 'undefined' && typeof window.initAgenda === 'function') {
        await window.initAgenda();
      }
    }
  } catch (error) {
    console.error('Error al reactivar cita:', error);
    if (typeof window !== 'undefined' && typeof window.initAgenda === 'function') {
      await window.initAgenda();
    }
  }
}

export async function reactivarCita(id) {
  const token = localStorage.getItem('psicolau_token');
  const apiUrl = (typeof window !== 'undefined' && window.API_URL) ? window.API_URL : '/api';
  try {
    const res = await fetch(`${apiUrl}/agenda/citas/${id}/estado`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ estado_cita: 'PENDIENTE' })
    });
    const data = await res.json();
    if (data.success) {
      cerrarModal();
      if (typeof window !== 'undefined' && typeof window.initAgenda === 'function') {
        await window.initAgenda();
      }
      const queryActual = (document.getElementById('busquedaInput')?.value || '').trim();
      if (queryActual && typeof window !== 'undefined' && typeof window.filtrarCitasEnTabla === 'function') {
        window.filtrarCitasEnTabla(queryActual);
      }
      alert('✅ Cita reactivada con éxito en la agenda activa.');
    } else {
      alert(data.message || 'Error al reactivar la cita');
    }
  } catch (err) {
    alert('Error de conexión al reactivar la cita');
  }
}
