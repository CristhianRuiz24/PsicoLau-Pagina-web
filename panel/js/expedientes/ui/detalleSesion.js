// panel/js/expedientes/ui/detalleSesion.js
// RF-14 / Spec 031 RF-2: Fachada orquestadora de detalle de sesión clínica, impresión CSP y descarga .txt

import { escapeHtmlText } from '../render/notasList.js?v=1.06';
import { getPacienteActivoExpediente, getNotasCacheExpediente } from '../paciente.js?v=1.06';
import { asegurarModal } from '../../agenda/utils/modalLoader.js?v=1.06';
import {
  generarHtmlNotaIndividualImprimible,
  construirContenidoNotaTxt,
  construirNombreArchivoNotaTxt
} from './detalleExport.js?v=1.06';
import {
  actualizarBotonesBarraDetalle,
  editarNotaDesdeDetalle as editarNotaDesdeDetalleImpl,
  guardarEdicionInSituDetalle as guardarEdicionInSituDetalleImpl,
  cancelarEdicionInSituDetalle as cancelarEdicionInSituDetalleImpl
} from './detalleEdicion.js?v=1.06';

let notaActivaDetalleId = null;
let esDetalleMaximizado = false;
let esModoEdicionDetalle = false;

const CAMPOS_VISTA_DETALLE = [
  { key: 'estadoActual', label: '1. Estado Actual / Motivo de Consulta', icon: 'fa-heart-pulse', color: '#ec4899', bg: '#fdf2f8' },
  { key: 'insightPaciente', label: '2. Insight del Paciente', icon: 'fa-lightbulb', color: '#eab308', bg: '#fefce8' },
  { key: 'eventoPrincipal', label: '3. Evento Principal / Relevante', icon: 'fa-star', color: '#f97316', bg: '#fff7ed' },
  { key: 'intervenciones', label: '4. Intervenciones Clínicas Realizadas', icon: 'fa-hand-holding-medical', color: '#0284c7', bg: '#f0f9ff' },
  { key: 'formulacionClinica', label: '5. Formulación Clínica en Evolución', icon: 'fa-brain', color: '#8b5cf6', bg: '#f5f3ff' },
  { key: 'tareasAsignadas', label: '6. Tareas y Acuerdos Asignados', icon: 'fa-list-check', color: '#10b981', bg: '#ecfdf5' },
  { key: 'pendientesProximaSesion', label: '7. Pendientes para Próxima Sesión', icon: 'fa-clipboard-question', color: '#ea580c', bg: '#fff7ed' }
];

function crearContextoEdicion() {
  return {
    getNotaActivaId: () => notaActivaDetalleId,
    setModoEdicion: (val) => {
      esModoEdicionDetalle = Boolean(val);
    },
    onAbrirDetalle: abrirDetalleSesion
  };
}

