// panel/js/agenda/actions/citaModalActions.js
// Submódulo de apertura, edición y revisión de citas en el modal de agenda

import { renderSwatches } from '../utils/colors.js?v=1.06';
import { parsearTelefono } from '../utils/phone.js?v=1.06';
import { obtenerNotasVisiblesCita } from '../utils/citaNotes.js?v=1.06';
import { abrirModal, mostrarModalDirecto, seleccionarTipoRegistro, seleccionarEstadoModal, setModoFormulario } from '../form/modal.js?v=1.06';
import { actualizarDatalistPacientes } from '../form/autocomplete.js?v=1.06';
import { asegurarModal } from '../utils/modalLoader.js?v=1.06';
import { reactivarCita } from './citaToggleActions.js?v=1.06';

function obtenerTarifaBaseConsulta() {
  return (typeof window !== 'undefined' && typeof window.getTarifaBaseConsulta === 'function')
    ? window.getTarifaBaseConsulta()
    : 500;
}

export async function agendarEnCelda(fecha, hora) {
  await abrirModal(fecha, hora);
  const fechaInput = document.getElementById('nc_fecha');
  const horaInput = document.getElementById('nc_hora');
  if (fechaInput && fecha) fechaInput.value = fecha;
  if (horaInput && hora) horaInput.value = hora;
}

