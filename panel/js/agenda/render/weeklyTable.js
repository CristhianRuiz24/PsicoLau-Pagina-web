// panel/js/agenda/render/weeklyTable.js
// RF-02: Renderizado de la matriz semanal (EasyTable), franjas horarias, estadísticas y navegación de semanas

import { renderAppointmentCard } from './appointmentCard.js?v=1.06';

function obtenerTarifaBaseConsulta() {
  return (typeof window !== 'undefined' && typeof window.getTarifaBaseConsulta === 'function')
    ? window.getTarifaBaseConsulta()
    : 500;
}

let focusModeTimer = null;
let focusClickHandler = null;
let focusKeydownHandler = null;
let focusClickScheduleTimer = null;
let enfoquePendiente = false;
let focusSessionSeq = 0;

export const horasSlots = [
  { hora: 7, label: '07:00 a.m.' },
  { hora: 8, label: '08:00 a.m.' },
  { hora: 9, label: '09:00 a.m.' },
  { hora: 10, label: '10:00 a.m.' },
  { hora: 11, label: '11:00 a.m.' },
  { hora: 12, label: '12:00 p.m.' },
  { hora: 13, label: '01:00 p.m.' },
  { hora: 14, label: '02:00 p.m.' },
  { hora: 15, label: '03:00 p.m.' },
  { hora: 16, label: '04:00 p.m.' },
  { hora: 17, label: '05:00 p.m.' },
  { hora: 18, label: '06:00 p.m.' },
  { hora: 19, label: '07:00 p.m.' },
  { hora: 20, label: '08:00 p.m.' },
  { hora: 21, label: '09:00 p.m.' },
  { hora: 22, label: '10:00 p.m.' },
  { hora: 23, label: '11:00 p.m.' },
  { hora: 0, label: '12:00 a.m.' }
];

