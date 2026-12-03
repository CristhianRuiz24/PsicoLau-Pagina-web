# Tareas de Implementación 027 — Ergonomía y UX Clínica

> **Regla de ejecución**: Implementar y verificar una sola tarea atómica a la vez delegando en el subagente especialista correspondiente, y validar con `auditor-calidad` antes de avanzar a la siguiente.

---

## 📋 Lista de Tareas Atómicas

### [x] T1: `toastManager.js`, Cancelación Segura con «Deshacer» y Erradicación de `window.confirm`
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-1`, `RF-2`
- **Archivos**:
  - `panel/js/utils/toastManager.js` (Crear)
  - `panel/css/components/toasts.css` (Crear)
  - `panel/css/panel.css` (Modificar: `@import url('./components/toasts.css');`)
  - `panel/js/agenda/actions/citaState.js` (Modificar)
- **Acción**:
  - Crear `panel/js/utils/toastManager.js` construyendo toasts accesibles (`role="alert"`, `aria-live="assertive"`) estrictamente con `createElement` + `textContent` (sin `innerHTML` con texto dinámico) y soporte para botón de acción (`accion: { texto, callback }`), exponiendo `mostrarToast`, `ocultarToast`, `toast`, `window.toastManager` y `window.toast`.
  - Crear `panel/css/components/toasts.css` estilizado con la paleta oficial (`#1E94A8`, `#EC5E86`, `#FDFBF9`) y clase `.toast-action-btn` para «Deshacer».
  - En `citaState.js`: actualizar `toggleCancelarCita` para diferir `5` segundos el `PATCH` usando un `Map` por `citaId` y mostrar toast con «Deshacer» (restaurando `estadoPrevio` si se pulsa); erradicar los 2 `window.confirm` (`pedirAlcanceSerie` cargando/asegurando `#modalAlcanceSerie` y `eliminarDefinitivamente` usando `pedirAlcanceSerie('ELIMINAR_DEFINITIVO', 0, nombrePaciente)`), sustituyendo además las alertas de éxito/error de eliminación por toasts no bloqueantes.
- **Hecho cuando**:
  - `grep -n "window\.confirm" panel/js/agenda/actions/citaState.js` no arroja resultados, `toastManager.js` usa `textContent` sin `innerHTML` inseguro, y `test:syntax`, `test:imports` y `lint` pasan con `0` errores.

---

### [x] T2: Temporizador de Inactividad de 90 Minutos (`idleTimer.js`) e Integración en Login
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-3`
- **Archivos**:
  - `panel/js/utils/idleTimer.js` (Crear)
  - `panel/js/agenda/index.js` (Modificar)
  - `panel/js/login.js` (Modificar)
- **Acción**:
  - Crear `panel/js/utils/idleTimer.js` con `TIEMPO_INACTIVIDAD_MS = 90 * 60 * 1000`, `TIEMPO_ADVERTENCIA_MS = 89 * 60 * 1000` y *throttle* de `5000` ms, usando `psicolau_token`, modal institucional `#modalAdvertenciaInactividad` construido de forma segura con `createElement` + `textContent` (paleta `#EC5E86` / `#1E94A8`), botones *«Seguir trabajando»* y *«Cerrar sesión ahora»*, guardado de aviso en `sessionStorage` (`psicolau_mensaje_inactividad`) y redirección a `/panel/index.html`.
  - Inicializar `iniciarIdleTimer()` en `panel/js/agenda/index.js` cuando exista sesión activa.
  - En `panel/js/login.js`, leer `psicolau_mensaje_inactividad` de `sessionStorage` al cargar el login, mostrarlo mediante `textContent` en `#errorMessage` con estilo de aviso amigable y eliminarlo de `sessionStorage`.
- **Hecho cuando**:
  - `idleTimer.js` usa `90` min / `89` min y `psicolau_token`, sin `innerHTML` inseguro, y `test:syntax`, `test:imports` y `lint` pasan con `0` errores.

---