export async function editarCita(id, callbacks = {}) {
  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === id);
  if (!cita) return;

  await asegurarModal('modalNuevaCita', '/panel/partials/modals/modal-nueva-cita.html');

  actualizarDatalistPacientes();
  setModoFormulario('EDITABLE');

  const idInput = document.getElementById('nc_id');
  if (idInput) idInput.value = cita.id;

  const esBloqueo = (cita.categoria && cita.categoria.startsWith('[BLOQUEO]')) || (cita.paciente && cita.paciente.nombre && cita.paciente.nombre.startsWith('[BLOQUEO]'));
  const esGrupal = (cita.categoria && cita.categoria.startsWith('[GRUPAL]')) || (cita.paciente && cita.paciente.nombre && cita.paciente.nombre.startsWith('[GRUPAL]'));
  const esEvaluacion = (cita.categoria && cita.categoria.startsWith('[EVALUACION]')) || (cita.paciente && cita.paciente.nombre && cita.paciente.nombre.startsWith('[EVALUACION]'));

  const titulo = document.getElementById('modalTitulo');
  if (titulo) {
    if (esGrupal) {
      titulo.innerHTML = '<i class="fa-solid fa-pen-to-square" style="color: #8b5cf6;"></i> <span>Editar Sesión Grupal</span>';
    } else if (esBloqueo) {
      titulo.innerHTML = '<i class="fa-solid fa-pen-to-square" style="color: #ef4444;"></i> <span>Editar Bloqueo</span>';
    } else if (esEvaluacion) {
      titulo.innerHTML = '<i class="fa-solid fa-pen-to-square" style="color: #6366f1;"></i> <span>Editar Evaluación</span>';
    } else {
      titulo.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> <span>Editar Cita</span>';
    }
  }

  const subtitulo = document.getElementById('modalSubtitulo');
  if (subtitulo) {
    let badgeTipoHtml = '';
    if (esGrupal) {
      badgeTipoHtml = '<span class="badge-tipo-info info-grupal"><i class="fa-solid fa-people-group"></i> Terapia Grupal</span>';
    } else if (esBloqueo) {
      badgeTipoHtml = '<span class="badge-tipo-info info-bloqueo"><i class="fa-solid fa-ban"></i> Bloqueo de Horario</span>';
    } else if (esEvaluacion) {
      badgeTipoHtml = '<span class="badge-tipo-info info-evaluacion"><i class="fa-solid fa-brain"></i> Evaluación</span>';
    } else {
      badgeTipoHtml = '<span class="badge-tipo-info info-cita"><i class="fa-solid fa-user-doctor"></i> Cita Individual</span>';
    }

    let badgeSerieHtml = '';
    if (cita.serieId && cache.length) {
      const citasSerie = cache
        .filter(c => c.serieId === cita.serieId && c.estado_cita !== 'CANCELADA')
        .sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora));

      if (citasSerie.length > 1) {
        const pos = citasSerie.findIndex(c => c.id === cita.id);
        const sesionNum = pos >= 0 ? pos + 1 : 1;
        badgeSerieHtml = `<span id="badgeSerieRecurrente" class="badge-tipo-info info-serie" title="Cita vinculada a una serie recurrente"><i class="fa-solid fa-repeat"></i> Serie recurrente (Sesión ${sesionNum} de ${citasSerie.length})</span>`;
      } else {
        badgeSerieHtml = `<span id="badgeSerieRecurrente" class="badge-tipo-info info-serie" title="Cita vinculada a una serie recurrente"><i class="fa-solid fa-repeat"></i> Serie recurrente</span>`;
      }
    } else {
      const textoSerie = `${obtenerNotasVisiblesCita(cita)} ${cita.categoria || ''}`;
      const matchSesion = textoSerie.match(/\(Sesión\s+(\d+)\/(\d+)\)/i);
      if (matchSesion) {
        badgeSerieHtml = `<span id="badgeSerieRecurrente" class="badge-tipo-info info-serie" title="Cita vinculada a una serie recurrente"><i class="fa-solid fa-repeat"></i> Serie recurrente (Sesión ${matchSesion[1]} de ${matchSesion[2]})</span>`;
      }
    }

    subtitulo.innerHTML = `<div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center;">${badgeTipoHtml}${badgeSerieHtml}</div>`;
    subtitulo.style.display = 'block';
  }

  const footer = document.getElementById('modalFooterActions');
  if (footer) {
    footer.innerHTML = `
      <button type="submit" id="btnGuardarModal" class="btn" style="flex: 1.5;"><i class="fa-solid fa-check" style="margin-right: 4px;"></i> Guardar Cambios</button>
      <button type="button" id="btnCancelarModal" class="btn" style="flex: 1; background: var(--gris-calido);" data-action="cerrar-modal-cita">Cancelar</button>
    `;
  }

  if (esBloqueo) {
    seleccionarTipoRegistro('BLOQUEO');
  } else if (esGrupal) {
    seleccionarTipoRegistro('GRUPAL');
  } else if (esEvaluacion) {
    seleccionarTipoRegistro('EVALUACION');
  } else {
    seleccionarTipoRegistro('CITA');
  }

  const tabs = document.getElementById('seccionTabsTipo');
  if (tabs) tabs.style.display = 'none';

  const seccionRec = document.getElementById('seccionRecurrencia');
  if (seccionRec) seccionRec.style.display = 'none';

  const seccionEstado = document.getElementById('seccionEstadoCita');
  if (seccionEstado) {
    seccionEstado.style.display = (!esBloqueo) ? 'block' : 'none';
  }
  seleccionarEstadoModal(cita.estado_cita || 'PENDIENTE');

  const nombreLimpio = cita.paciente?.nombre ? cita.paciente.nombre.replace(/^\[(BLOQUEO|GRUPAL|EVALUACION)\]\s*/i, '').trim() : '';
  const inputNombre = document.getElementById('nc_nombre');
  if (inputNombre) inputNombre.value = nombreLimpio;

  const emailEl = document.getElementById('nc_email');
  if (emailEl) {
    emailEl.value = cita.paciente?.email && !cita.paciente.email.startsWith('sin-email-') && !cita.paciente.email.startsWith('grupal-') ? cita.paciente.email : '';
  }

  const parsedTel = parsearTelefono(cita.paciente?.telefono);
  const prefijoEl = document.getElementById('nc_prefijo');
  if (prefijoEl) prefijoEl.value = parsedTel.prefijo;
  const telEl = document.getElementById('nc_telefono');
  if (telEl) telEl.value = parsedTel.numero;

  const zoomEl = document.getElementById('nc_enlace_zoom');
  if (zoomEl) {
    zoomEl.value = (cita.paciente && cita.paciente.enlaceZoom) ? cita.paciente.enlaceZoom : '';
  }

  const montoEl = document.getElementById('nc_monto');
  if (montoEl) {
    montoEl.value = (cita.monto !== undefined && cita.monto !== null)
      ? cita.monto
      : (cita.paciente && cita.paciente.tarifaDefecto !== null && cita.paciente.tarifaDefecto !== undefined ? cita.paciente.tarifaDefecto : (esEvaluacion ? 4000 : obtenerTarifaBaseConsulta()));
  }

  const badge = document.getElementById('badgePacienteDetectado');
  if (badge) {
    badge.style.display = (!esBloqueo && !esGrupal) ? 'inline-flex' : 'none';
  }

  const notasLimpias = obtenerNotasVisiblesCita(cita)
    .replace(/\(Sesión\s+\d+\/\d+\)/i, '')
    .replace(/·\s*$/, '')
    .trim();
  const notasEl = document.getElementById('nc_notas');
  if (notasEl) notasEl.value = notasLimpias;

  const colorCita = cita.color || (esBloqueo ? '#94a3b8' : (esGrupal ? '#8b5cf6' : (esEvaluacion ? '#6366f1' : '#3EB8CC')));
  const colorInput = document.getElementById('nc_color');
  if (colorInput) colorInput.value = colorCita;
  renderSwatches(colorCita);

  if (cita.fechaHora) {
    const d = new Date(cita.fechaHora);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const minRaw = d.getMinutes();
    const min = minRaw >= 30 ? '30' : '00';

    const fechaEl = document.getElementById('nc_fecha');
    if (fechaEl) fechaEl.value = `${yyyy}-${mm}-${dd}`;
    const horaSelect = document.getElementById('nc_hora');
    if (horaSelect) {
      horaSelect.value = `${hh}:${min}`;
      if (!horaSelect.value) {
        horaSelect.value = '07:00';
      }
    }
  }

  const editExtra = document.getElementById('editExtraActions');
  if (editExtra) {
    editExtra.style.display = 'block';
    editExtra.innerHTML = `
      <button type="button" id="btnEliminarModal" data-action="eliminar-cita-modal" style="background: none; border: none; color: #dc2626; font-size: 0.88rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;">
        <i class="fa-solid fa-trash-can"></i> Eliminar esta cita
      </button>
    `;
    const btnEliminar = document.getElementById('btnEliminarModal');
    if (btnEliminar) {
      btnEliminar.onclick = (e) => (callbacks.onEliminar || (typeof window !== 'undefined' ? window.eliminarCita : null))?.(cita.id, e);
    }
  }

  await mostrarModalDirecto();
}