export function renderEasyTable() {
  const thead = document.getElementById('easyTableHead');
  const tbody = document.getElementById('easyTableBody');
  const rangoEl = document.getElementById('rangoSemana');
  const printRangoEl = document.getElementById('printRangoSemana');
  if (!thead || !tbody) return;

  const currentOffset = typeof window !== 'undefined' && typeof window.currentWeekOffset === 'number' ? window.currentWeekOffset : 0;
  const filtroDias = typeof window !== 'undefined' && typeof window.filtroDias === 'number' ? window.filtroDias : 7;
  const citasCache = typeof window !== 'undefined' && Array.isArray(window.citasCache) ? window.citasCache : [];
  const terminoBusqueda = typeof window !== 'undefined' && typeof window.terminoBusqueda === 'string' ? window.terminoBusqueda : '';

  // Calcular el lunes de la semana visible
  const hoy = new Date();
  const diaSemanaHoy = hoy.getDay(); // 0 = Dom, 1 = Lun
  const diffHoy = hoy.getDate() - diaSemanaHoy + (diaSemanaHoy === 0 ? -6 : 1);
  const lunes = new Date(hoy.getFullYear(), hoy.getMonth(), diffHoy + (currentOffset * 7));

  const totalDiasMostrar = filtroDias === 5 ? 5 : 7;
  const diasSemana = [];
  for (let i = 0; i < totalDiasMostrar; i++) {
    const d = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + i);
    diasSemana.push(d);
  }

  // Actualizar título del rango de semana
  const ultimoDia = diasSemana[diasSemana.length - 1];
  const mesInicio = diasSemana[0].toLocaleDateString('es-MX', { month: 'short' });
  const mesFin = ultimoDia.toLocaleDateString('es-MX', { month: 'short' });
  const anio = ultimoDia.getFullYear();
  const textoRango = mesInicio === mesFin 
    ? `Semana del ${diasSemana[0].getDate()} al ${ultimoDia.getDate()} de ${mesInicio} ${anio}`
    : `Semana del ${diasSemana[0].getDate()} ${mesInicio} al ${ultimoDia.getDate()} ${mesFin} ${anio}`;

  if (rangoEl) rangoEl.innerText = textoRango;
  if (printRangoEl) printRangoEl.innerText = textoRango;

  // Calcular estadísticas de la semana visible
  let countTotal = 0;
  let countPagadas = 0;
  let countPorPagar = 0;

  const citasEstaSemana = citasCache.filter(c => {
    if (c.estado_cita === 'CANCELADA') return false;
    const cd = new Date(c.fechaHora);
    return diasSemana.some(d => d.toDateString() === cd.toDateString());
  });

  citasEstaSemana.forEach(c => {
    const esBloqueo = (c.categoria && c.categoria.startsWith('[BLOQUEO]')) || (c.paciente && c.paciente.nombre && c.paciente.nombre.startsWith('[BLOQUEO]'));
    if (!esBloqueo) {
      countTotal++;
      const monto = typeof c.monto === 'number' ? c.monto : obtenerTarifaBaseConsulta();
      if (c.estado_pago === 'PAGADO') {
        countPagadas++;
      } else if (monto !== 0) {
        countPorPagar++;
      }
    }
  });

  const statTotalEl = document.getElementById('statTotalCitas');
  const statPagadasEl = document.getElementById('statPagadas');
  const statPorPagarEl = document.getElementById('statPorPagar');
  if (statTotalEl) statTotalEl.innerText = `${countTotal} ${countTotal === 1 ? 'cita' : 'citas'}`;
  if (statPagadasEl) statPagadasEl.innerText = `${countPagadas} pagadas`;
  if (statPorPagarEl) statPorPagarEl.innerText = `${countPorPagar} por pagar`;

  // Generar thead
  const nombresDiasCortos = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
  let theadHtml = `<tr><th class="time-col-header"><i class="fa-solid fa-clock" style="color: var(--turquesa);"></i></th>`;
  diasSemana.forEach((d, idx) => {
    const esHoy = d.toDateString() === new Date().toDateString();
    theadHtml += `<th class="${esHoy ? 'today-header' : ''}">${nombresDiasCortos[idx]} ${d.getDate()}</th>`;
  });
  theadHtml += `</tr>`;
  thead.innerHTML = theadHtml;

  let tbodyHtml = '';
  horasSlots.forEach(slot => {
    tbodyHtml += `<tr><td class="time-col">${slot.label}</td>`;

    diasSemana.forEach(d => {
      // Filtrar citas para esta celda [día, hora]
      const citasCelda = citasCache.filter(c => {
        const cDate = new Date(c.fechaHora);
        return cDate.toDateString() === d.toDateString() && cDate.getHours() === slot.hora;
      });

      if (citasCelda.length > 0) {
        citasCelda.sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora));

        tbodyHtml += `<td class="slot-cell" style="padding: 2px;"><div class="cell-appointments-container">`;
        citasCelda.forEach(cita => {
          tbodyHtml += renderAppointmentCard(cita, terminoBusqueda);
        });
        tbodyHtml += `</div></td>`;
      } else {
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const hh = String(slot.hora).padStart(2, '0');
        const fechaStr = `${yyyy}-${mm}-${dd}`;
        const horaStr = `${hh}:00`;

        tbodyHtml += `<td class="slot-cell" data-action="agendar-en-celda" data-fecha="${fechaStr}" data-hora="${horaStr}" title="Clic para agendar el ${dd}/${mm} a las ${slot.label}"></td>`;
      }
    });

    tbodyHtml += `</tr>`;
  });

  tbody.innerHTML = tbodyHtml;

  actualizarIndicadorScrollTabla();

  const programarCentrado = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (fn) => setTimeout(fn, 0);

  programarCentrado(() => {
    centrarColumnaHoyEnMovil();
    actualizarIndicadorScrollTabla();
  });
}

/**
 * Actualiza el indicador visual de scroll horizontal disponible hacia la derecha (.has-scroll-right)
 * en #easyTableWrapper y registra un único listener de scroll.
 */
