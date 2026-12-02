# Tareas de Implementación 026 — Formulario de Contacto Asistido por WhatsApp

> **Regla de ejecución**: Implementar una sola tarea atómica a la vez delegando en el subagente especialista correspondiente, y validar con `auditor-calidad` antes de avanzar o cerrar.

---

## 📋 Lista de Tareas Atómicas

### [x] T1: Migrar Formulario de `contacto.html` y `js/main.js` a WhatsApp Sin XSS + Cache-Busting `v=1.02`
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-1`, `RF-2`, `RF-3`, `RF-4`, `RF-5`
- **Archivos**:
  - `contacto.html` (Modificar)
  - `js/main.js` (Modificar)
  - Referencias locales versionadas con `node scripts/bumpVersion.js 1.02`
- **Acción**:
  - En `contacto.html`: añadir subtítulo explicativo bajo `Envía un mensaje`, eliminar los campos `#email` y `#phone`, mantener `#name`, `#reason` (con sus 5 opciones clínicas actuales), `#mensaje` y `#privacyCheck` (`required`), y actualizar el botón submit a `id="btnSubmitContact"` con clase `.btn`, ícono SVG de WhatsApp y texto `Enviar mensaje por WhatsApp` (sin estilos inline que pisen la paleta `#1E94A8` y sin eventos inline `on*`). Preservar intacta la columna derecha «Información de Contacto».
  - En `js/main.js`: reemplazar la llamada `fetch('/api/contacto')` por la validación de `#privacyCheck`, `#name` y `#mensaje`, resolución del teléfono desde `a[href*="wa.me/"]` (respaldo `5216633641973`), construcción de `https://wa.me/<tel>?text=...` con `encodeURIComponent`, apertura con `window.open(waUrl, '_blank', 'noopener,noreferrer')`, construcción del aviso de éxito en `#formMessage` usando únicamente `document.createElement` + `textContent` (cero `innerHTML` con entradas de usuario) incluyendo enlace manual de respaldo `target="_blank" rel="noopener noreferrer"`, y `contactForm.reset()` tras `1200` ms.
  - Ejecutar `node scripts/bumpVersion.js 1.02`.
- **Hecho cuando**:
  - `npm run test:cachebust`, `npm run test:syntax`, `npm run test:imports` y `npm run lint` pasan con `0` errores y `contacto.html` + `js/main.js` cumplen RF-1..RF-5.

---

### [x] T2: Suite Automatizada Spec 026 y Auditoría Final
- **Subagente asignado**: `builder-backend` y `auditor-calidad`
- **Requisitos EARS**: `RF-1`..`RF-5`
- **Archivos**:
  - `backend/scripts/testContactoWhatsAppSpec026.js` (Crear)
- **Acción**:
  - Crear `backend/scripts/testContactoWhatsAppSpec026.js` (`node:test` + `node:assert/strict`, 100% en memoria) que compruebe:
    1. `contacto.html` conserva `#name`, `#reason`, `#mensaje`, `#privacyCheck` (`required`), `#btnSubmitContact` y no contiene `#email` ni `#phone` ni eventos inline `on*`.
    2. `js/main.js` simula `DOMContentLoaded` y `submit` en un entorno DOM mockeado: rechaza envío sin `#privacyCheck`, rechaza envío con nombre/mensaje vacío, arma correctamente la URL `wa.me/5216633641973?text=...` con y sin motivo, invoca `window.open(..., '_blank', 'noopener,noreferrer')` y renderiza el nombre con payload XSS (`<img src=x onerror=alert(1)>`) como texto literal vía `textContent` (`ASR = 0%`).
    3. `npm run test:cachebust`, `npm run test:validators`, `npm run test:secrets`, `npm run lint` y `testBlindajeSpec025.js` siguen pasando al 100%.
  - Solicitar dictamen formal en modo solo lectura de `auditor-calidad`.
- **Hecho cuando**:
  - `testContactoWhatsAppSpec026.js` y todas las compuertas aprueban al 100% con veredicto `✅ APROBADO` de `auditor-calidad`.
