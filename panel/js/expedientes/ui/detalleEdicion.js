// panel/js/expedientes/ui/detalleEdicion.js
// Submódulo hoja de edición in-situ para el detalle de sesión clínica (CSP Spec 030)

import { getAuthHeaders, getApiUrl } from '../utils/api.js?v=1.06';
import { escapeHtmlText, renderListaNotasExpediente } from '../render/notasList.js?v=1.06';
import { getPacienteActivoExpediente, getNotasCacheExpediente } from '../paciente.js?v=1.06';

const CAMPOS_EDICION_INSITU = [
  { key: 'estadoActual', label: '1. Estado Actual / Motivo de Consulta:', icon: 'fa-heart-pulse', color: '#ec4899', rows: 4, placeholder: 'Síntomas, afecto, regulación emocional...' },
  { key: 'insightPaciente', label: '2. Insight del Paciente:', icon: 'fa-lightbulb', color: '#b45309', rows: 4, placeholder: 'Comprensión, tomas de conciencia del paciente...' },
  { key: 'eventoPrincipal', label: '3. Evento Principal / Relevante:', icon: 'fa-star', color: '#c2410c', rows: 4, placeholder: 'Lo más relevante ocurrido en la semana o sesión...' },
  { key: 'intervenciones', label: '4. Intervenciones Clínicas Realizadas:', icon: 'fa-hand-holding-medical', color: '#0284c7', rows: 4, placeholder: 'Técnicas aplicadas, psicoeducación, reestructuración...' },
  { key: 'formulacionClinica', label: '5. Formulación Clínica en Evolución:', icon: 'fa-brain', color: '#7c3aed', rows: 4, placeholder: 'Hipótesis de trabajo, patrones identificados...' },
  { key: 'tareasAsignadas', label: '6. Tareas y Acuerdos Asignados:', icon: 'fa-list-check', color: '#15803d', rows: 4, placeholder: 'Ejercicios entre sesiones, registros, compromisos...' },
  { key: 'pendientesProximaSesion', label: '7. Pendientes para Próxima Sesión:', icon: 'fa-clipboard-question', color: '#9a3412', rows: 3, placeholder: 'Puntos a retomar o evaluar en la siguiente cita...', fullWidth: true }
];

function resolverContextoDetalle(ctx = {}) {
  const getNotaActivaId = typeof ctx.getNotaActivaId === 'function'
    ? ctx.getNotaActivaId
    : () => (typeof window !== 'undefined' ? window.notaActivaDetalleId : null);

  const setModoEdicion = typeof ctx.setModoEdicion === 'function'
    ? ctx.setModoEdicion
    : (val) => {
        if (typeof window !== 'undefined') window.esModoEdicionDetalle = Boolean(val);
      };

  const onAbrirDetalle = typeof ctx.onAbrirDetalle === 'function'
    ? ctx.onAbrirDetalle
    : (notaId) => {
        if (typeof window !== 'undefined' && typeof window.abrirDetalleSesion === 'function') {
          return window.abrirDetalleSesion(notaId);
        }
        return undefined;
      };

  return { getNotaActivaId, setModoEdicion, onAbrirDetalle };
}