export function actualizarIndicadorScrollTabla() {
  if (typeof document === 'undefined') return;
  const wrapper = document.getElementById('easyTableWrapper');
  if (!wrapper) return;

  if (wrapper.dataset && wrapper.dataset.scrollListenerAttached !== 'true') {
    wrapper.dataset.scrollListenerAttached = 'true';
    wrapper.addEventListener('scroll', actualizarIndicadorScrollTabla, { passive: true });
  }

  const hayScrollDerecha = wrapper.scrollWidth > wrapper.clientWidth &&
    (wrapper.scrollLeft + wrapper.clientWidth) < (wrapper.scrollWidth - 8);
  wrapper.classList.toggle('has-scroll-right', hayScrollDerecha);
}

/**
 * En dispositivos móviles (<= 900px) y semana actual, centra horizontalmente
 * la columna .today-header salvo cuando el modo enfoque de cita esté activo.
 */
export function centrarColumnaHoyEnMovil() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.innerWidth > 900 || (window.currentWeekOffset || 0) !== 0) return;

  const tbody = document.getElementById('easyTableBody');
  if (enfoquePendiente || (tbody && tbody.classList.contains('grid-cita-focus-mode'))) return;

  const wrapper = document.getElementById('easyTableWrapper');
  const todayHeader = document.querySelector('#easyTableHead th.today-header');
  if (!wrapper || !todayHeader) return;

  const targetScrollLeft = todayHeader.offsetLeft - (wrapper.clientWidth / 2) + (todayHeader.offsetWidth / 2);
  wrapper.scrollLeft = Math.max(0, Math.round(targetScrollLeft));
}

/**
 * Desactiva el modo enfoque visual, limpiando temporizadores, clases CSS y listeners temporales.
 */
export function desactivarModoEnfoque() {
  focusSessionSeq += 1;
  enfoquePendiente = false;

  if (focusModeTimer !== null) {
    clearTimeout(focusModeTimer);
    focusModeTimer = null;
  }

  if (focusClickScheduleTimer !== null) {
    clearTimeout(focusClickScheduleTimer);
    focusClickScheduleTimer = null;
  }

  if (typeof document !== 'undefined') {
    const tbody = document.getElementById('easyTableBody');
    if (tbody) {
      tbody.classList.remove('grid-cita-focus-mode');
    }

    document.querySelectorAll('.appointment-block.cita-highlight-target').forEach(el => {
      el.classList.remove('cita-highlight-target');
    });

    if (focusClickHandler) {
      document.removeEventListener('click', focusClickHandler);
      focusClickHandler = null;
    }

    if (focusKeydownHandler) {
      document.removeEventListener('keydown', focusKeydownHandler);
      focusKeydownHandler = null;
    }
  }
}

/**
 * Navega a la semana correspondiente a fechaHoraStr y opcionalmente resalta una cita específica
 * activando el modo enfoque visual durante 3.5 segundos.
 * @param {string} fechaHoraStr - Fecha/hora ISO de la cita objetivo
 * @param {number|string|null} citaId - ID opcional de la cita a enfocar
 */