export async function abrirDetalleSesion(notaId) {
  const notas = getNotasCacheExpediente();
  const paciente = getPacienteActivoExpediente();
  if (!notas || !paciente) return;

  const nota = notas.find((n) => n.id === notaId);
  if (!nota) return;

  await asegurarModal('modalDetalleSesionExpediente', '/panel/partials/modals/modal-detalle-sesion.html');

  notaActivaDetalleId = notaId;
  esModoEdicionDetalle = false;
  const index = notas.findIndex((n) => n.id === notaId);
  const sesionNumero = notas.length - index;

  const modal = document.getElementById('modalDetalleSesionExpediente');
  const badgeNum = document.getElementById('detalleSesionBadgeNum');
  const fechaEl = document.getElementById('detalleSesionFecha');
  const pacienteEl = document.getElementById('detalleSesionPaciente');
  const contenido = document.getElementById('detalleSesionContenido');

  const d = new Date(nota.fechaSesion);
  const fechaTxt = d.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const fechaCap = fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1);

  if (badgeNum) badgeNum.innerText = `Sesión #${sesionNumero}`;
  if (fechaEl) fechaEl.innerText = fechaCap;
  if (pacienteEl) pacienteEl.innerHTML = `<i class="fa-solid fa-user-check" style="margin-right: 4px;"></i> Paciente: <strong>${escapeHtmlText(paciente.nombre)}</strong>`;

  actualizarBotonesBarraDetalle(false);

  let html = `
    <div style="display: flex; flex-direction: column; gap: 1.2rem; padding: 0.5rem 0;">
  `;

  if (nota.resumenBreve) {
    html += `
      <div style="background: #f0fdf4; border-left: 4px solid #22c55e; border-radius: 0 10px 10px 0; padding: 1.1rem 1.4rem; box-shadow: 0 2px 8px rgba(34,197,94,0.08);">
        <div style="font-size: 0.85rem; font-weight: 800; color: #166534; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 0.3rem;">
          <i class="fa-solid fa-quote-left" style="margin-right: 4px;"></i> Resumen Principal de la Sesión
        </div>
        <div style="font-size: 1.1rem; color: #14532d; font-weight: 600; line-height: 1.5; white-space: pre-line;">
          ${escapeHtmlText(nota.resumenBreve)}
        </div>
      </div>
    `;
  }

  html += `<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); gap: 1.2rem;">`;

  CAMPOS_VISTA_DETALLE.forEach((c) => {
    const valor = nota[c.key];
    if (valor) {
      html += `
        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.2rem; box-shadow: 0 2px 10px rgba(0,0,0,0.03);">
          <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.6rem; padding-bottom: 0.5rem; border-bottom: 1px solid #f1f5f9;">
            <div style="width: 28px; height: 28px; border-radius: 6px; background: ${c.bg}; color: ${c.color}; display: flex; align-items: center; justify-content: center; font-size: 0.9rem;">
              <i class="fa-solid ${c.icon}"></i>
            </div>
            <span style="font-size: 0.88rem; font-weight: 800; color: #1e293b; text-transform: uppercase; letter-spacing: 0.3px;">
              ${c.label}
            </span>
          </div>
          <div style="font-size: 0.98rem; color: #334155; line-height: 1.6; white-space: pre-line; padding-left: 2px;">
            ${escapeHtmlText(valor)}
          </div>
        </div>
      `;
    }
  });

  html += `
      </div>
      <div style="font-size: 0.8rem; color: #94a3b8; margin-top: 0.5rem; text-align: right;">
        Nota registrada el ${new Date(nota.creadoEn).toLocaleDateString('es-MX')} · Cifrado AES-256-GCM
      </div>
    </div>
  `;

  if (contenido) contenido.innerHTML = html;
  if (modal) modal.style.display = 'flex';
}

export { actualizarBotonesBarraDetalle, generarHtmlNotaIndividualImprimible };

export function editarNotaDesdeDetalle(ctx = {}) {
  return editarNotaDesdeDetalleImpl({ ...crearContextoEdicion(), ...ctx });
}

export function guardarEdicionInSituDetalle(event, ctx = {}) {
  return guardarEdicionInSituDetalleImpl(event, { ...crearContextoEdicion(), ...ctx });
}

export function cancelarEdicionInSituDetalle(ctx = {}) {
  return cancelarEdicionInSituDetalleImpl({ ...crearContextoEdicion(), ...ctx });
}

export function cerrarDetalleSesion() {
  const modal = document.getElementById('modalDetalleSesionExpediente');
  if (modal) modal.style.display = 'none';
  notaActivaDetalleId = null;
  esModoEdicionDetalle = false;
}

export function toggleAgrandarDetalleSesion() {
  const dialogo = document.getElementById('dialogoDetalleSesion');
  const icono = document.getElementById('iconAgrandarDetalle');
  esDetalleMaximizado = !esDetalleMaximizado;

  if (dialogo) {
    if (esDetalleMaximizado) {
      dialogo.style.maxWidth = '98vw';
      dialogo.style.height = '96vh';
      dialogo.style.maxHeight = '96vh';
      if (icono) icono.className = 'fa-solid fa-compress';
    } else {
      dialogo.style.maxWidth = '960px';
      dialogo.style.height = 'auto';
      dialogo.style.maxHeight = '94vh';
      if (icono) icono.className = 'fa-solid fa-expand';
    }
  }
}