### [x] T3: Ergonomía Táctil Móvil, Auto-Scroll a Hoy y Modo Enfoque en Buscador Global
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-4`, `RF-6`
- **Archivos**:
  - `panel/css/components/easy-table.css` (Modificar)
  - `panel/css/components/responsive.css` (Modificar)
  - `panel/js/agenda/render/weeklyTable.js` (Modificar)
  - `panel/js/app.js` (Modificar)
- **Acción**:
  - En CSS: ampliar *tap targets* en chips/botones pequeños de tarjeta con `::after` (`inset: -6px`), añadir indicador `.has-scroll-right` para contenedores desplazables, y estilos de modo enfoque (`.grid-cita-focus-mode .appointment-block`, `.cita-highlight-target` en paleta oficial).
  - En `weeklyTable.js`: implementar auto-scroll centrado a `.today-header` en móvil (`window.innerWidth <= 900` y `currentWeekOffset === 0`), listener de scroll para `.has-scroll-right`, y exportar `irAFechaDeCita(fechaHoraStr, citaId)` + `desactivarModoEnfoque` (resaltado por `3.5 s`, clic o `Escape`), asignándolos a `window`.
  - En `app.js`: actualizar las llamadas del buscador global (`Ctrl+K`) para pasar `(c.fechaHora, c.id)` a `irAFechaDeCita` y delegar en la implementación enriquecida.
- **Hecho cuando**:
  - `test:syntax`, `test:imports` y `lint` aprueban con `0` errores y las clases/funciones de enfoque y auto-scroll quedan integradas sin romper el render semanal.

---

### [x] T4: Tarifa Base Configurable, Jerarquía de Tarifas y Cache-Busting `v=1.03`
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-5`, `RF-7`
- **Archivos**:
  - `panel/partials/modals/modal-datos-pago.html` (Modificar)
  - `panel/js/config.js` (Modificar)
  - `panel/js/pagos/actions/modal.js` (Modificar)
  - `panel/js/pagos/utils/contabilidad.js` (Modificar)
  - `panel/js/agenda/form/modal.js`, `autocomplete.js`, `submitHandler.js`, `actions/citaState.js`, `render/weeklyTable.js`, `panel/js/whatsapp.js` (Modificar fallbacks de tarifa)
  - Referencias locales `?v=1.03` vía `scripts/bumpVersion.js`
- **Acción**:
  - Añadir `#dp_tarifa_base` en `modal-datos-pago.html`.
  - Implementar `getTarifaBaseConsulta()` en `panel/js/config.js` (y sincronizar `tarifaBase` en `getDatosPago()` y `pagos/actions/modal.js`).
  - Reemplazar los fallbacks rígidos `500` por lectura dinámica de `getTarifaBaseConsulta()` en los módulos indicados, garantizando que `cita.monto` guardado, `paciente.tarifaDefecto` y Evaluaciones (`4000`) mantengan prioridad absoluta.
  - Ejecutar `node scripts/bumpVersion.js 1.03`.
- **Hecho cuando**:
  - `npm run test:cachebust` (`v=1.03`), `npm run test:syntax`, `npm run test:imports` y `npm run lint` aprueban con `0` errores.

---

### [x] T5: Suite Automatizada Spec 027, Pre-Vuelo Completo y Dictamen de Auditoría
- **Subagente asignado**: `builder-backend` y `auditor-calidad`
- **Requisitos EARS**: `RF-1`..`RF-7`
- **Archivos**:
  - `backend/scripts/testErgonomiaUxSpec027.js` (Crear)
- **Acción**:
  - Crear `backend/scripts/testErgonomiaUxSpec027.js` (`node:test` + `node:assert/strict`, 100% en memoria) verificando los 7 requisitos `RF-1`..`RF-7`, incluyendo pruebas unitarias reales de `toastManager.js` (con payload XSS y «Deshacer»), `idleTimer.js` (`90 min` / `89 min`), `getTarifaBaseConsulta()` + jerarquía de tarifas, ausencia de `window.confirm` en `citaState.js` y clases/funciones de enfoque y ergonomía móvil.
  - Ejecutar todas las compuertas y solicitar dictamen formal `✅ APROBADO` de `auditor-calidad`.
- **Hecho cuando**:
  - `testErgonomiaUxSpec027.js` y todas las compuertas aprueban al 100% con veredicto `✅ APROBADO` de `auditor-calidad`.
