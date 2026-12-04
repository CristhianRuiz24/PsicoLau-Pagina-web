// panel/js/agenda/ui/passwordModal.js
// Spec 005 / Spec 031 (RF-3): Gestión modular del modal de cambio de contraseña

import { asegurarModal } from '../utils/modalLoader.js?v=1.06';

const PASSWORD_INPUT_IDS = ['cp_passwordActual', 'cp_passwordNueva', 'cp_confirmarPassword'];
const PASSWORD_ICON_IDS = ['icon_cp_actual', 'icon_cp_nueva', 'icon_cp_confirmar'];

function mostrarAlertaPassword(alerta, mensaje, esExito = false) {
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
}

export async function abrirModalCambiarPassword() {
  await asegurarModal('modalCambiarPassword', '/panel/partials/modals/modal-cambiar-password.html');
  const modal = document.getElementById('modalCambiarPassword');
  if (!modal) return;

  const form = document.getElementById('formCambiarPassword');
  if (form) form.reset();

  const alerta = document.getElementById('alertaCambioPassword');
  if (alerta) {
    alerta.style.display = 'none';
    alerta.textContent = '';
  }

  PASSWORD_INPUT_IDS.forEach(id => {
    const input = document.getElementById(id);
    if (input) input.type = 'password';
  });
  PASSWORD_ICON_IDS.forEach(id => {
    const icon = document.getElementById(id);
    if (icon) icon.className = 'fa-regular fa-eye';
  });

  modal.style.display = 'flex';
  setTimeout(() => {
    document.getElementById('cp_passwordActual')?.focus();
  }, 100);
}

export function cerrarModalCambiarPassword() {
  const modal = document.getElementById('modalCambiarPassword');
  if (modal) modal.style.display = 'none';
}

export function toggleVerPassword(inputId, iconId) {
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
}

export async function guardarCambioPassword(e) {
  if (e) e.preventDefault();

  const alerta = document.getElementById('alertaCambioPassword');
  const btnSubmit = document.getElementById('btnSubmitCambioPassword');
  const inputActual = document.getElementById('cp_passwordActual');
  const inputNueva = document.getElementById('cp_passwordNueva');
  const inputConfirmar = document.getElementById('cp_confirmarPassword');

  const passwordActual = (inputActual?.value || '').trim();
  const passwordNueva = (inputNueva?.value || '').trim();
  const confirmarPassword = (inputConfirmar?.value || '').trim();

  if (!passwordActual) {
    mostrarAlertaPassword(alerta, 'Por favor ingresa tu contraseña actual.');
    inputActual?.focus();
    return;
  }

  if (passwordNueva.length < 8) {
    mostrarAlertaPassword(alerta, 'La nueva contraseña debe tener al menos 8 caracteres.');
    inputNueva?.focus();
    return;
  }

  if (passwordNueva !== confirmarPassword) {
    mostrarAlertaPassword(alerta, 'Las contraseñas no coinciden.');
    inputConfirmar?.focus();
    return;
  }

  if (passwordActual === passwordNueva) {
    mostrarAlertaPassword(alerta, 'La nueva contraseña no puede ser igual a la anterior.');
    inputNueva?.focus();
    return;
  }

  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('psicolau_token') : null;
  if (!token) {
    mostrarAlertaPassword(alerta, 'Tu sesión ha expirado. Por favor recarga e inicia sesión.');
    return;
  }

  const apiUrl = (typeof window !== 'undefined' && window.API_URL)
    ? window.API_URL
    : (typeof API_URL !== 'undefined' ? API_URL : '/api');

  try {
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="margin-right: 4px;"></i> Guardando...';
    }

    const res = await fetch(`${apiUrl}/auth/cambiar-password`, {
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
      if (data.token && typeof localStorage !== 'undefined') {
        localStorage.setItem('psicolau_token', data.token);
      }

      mostrarAlertaPassword(alerta, '¡Contraseña actualizada exitosamente!', true);

      setTimeout(() => {
        cerrarModalCambiarPassword();
      }, 1500);
    } else {
      mostrarAlertaPassword(alerta, data.message || 'No se pudo actualizar la contraseña.');
    }
  } catch {
    mostrarAlertaPassword(alerta, 'Error de conexión con el servidor. Intenta de nuevo.');
  } finally {
    if (btnSubmit) {
      btnSubmit.disabled = false;
      btnSubmit.innerHTML = '<i class="fa-solid fa-floppy-disk" style="margin-right: 4px;"></i> Guardar Contraseña';
    }
  }
}
