// --- Inicializador Principal y Buscador Global de la Suite Clínica ---

// Verificar autenticación e inicializar en la página de la agenda (soporta Clean URLs de Cloudflare)
if (window.location.pathname.includes('agenda') || document.getElementById('easyTableWrapper')) {
  const token = localStorage.getItem('psicolau_token');
  if (!token) {
    window.location.href = '/panel/index.html';
  } else {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        iniciarApp();
      });
    } else {
      iniciarApp();
    }
  }
}

function iniciarApp() {
  renderSwatches();
  actualizarUIFiltroDias();
  cargarNotasConsultorio();
  if (window.cargarDirectorioEnSegundoPlano) {
    window.cargarDirectorioEnSegundoPlano();
  }
  initAgenda();
}

// Carga principal de citas desde el backend
async function initAgenda() {
  const token = localStorage.getItem('psicolau_token');
  const loader = document.getElementById('loader');
  const wrapper = document.getElementById('easyTableWrapper');
  
  try {
    const response = await fetch(`${API_URL}/agenda/citas`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    
    if (response.status === 401) {
      localStorage.removeItem('psicolau_token');
      window.location.href = '/panel/index.html';
      return;
    }
    
    const data = await response.json();
    if (data.success) {
      citasCache = data.data || [];
      if (typeof window !== 'undefined') {
        window.citasCache = citasCache;
      }
      if (loader) loader.style.display = 'none';
      if (wrapper) wrapper.style.display = 'block';
      if (window.actualizarDatalistPacientes) {
        window.actualizarDatalistPacientes();
      }
      renderEasyTable();
    }
  } catch (error) {
    console.error('Error al cargar agenda:', error);
    if (loader) loader.innerText = 'Error al cargar la agenda. Verifica tu conexión.';
  }
}
window.initAgenda = initAgenda;

// Helper para lectura retrocompatible de notas de cita (Spec 028 - RF-3)
function leerNotasCita(cita) {
  return (typeof window !== 'undefined' && typeof window.obtenerNotasVisiblesCita === 'function')
    ? window.obtenerNotasVisiblesCita(cita)
    : String(cita?.notas ?? cita?.categoria ?? '').trim();
}

// Helper para normalizar cadenas (sin acentos, minúsculas, espacios recortados)
function normalizarTexto(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

// Buscador global en tiempo real con historial completo, navegación directa y acceso a Expedientes
window.filtrarCitasEnTabla = function(query) {
  const queryLimpia = (query || '').trim();
  terminoBusqueda = normalizarTexto(queryLimpia);
  if (typeof window !== 'undefined') {
    window.terminoBusqueda = terminoBusqueda;
  }
  const btnLimpiar = document.getElementById('btnLimpiarBusqueda');
  const panel = document.getElementById('panelResultadosBusqueda');
  
  if (btnLimpiar) {
    btnLimpiar.style.display = terminoBusqueda ? 'block' : 'none';
  }

  // Filtrar en la tabla visible
  renderEasyTable();

  // Si la búsqueda está vacía o es muy corta, ocultar dropdown
  if (!terminoBusqueda || terminoBusqueda.length < 2) {
    if (panel) panel.style.display = 'none';
    return;
  }

  // 1. Buscar en Directorio de Pacientes / Expedientes (excluyendo estrictamente bloqueos y grupos)
  const pacientesCoincidentes = (window.directorioPacientesCache || []).filter(p => {
    if (!p.nombre) return false;
    const nomUpper = p.nombre.toUpperCase().trim();
    if (nomUpper.startsWith('[BLOQUEO]') || nomUpper.startsWith('[GRUPAL]')) return false;
    const nom = normalizarTexto(p.nombre);
    const tel = normalizarTexto(p.telefono);
    const email = normalizarTexto(p.email && !p.email.startsWith('sin-email-') ? p.email : '');
    return nom.includes(terminoBusqueda) || tel.includes(terminoBusqueda) || email.includes(terminoBusqueda);
  });

  // 2. Buscar en Citas Agendadas (todas las citas pasadas, presentes y futuras)
  const citasCoincidentes = citasCache.filter(c => {
    const nombre = normalizarTexto(c.paciente && c.paciente.nombre ? c.paciente.nombre : '');
    const tel = normalizarTexto(c.paciente && c.paciente.telefono ? c.paciente.telefono : '');
    const email = normalizarTexto(c.paciente && c.paciente.email && !c.paciente.email.startsWith('sin-email-') ? c.paciente.email : '');
    const notas = normalizarTexto(leerNotasCita(c));
    return nombre.includes(terminoBusqueda) || tel.includes(terminoBusqueda) || email.includes(terminoBusqueda) || notas.includes(terminoBusqueda);
  });

  // Ordenar citas por fecha
  citasCoincidentes.sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora));

  if (panel) {
    panel.style.display = 'block';

    if (pacientesCoincidentes.length === 0 && citasCoincidentes.length === 0) {
      panel.innerHTML = `<div class="no-results-msg"><i class="fa-solid fa-circle-question" style="margin-right: 4px;"></i> No se encontraron pacientes ni citas con "<strong>${escapeHtml(queryLimpia)}</strong>"</div>`;
      return;
    }

    let html = '';

    // SECCIÓN 1: EXPEDIENTES / PACIENTES COINCIDENTES
    if (pacientesCoincidentes.length > 0) {
      html += `
        <div style="font-size: 0.72rem; font-weight: 800; color: var(--rosa-coral); padding: 0.4rem 0.6rem; text-transform: uppercase; background: #fff1f2; border-bottom: 1px solid #ffe4e6; display: flex; align-items: center; justify-content: space-between; letter-spacing: 0.3px;">
          <span><i class="fa-solid fa-folder-open" style="margin-right: 4px;"></i> Expedientes Clínicos (${pacientesCoincidentes.length})</span>
          <span style="font-size: 0.68rem; color: #9f1239; text-transform: none;">Clic para abrir expediente</span>
        </div>
      `;

      pacientesCoincidentes.forEach(p => {
        const numNotas = p._count ? p._count.expedientes : 0;
        const numCitas = p._count ? p._count.citas : 0;
        html += `
          <div class="search-result-item" data-action="abrir-expediente-por-id" data-id="${Number(p.id)}" title="Abrir expediente clínico de ${escapeHtml(p.nombre)}">
            <div style="flex: 1; min-width: 0; padding-right: 8px;">
              <div class="item-title">
                <i class="fa-solid fa-user-check" style="color: var(--turquesa); font-size: 0.85rem;"></i>
                <span style="font-weight: 700; color: #0f172a;">${escapeHtml(p.nombre)}</span>
                <span style="font-size: 0.68rem; padding: 1px 6px; border-radius: 4px; background: #fdf2f8; color: var(--rosa-coral); font-weight: 700; border: 1px solid #fbcfe8;">
                  <i class="fa-solid fa-notes-medical"></i> ${numNotas} ${numNotas === 1 ? 'nota' : 'notas'}
                </span>
              </div>
              <div class="item-meta">
                ${p.telefono ? `<i class="fa-brands fa-whatsapp" style="color: #16a34a; margin-right: 2px;"></i> ${escapeHtml(p.telefono)} · ` : ''}
                <span><i class="fa-solid fa-calendar-check" style="color: #6366f1; margin-right: 2px;"></i> ${numCitas} citas</span>
              </div>
            </div>
            <button type="button" class="btn-jump" style="background: #fdf2f8; color: var(--rosa-coral); border-color: #fbcfe8;">
              <i class="fa-solid fa-folder-open"></i> <span>Abrir Expediente</span>
            </button>
          </div>
        `;
      });
    }

    // SECCIÓN 2: CITAS AGENDADAS
    if (citasCoincidentes.length > 0) {
      html += `
        <div style="font-size: 0.72rem; font-weight: 800; color: #475569; padding: 0.4rem 0.6rem; text-transform: uppercase; background: #f8fafc; border-bottom: 1px solid #e2e8f0; border-top: ${pacientesCoincidentes.length > 0 ? '1px solid #e2e8f0' : 'none'}; display: flex; align-items: center; justify-content: space-between; letter-spacing: 0.3px;">
          <span><i class="fa-solid fa-calendar-days" style="margin-right: 4px; color: var(--turquesa);"></i> Citas Agendadas (${citasCoincidentes.length})</span>
          <span style="font-size: 0.68rem; color: #64748b; text-transform: none;">Clic para ir a la fecha</span>
        </div>
      `;

      citasCoincidentes.slice(0, 15).forEach(c => {
        const d = new Date(c.fechaHora);
        const diasSemana = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
        const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        const fechaTxt = `${diasSemana[d.getDay()]} ${d.getDate()} ${meses[d.getMonth()]} ${d.getFullYear()} — ${d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
        
        const esBloqueo = (c.categoria && c.categoria.startsWith('[BLOQUEO]')) || (c.paciente && c.paciente.nombre.startsWith('[BLOQUEO]'));
        const nombre = c.paciente ? c.paciente.nombre.replace('[BLOQUEO]', '').trim() : 'Sin nombre';
        const notas = leerNotasCita(c);
        const color = c.color || '#3EB8CC';
        const esPagado = c.estado_pago === 'PAGADO';
        const esCancelada = c.estado_cita === 'CANCELADA';
        const esCompletada = c.estado_cita === 'REALIZADA' || c.estado_cita === 'CONFIRMADA';

        const dataAccionCita = esCancelada
          ? `data-action="revisar-cita-cancelada" data-id="${Number(c.id)}"`
          : `data-action="ir-a-fecha-cita" data-id="${Number(c.id)}" data-fecha="${escapeHtml(c.fechaHora || '')}"`;
        const btnExpediente = (!esBloqueo && c.paciente && c.paciente.id)
          ? `<button type="button" class="btn-jump" data-action="abrir-expediente-por-id" data-id="${Number(c.paciente.id)}" data-stop-propagation="true" style="background: #fdf2f8; color: var(--rosa-coral); border-color: #fbcfe8;" title="Ver expediente clínico de ${escapeHtml(nombre)}"><i class="fa-solid fa-folder-open"></i></button>`
          : '';

        const btnTexto = esCancelada 
          ? `<button type="button" class="btn-jump" style="background: #f8fafc; color: #475569; border-color: #cbd5e1;"><span>Ver</span> <i class="fa-solid fa-eye"></i></button>`
          : `<button type="button" class="btn-jump"><span>Ir a cita</span> <i class="fa-solid fa-arrow-right"></i></button>`;

        html += `
          <div class="search-result-item ${esCancelada ? 'is-cancelled' : ''}" ${dataAccionCita} title="${esCancelada ? 'Ver detalle de la cita cancelada' : `Ir a la semana del ${fechaTxt}`}">
            <div style="flex: 1; min-width: 0; padding-right: 8px;">
              <div class="item-title">
                <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: ${esCancelada ? '#94a3b8' : color}; flex-shrink: 0;"></span>
                <span style="text-overflow: ellipsis; overflow: hidden; white-space: nowrap; ${esCancelada ? 'text-decoration: line-through; opacity: 0.75;' : ''}">${esBloqueo ? `<i class="fa-solid fa-ban" style="color: #ef4444;"></i> ${escapeHtml(nombre)}` : escapeHtml(nombre)}</span>
                ${esCancelada ? `<span style="font-size: 0.65rem; padding: 1px 5px; border-radius: 4px; background: #fee2e2; color: #b91c1c; font-weight: 700;">✕ Cancelada / Borrada</span>` : ''}
                ${esCompletada && !esBloqueo && !esCancelada ? `<span style="font-size: 0.65rem; padding: 1px 5px; border-radius: 4px; background: #dcfce7; color: #15803d; font-weight: 700;">✓ Realizada</span>` : ''}
                ${!esBloqueo && !esCancelada ? `<span style="font-size: 0.65rem; padding: 1px 5px; border-radius: 4px; background: ${esPagado ? '#dcfce7' : '#ffedd5'}; color: ${esPagado ? '#166534' : '#9a3412'};">${esPagado ? 'Pagado' : 'Por pagar'}</span>` : ''}
              </div>
              <div class="item-meta">
                <i class="fa-solid fa-calendar-day" style="margin-right: 3px; color: var(--turquesa);"></i> ${fechaTxt}
                ${notas ? ` · <span style="color: #334155; font-weight: 500;">${escapeHtml(notas)}</span>` : ''}
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 4px;">
              ${btnExpediente}
              ${btnTexto}
            </div>
          </div>
        `;
      });
    }

    panel.innerHTML = html;
  }
};


// Navegar directamente a la semana donde se encuentra una cita encontrada (respaldo si weeklyTable.js aún no la definió)
if (typeof window.irAFechaDeCita !== 'function') {
  window.irAFechaDeCita = function(fechaHoraIso) {
    const targetDate = new Date(fechaHoraIso);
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

    currentWeekOffset = diffWeeks;
    window.currentWeekOffset = diffWeeks;
    renderEasyTable();

    const panel = document.getElementById('panelResultadosBusqueda');
    if (panel) panel.style.display = 'none';
  };
}

window.limpiarBusqueda = function() {
  const input = document.getElementById('busquedaInput');
  if (input) input.value = '';
  const panel = document.getElementById('panelResultadosBusqueda');
  if (panel) panel.style.display = 'none';
  window.filtrarCitasEnTabla('');
};

// Listeners globales del ciclo de vida
document.addEventListener('DOMContentLoaded', () => {
  // Cerrar sesión
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (typeof window.logout === 'function') {
        await window.logout();
        return;
      }
      if (typeof window.detenerIdleTimer === 'function') {
        window.detenerIdleTimer();
      } else if (window.idleTimer && typeof window.idleTimer.detenerIdleTimer === 'function') {
        window.idleTimer.detenerIdleTimer();
      }
      let token = null;
      try {
        token = localStorage.getItem('psicolau_token');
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
            keepalive: true
          });
        } catch {
          // Best-effort: continuar con cierre local si falla la red
        }
      }
      try {
        localStorage.removeItem('psicolau_token');
      } catch {
        // Ignorar errores de acceso restringido a storage
      }
      window.location.href = '/panel/index.html';
    });
  }

  // Cerrar panel de búsqueda al hacer clic fuera
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-box-wrapper')) {
      const panel = document.getElementById('panelResultadosBusqueda');
      if (panel) panel.style.display = 'none';
    }
  });

  // Nota: El manejo del formulario #formNuevaCita ha sido modularizado
  // hacia panel/js/agenda/form/submitHandler.js (Spec 018).
});

// --- GESTIÓN DE SEGURIDAD Y CAMBIO DE CONTRASEÑA (SPEC 005) ---

window.abrirModalCambiarPassword = async function() {
  if (typeof window.asegurarModal === 'function') {
    await window.asegurarModal('modalCambiarPassword', '/panel/partials/modals/modal-cambiar-password.html');
  }
  const modal = document.getElementById('modalCambiarPassword');
  if (!modal) return;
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

  modal.style.display = 'flex';
  setTimeout(() => {
    document.getElementById('cp_passwordActual')?.focus();
  }, 100);
};

window.cerrarModalCambiarPassword = function() {
  const modal = document.getElementById('modalCambiarPassword');
  if (modal) modal.style.display = 'none';
};

window.toggleVerPassword = function(inputId, iconId) {
  const input = document.getElementById(inputId);
  const icon = document.getElementById(iconId);
  if (!input) return;

  if (input.type === 'password') {
    input.type = 'text';
    if (icon) icon.className = 'fa-regular fa-eye-slash';
  } else {
    input.type = 'password';
    if (icon) icon.className = 'fa-regular fa-eye';
  }
};

window.guardarCambioPassword = async function(e) {
  if (e) e.preventDefault();

  const alerta = document.getElementById('alertaCambioPassword');
  const btnSubmit = document.getElementById('btnSubmitCambioPassword');
  const inputActual = document.getElementById('cp_passwordActual');
  const inputNueva = document.getElementById('cp_passwordNueva');
  const inputConfirmar = document.getElementById('cp_confirmarPassword');

  const passwordActual = (inputActual?.value || '').trim();
  const passwordNueva = (inputNueva?.value || '').trim();
  const confirmarPassword = (inputConfirmar?.value || '').trim();

  const mostrarAlerta = (mensaje, esExito = false) => {
    if (!alerta) return;
    alerta.style.display = 'block';
    alerta.textContent = mensaje;
    if (esExito) {
      alerta.style.background = '#dcfce7';
      alerta.style.color = '#15803d';
      alerta.style.border = '1px solid #bbf7d0';
    } else {
      alerta.style.background = '#fee2e2';
      alerta.style.color = '#991b1b';
      alerta.style.border = '1px solid #fecaca';
    }
  };

  // Validaciones del lado del cliente
  if (!passwordActual) {
    mostrarAlerta('Por favor ingresa tu contraseña actual.');
    inputActual?.focus();
    return;
  }

  if (passwordNueva.length < 8) {
    mostrarAlerta('La nueva contraseña debe tener al menos 8 caracteres.');
    inputNueva?.focus();
    return;
  }

  if (passwordNueva !== confirmarPassword) {
    mostrarAlerta('Las contraseñas no coinciden.');
    inputConfirmar?.focus();
    return;
  }

  if (passwordActual === passwordNueva) {
    mostrarAlerta('La nueva contraseña no puede ser igual a la anterior.');
    inputNueva?.focus();
    return;
  }

  const token = localStorage.getItem('psicolau_token');
  if (!token) {
    mostrarAlerta('Tu sesión ha expirado. Por favor recarga e inicia sesión.');
    return;
  }

  try {
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="margin-right: 4px;"></i> Guardando...';
    }

    const res = await fetch(`${API_URL}/auth/cambiar-password`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        passwordActual,
        passwordNueva,
        confirmarPassword
      })
    });

    const data = await res.json();

    if (res.ok && data.success) {
      // Renovar el token en localStorage para que la sesión continúe viva sin interrupciones
      if (data.token) {
        localStorage.setItem('psicolau_token', data.token);
      }

      mostrarAlerta('¡Contraseña actualizada exitosamente!', true);

      setTimeout(() => {
        window.cerrarModalCambiarPassword();
      }, 1500);

    } else {
      mostrarAlerta(data.message || 'No se pudo actualizar la contraseña.');
    }
  } catch (error) {
    mostrarAlerta('Error de conexión con el servidor. Intenta de nuevo.');
  } finally {
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = '<i class="fa-solid fa-floppy-disk" style="margin-right: 4px;"></i> Guardar Contraseña';
    }
  }
};