export function actualizarBotonesBarraDetalle(modoEdicion) {
  const container = document.getElementById('detalleSesionAccionesTop');
  if (!container) return;

  if (modoEdicion) {
    container.innerHTML = `
      <button type="button" class="btn" style="width: auto; padding: 0.55rem 1.1rem; font-size: 0.86rem; background: var(--turquesa); color: white; font-weight: 700;" data-action="guardar-edicion-detalle-submit" id="btnGuardarDetalleInSitu">
        <i class="fa-solid fa-floppy-disk" style="margin-right: 4px;"></i> Guardar Cambios
      </button>
      <button type="button" class="btn" style="width: auto; padding: 0.55rem 0.95rem; font-size: 0.86rem; background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1;" data-action="cancelar-edicion-detalle">
        <i class="fa-solid fa-xmark" style="margin-right: 4px;"></i> Cancelar
      </button>
      <button type="button" class="btn" style="width: auto; padding: 0.55rem 0.85rem; font-size: 0.85rem; background: #f8fafc; color: #475569; border: 1px solid #cbd5e1;" data-action="toggle-agrandar-detalle-sesion" title="Agrandar o reducir tamaño">
        <i class="fa-solid fa-expand" id="iconAgrandarDetalle"></i>
      </button>
    `;
  } else {
    container.innerHTML = `
      <button type="button" class="btn" style="width: auto; padding: 0.55rem 0.95rem; font-size: 0.85rem; background: #0284c7; color: white;" data-action="imprimir-nota-actual-detalle" title="Imprimir o guardar en PDF únicamente esta sesión">
        <i class="fa-solid fa-file-pdf" style="margin-right: 4px;"></i> Imprimir PDF
      </button>
      <button type="button" class="btn" style="width: auto; padding: 0.55rem 0.95rem; font-size: 0.85rem; background: #475569; color: white;" data-action="descargar-nota-actual-txt" title="Descargar nota en archivo de texto (.txt)">
        <i class="fa-solid fa-file-lines" style="margin-right: 4px;"></i> Guardar .txt
      </button>
      <button type="button" class="btn" style="width: auto; padding: 0.55rem 0.95rem; font-size: 0.85rem; background: #f8fafc; color: var(--texto-oscuro); border: 1px solid #cbd5e1;" data-action="editar-nota-desde-detalle" title="Editar nota clínica en esta misma vista">
        <i class="fa-solid fa-pen-to-square" style="color: var(--turquesa); margin-right: 4px;"></i> Editar
      </button>
      <button type="button" class="btn" style="width: auto; padding: 0.55rem 0.85rem; font-size: 0.85rem; background: #f8fafc; color: #475569; border: 1px solid #cbd5e1;" data-action="toggle-agrandar-detalle-sesion" title="Agrandar o reducir tamaño">
        <i class="fa-solid fa-expand" id="iconAgrandarDetalle"></i>
      </button>
      <button type="button" class="btn-close-modal" data-action="cerrar-detalle-sesion" title="Cerrar vista">&times;</button>
    `;
  }
}

export function editarNotaDesdeDetalle(ctx = {}) {
  const { getNotaActivaId, setModoEdicion } = resolverContextoDetalle(ctx);
  const notaActivaId = getNotaActivaId();
  const notas = getNotasCacheExpediente();
  if (!notaActivaId || !notas) return;

  const nota = notas.find((n) => n.id === notaActivaId);
  if (!nota) return;

  setModoEdicion(true);
  actualizarBotonesBarraDetalle(true);

  const contenido = document.getElementById('detalleSesionContenido');
  const d = new Date(nota.fechaSesion);
  const fechaIso = d.toISOString().split('T')[0];

  const textareasHtml = CAMPOS_EDICION_INSITU.map((campo) => `
    <div${campo.fullWidth ? ' style="grid-column: 1 / -1;"' : ''}>
      <label style="display: block; font-size: 0.82rem; font-weight: 700; color: ${campo.color}; margin-bottom: 0.3rem;">
        <i class="fa-solid ${campo.icon}"></i> ${campo.label}
      </label>
      <textarea id="insitu_${campo.key}" rows="${campo.rows}" placeholder="${campo.placeholder}" style="width: 100%; padding: 0.65rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.9rem; resize: vertical; font-family: inherit;">${escapeHtmlText(nota[campo.key] || '')}</textarea>
    </div>
  `).join('');

  const html = `
    <form id="formEdicionInSituDetalle" data-submit-action="guardar-edicion-detalle" style="display: flex; flex-direction: column; gap: 1rem; padding: 0.5rem 0;">
      <div style="display: grid; grid-template-columns: 1fr 2fr; gap: 1rem;">
        <div>
          <label style="display: block; font-size: 0.82rem; font-weight: 700; color: #334155; margin-bottom: 0.3rem;">
            <i class="fa-regular fa-calendar" style="color: var(--turquesa);"></i> Fecha de la Sesión:
          </label>
          <input type="date" id="insitu_fechaSesion" value="${fechaIso}" required style="width: 100%; padding: 0.65rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.95rem; background: #f8fafc;">
        </div>
        <div>
          <label style="display: block; font-size: 0.82rem; font-weight: 700; color: #334155; margin-bottom: 0.3rem;">
            <i class="fa-solid fa-quote-left" style="color: var(--turquesa);"></i> Resumen Breve / Título Clínico:
          </label>
          <input type="text" id="insitu_resumenBreve" value="${escapeHtmlText(nota.resumenBreve || '')}" placeholder="Resumen clave de la sesión..." style="width: 100%; padding: 0.65rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.95rem;">
        </div>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 1rem;">
        ${textareasHtml}
      </div>

      <div style="display: flex; justify-content: flex-end; gap: 0.6rem; padding-top: 1rem; border-top: 1px solid #e2e8f0; margin-top: 0.5rem;">
        <button type="button" class="btn" style="background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; width: auto; padding: 0.6rem 1.2rem;" data-action="cancelar-edicion-detalle">Cancelar</button>
        <button type="submit" class="btn" style="background: var(--turquesa); color: white; width: auto; padding: 0.6rem 1.6rem; font-weight: 700;" id="btnGuardarDetalleInSituSubmit">
          <i class="fa-solid fa-floppy-disk" style="margin-right: 4px;"></i> Guardar Cambios
        </button>
      </div>
    </form>
  `;

  if (contenido) {
    contenido.innerHTML = html;
    contenido.scrollTop = 0;
  }
}