function mostrarAvisoPopupBloqueado() {
  const mensaje = 'Tu navegador bloqueó la ventana de impresión. Por favor habilita las ventanas emergentes (pop-ups) para psicolau.com e intenta de nuevo.';
  if (typeof document === 'undefined') return;

  const modalDetalleExp = document.getElementById('modalDetalleSesionExpediente');
  const modalDetalleAlias = document.getElementById('modalDetalleSesion');
  const modalExpediente = document.getElementById('modalExpedientePaciente');

  let contenedor = null;
  if (modalDetalleExp && modalDetalleExp.style.display !== 'none') {
    contenedor = document.getElementById('detalleSesionContenido') || modalDetalleExp;
  } else if (modalDetalleAlias && modalDetalleAlias.style.display !== 'none') {
    contenedor = modalDetalleAlias;
  } else if (modalExpediente && modalExpediente.style.display !== 'none') {
    contenedor = document.getElementById('listaNotasExpediente') || modalExpediente;
  }

  if (!contenedor) {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(mensaje);
    }
    return;
  }

  let banner = document.getElementById('bannerPopupBloqueadoImpresion');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'bannerPopupBloqueadoImpresion';
    banner.setAttribute('role', 'alert');
    banner.setAttribute('aria-live', 'polite');
    banner.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; background: #fff7ed; border: 1px solid #fdba74; border-left: 4px solid #ea580c; color: #9a3412; padding: 0.85rem 1rem; border-radius: 8px; margin-bottom: 1rem; font-size: 0.9rem; line-height: 1.4;';

    const textoEl = document.createElement('span');
    textoEl.id = 'bannerPopupBloqueadoTexto';
    textoEl.style.fontWeight = '600';

    const btnCerrar = document.createElement('button');
    btnCerrar.type = 'button';
    btnCerrar.setAttribute('aria-label', 'Cerrar aviso');
    btnCerrar.textContent = '×';
    btnCerrar.style.cssText = 'background: transparent; border: none; color: #9a3412; font-size: 1.25rem; line-height: 1; cursor: pointer; padding: 0.25rem 0.45rem; min-width: 44px; min-height: 44px;';
    btnCerrar.addEventListener('click', () => {
      if (banner.parentNode) banner.parentNode.removeChild(banner);
    });

    banner.appendChild(textoEl);
    banner.appendChild(btnCerrar);
  }

  const textoEl = banner.querySelector('#bannerPopupBloqueadoTexto');
  if (textoEl) textoEl.textContent = mensaje;

  if (banner.parentNode !== contenedor) {
    contenedor.prepend(banner);
  }
}

export function abrirVentanaImpresion(htmlDoc) {
  if (typeof window === 'undefined' || typeof window.open !== 'function') {
    return false;
  }

  const ventana = window.open('', '_blank', 'width=900,height=750');
  if (!ventana) {
    mostrarAvisoPopupBloqueado();
    return false;
  }

  ventana.document.open();
  ventana.document.write(htmlDoc);
  ventana.document.close();

  setTimeout(() => {
    try {
      if (!ventana.closed) {
        ventana.focus();
        ventana.print();
      }
    } catch (err) {
      console.error('Error al invocar impresión en ventana emergente:', err);
    }
  }, 350);

  return true;
}

export function imprimirNotaIndividual(notaId) {
  const paciente = getPacienteActivoExpediente();
  const notas = getNotasCacheExpediente();
  if (!paciente || !notas) return;

  const nota = notas.find((n) => n.id === notaId);
  if (!nota) return;

  const index = notas.findIndex((n) => n.id === notaId);
  const sesionNumero = notas.length - index;
  const fechaHoy = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });

  const htmlDoc = generarHtmlNotaIndividualImprimible(paciente, nota, sesionNumero, fechaHoy);
  abrirVentanaImpresion(htmlDoc);
}

export function imprimirNotaActualDetalle() {
  if (notaActivaDetalleId) {
    imprimirNotaIndividual(notaActivaDetalleId);
  }
}

export function descargarNotaIndividualTxt(notaId) {
  const paciente = getPacienteActivoExpediente();
  const notas = getNotasCacheExpediente();
  if (!paciente || !notas) return;

  const nota = notas.find((n) => n.id === notaId);
  if (!nota) return;

  const index = notas.findIndex((n) => n.id === notaId);
  const sesionNumero = notas.length - index;
  const fechaHoy = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });

  const txt = construirContenidoNotaTxt(paciente, nota, sesionNumero, fechaHoy);
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = construirNombreArchivoNotaTxt(paciente, nota, sesionNumero);
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function descargarNotaActualTxt() {
  if (notaActivaDetalleId) {
    descargarNotaIndividualTxt(notaActivaDetalleId);
  }
}

// Compatibilidad global
if (typeof window !== 'undefined') {
  window.abrirDetalleSesion = abrirDetalleSesion;
  window.actualizarBotonesBarraDetalle = actualizarBotonesBarraDetalle;
  window.editarNotaDesdeDetalle = editarNotaDesdeDetalle;
  window.guardarEdicionInSituDetalle = guardarEdicionInSituDetalle;
  window.cancelarEdicionInSituDetalle = cancelarEdicionInSituDetalle;
  window.cerrarDetalleSesion = cerrarDetalleSesion;
  window.toggleAgrandarDetalleSesion = toggleAgrandarDetalleSesion;
  window.abrirVentanaImpresion = abrirVentanaImpresion;
  window.imprimirNotaIndividual = imprimirNotaIndividual;
  window.imprimirNotaActualDetalle = imprimirNotaActualDetalle;
  window.descargarNotaIndividualTxt = descargarNotaIndividualTxt;
  window.descargarNotaActualTxt = descargarNotaActualTxt;
}