export async function revisarCitaCancelada(id, callbacks = {}) {
  const cache = (typeof window !== 'undefined' && Array.isArray(window.citasCache)) ? window.citasCache : [];
  const cita = cache.find(c => c.id === id);
  if (!cita) return;

  await asegurarModal('modalNuevaCita', '/panel/partials/modals/modal-nueva-cita.html');

  const panel = document.getElementById('panelResultadosBusqueda');
  if (panel) panel.style.display = 'none';

  const form = document.getElementById('formNuevaCita');
  if (form) form.reset();

  setModoFormulario('READONLY_CANCELADA');

  const idInput = document.getElementById('nc_id');
  if (idInput) idInput.value = cita.id;

  const titulo = document.getElementById('modalTitulo');
  if (titulo) {
    titulo.innerHTML = `
      <i class="fa-solid fa-file-circle-xmark" style="color: #ef4444;"></i>
      <span>Detalle de Cita</span>
    `;
  }

  const subtitulo = document.getElementById('modalSubtitulo');
  if (subtitulo) {
    subtitulo.innerHTML = `
      <span style="font-size: 0.72rem; padding: 2px 8px; border-radius: 4px; background: #fee2e2; color: #b91c1c; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;">
        <i class="fa-solid fa-ban"></i> Cancelada / Borrada
      </span>
    `;
    subtitulo.style.display = 'inline-block';
  }

  const nombreEl = document.getElementById('nc_nombre');
  if (nombreEl) nombreEl.value = cita.paciente?.nombre?.replace('[BLOQUEO]', '').trim() || '';

  const emailEl = document.getElementById('nc_email');
  if (emailEl) emailEl.value = cita.paciente?.email && !cita.paciente.email.startsWith('sin-email-') ? cita.paciente.email : '';

  const parsedTel = parsearTelefono(cita.paciente?.telefono);
  const prefijoEl = document.getElementById('nc_prefijo');
  if (prefijoEl) prefijoEl.value = parsedTel.prefijo;
  const telEl = document.getElementById('nc_telefono');
  if (telEl) telEl.value = parsedTel.numero;

  const zoomEl = document.getElementById('nc_enlace_zoom');
  if (zoomEl) {
    zoomEl.value = (cita.paciente && cita.paciente.enlaceZoom) ? cita.paciente.enlaceZoom : '';
  }

  const notasEl = document.getElementById('nc_notas');
  if (notasEl) notasEl.value = obtenerNotasVisiblesCita(cita);

  if (cita.fechaHora) {
    const d = new Date(cita.fechaHora);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const minRaw = d.getMinutes();
    const min = minRaw >= 30 ? '30' : '00';

    const fechaEl = document.getElementById('nc_fecha');
    if (fechaEl) fechaEl.value = `${yyyy}-${mm}-${dd}`;
    const horaSelect = document.getElementById('nc_hora');
    if (horaSelect) {
      horaSelect.value = `${hh}:${min}`;
      if (!horaSelect.value) {
        horaSelect.value = '07:00';
      }
    }
  }

  const editExtra = document.getElementById('editExtraActions');
  if (editExtra) {
    editExtra.style.display = 'block';
    editExtra.innerHTML = `
      <div style="text-align: right; margin-bottom: 0.6rem;">
        <button type="button" id="btnEliminarDefinitivoModal" style="background: none; border: none; color: #dc2626; font-size: 0.84rem; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; padding: 4px 6px; border-radius: 4px;">
          <i class="fa-solid fa-trash-can"></i> Borrar definitivamente de la base de datos
        </button>
      </div>
    `;
    const btnDelDef = document.getElementById('btnEliminarDefinitivoModal');
    if (btnDelDef) {
      btnDelDef.onclick = () => (callbacks.onEliminarDefinitivo || (typeof window !== 'undefined' ? window.eliminarDefinitivamente : null))?.(cita.id);
    }
  }

  const footer = document.getElementById('modalFooterActions');
  if (footer) {
    footer.innerHTML = `
      <button type="button" id="btnReactivarModal" class="btn" style="flex: 1.5; background: #16a34a;">
        <i class="fa-solid fa-rotate-left" style="margin-right: 4px;"></i> Reactivar en Agenda
      </button>
      <button type="button" class="btn" style="flex: 1; background: var(--gris-calido);" data-action="cerrar-modal-cita">Cerrar</button>
    `;
    const btnReact = document.getElementById('btnReactivarModal');
    if (btnReact) {
      btnReact.onclick = () => reactivarCita(cita.id);
    }
  }

  await mostrarModalDirecto();
}