export function irAFechaDeCita(fechaHoraStr, citaId = null) {
  if (!fechaHoraStr) return;
  const targetDate = new Date(fechaHoraStr);
  if (Number.isNaN(targetDate.getTime())) return;

  const hoy = new Date();
  const diaSemanaHoy = hoy.getDay();
  const diffHoy = hoy.getDate() - diaSemanaHoy + (diaSemanaHoy === 0 ? -6 : 1);
  const lunesActual = new Date(hoy.getFullYear(), hoy.getMonth(), diffHoy);
  lunesActual.setHours(0, 0, 0, 0);

  const targetDayOfWeek = targetDate.getDay();
  const diffTarget = targetDate.getDate() - targetDayOfWeek + (targetDayOfWeek === 0 ? -6 : 1);
  const lunesTarget = new Date(targetDate.getFullYear(), targetDate.getMonth(), diffTarget);
  lunesTarget.setHours(0, 0, 0, 0);

  const diffTime = lunesTarget.getTime() - lunesActual.getTime();
  const diffWeeks = Math.round(diffTime / (7 * 24 * 60 * 60 * 1000));

  if (typeof window !== 'undefined') {
    window.currentWeekOffset = diffWeeks;
  }

  const tieneCitaId = citaId !== null && citaId !== undefined && Number.isFinite(Number(citaId));
  let seqEnfoque = 0;

  if (tieneCitaId) {
    desactivarModoEnfoque();
    seqEnfoque = focusSessionSeq;
    enfoquePendiente = true;
    if (typeof window !== 'undefined') {
      window.terminoBusqueda = '';
    }
  }

  if (typeof document !== 'undefined') {
    const panel = document.getElementById('panelResultadosBusqueda');
    if (panel) panel.style.display = 'none';

    if (tieneCitaId) {
      const input = document.getElementById('busquedaInput');
      if (input) input.value = '';
      const btnLimpiar = document.getElementById('btnLimpiarBusqueda');
      if (btnLimpiar) btnLimpiar.style.display = 'none';
    }
  }

  renderEasyTable();

  if (tieneCitaId) {
    const targetId = Number(citaId);
    const programarEnfoque = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (fn) => setTimeout(fn, 0);

    programarEnfoque(() => {
      if (seqEnfoque !== focusSessionSeq) return;
      enfoquePendiente = false;
      if (typeof document === 'undefined') return;

      const tbody = document.getElementById('easyTableBody');
      const bloque = document.getElementById(`cita-block-${targetId}`);
      if (!bloque) return;

      if (typeof bloque.scrollIntoView === 'function') {
        bloque.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }

      if (tbody) {
        tbody.classList.add('grid-cita-focus-mode');
      }
      bloque.classList.add('cita-highlight-target');

      focusModeTimer = setTimeout(() => {
        desactivarModoEnfoque();
      }, 3500);

      focusKeydownHandler = (e) => {
        if (e.key === 'Escape') {
          desactivarModoEnfoque();
        }
      };
      document.addEventListener('keydown', focusKeydownHandler);

      focusClickScheduleTimer = setTimeout(() => {
        focusClickScheduleTimer = null;
        if (seqEnfoque !== focusSessionSeq) return;
        focusClickHandler = () => {
          desactivarModoEnfoque();
        };
        document.addEventListener('click', focusClickHandler, { once: true });
      }, 0);
    });
  }
}

export function cambiarSemana(offset) {
  if (typeof window !== 'undefined') {
    window.currentWeekOffset = (window.currentWeekOffset || 0) + offset;
  }
  renderEasyTable();
}

export function irHoy() {
  if (typeof window !== 'undefined') {
    window.currentWeekOffset = 0;
  }
  renderEasyTable();
}

export function setFiltroDias(dias) {
  if (typeof window !== 'undefined') {
    window.filtroDias = dias;
    localStorage.setItem('psicolau_filtro_dias', dias);
  }
  actualizarUIFiltroDias();
  renderEasyTable();
}

export function actualizarUIFiltroDias() {
  const currentFiltro = typeof window !== 'undefined' ? window.filtroDias : 7;
  const btn5 = document.getElementById('btnFiltro5');
  const btn7 = document.getElementById('btnFiltro7');
  if (btn5 && btn7) {
    btn5.classList.toggle('active', currentFiltro === 5);
    btn7.classList.toggle('active', currentFiltro === 7);
  }
}

export function imprimirAgenda() {
  const rangoEl = document.getElementById('rangoSemana');
  const printRangoEl = document.getElementById('printRangoSemana');
  if (rangoEl && printRangoEl) {
    printRangoEl.textContent = rangoEl.textContent;
  }
  window.print();
}

// Compatibilidad global
if (typeof window !== 'undefined') {
  window.renderEasyTable = renderEasyTable;
  window.cambiarSemana = cambiarSemana;
  window.irHoy = irHoy;
  window.setFiltroDias = setFiltroDias;
  window.actualizarUIFiltroDias = actualizarUIFiltroDias;
  window.imprimirAgenda = imprimirAgenda;
  window.irAFechaDeCita = irAFechaDeCita;
  window.desactivarModoEnfoque = desactivarModoEnfoque;
}