export async function guardarEdicionInSituDetalle(event, ctx = {}) {
  if (event) event.preventDefault();
  const { getNotaActivaId, onAbrirDetalle } = resolverContextoDetalle(ctx);
  const notaActivaId = getNotaActivaId();
  const paciente = getPacienteActivoExpediente();
  const notas = getNotasCacheExpediente();
  if (!notaActivaId || !paciente) return;

  const btnSubmit = document.getElementById('btnGuardarDetalleInSituSubmit') || document.getElementById('btnGuardarDetalleInSitu');
  const txtOriginal = btnSubmit ? btnSubmit.innerHTML : '';
  if (btnSubmit) {
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
  }

  const payload = {
    fechaSesion: document.getElementById('insitu_fechaSesion').value,
    resumenBreve: (document.getElementById('insitu_resumenBreve')?.value || '').trim(),
    estadoActual: (document.getElementById('insitu_estadoActual')?.value || '').trim(),
    insightPaciente: (document.getElementById('insitu_insightPaciente')?.value || '').trim(),
    eventoPrincipal: (document.getElementById('insitu_eventoPrincipal')?.value || '').trim(),
    intervenciones: (document.getElementById('insitu_intervenciones')?.value || '').trim(),
    formulacionClinica: (document.getElementById('insitu_formulacionClinica')?.value || '').trim(),
    tareasAsignadas: (document.getElementById('insitu_tareasAsignadas')?.value || '').trim(),
    pendientesProximaSesion: (document.getElementById('insitu_pendientesProximaSesion')?.value || '').trim()
  };

  try {
    const res = await fetch(`${getApiUrl()}/expediente/${notaActivaId}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (data.success) {
      const index = notas.findIndex((n) => n.id === notaActivaId);
      if (index !== -1) {
        notas[index] = data.data;
      }
      renderListaNotasExpediente(notas);
      onAbrirDetalle(notaActivaId);
    } else {
      alert(data.message || 'Error al guardar la nota clínica');
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = txtOriginal;
      }
    }
  } catch (error) {
    console.error('Error al guardar edición in situ:', error);
    alert('Error de conexión al guardar nota clínica');
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = txtOriginal;
    }
  }
}

export function cancelarEdicionInSituDetalle(ctx = {}) {
  const { getNotaActivaId, onAbrirDetalle } = resolverContextoDetalle(ctx);
  const notaActivaId = getNotaActivaId();
  if (notaActivaId) {
    onAbrirDetalle(notaActivaId);
  }
}
