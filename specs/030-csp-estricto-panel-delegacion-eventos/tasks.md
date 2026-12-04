# Tareas Atómicas — Spec 030: CSP Estricto en `/panel` y Delegación Universal de Eventos

> Cada tarea atómica sigue el flujo **Implementación (Subagente Builder) → Auditoría Solo Lectura (`auditor-calidad`, Pro)** antes de avanzar a la siguiente tarea. Al concluir `T1`–`T5`, `devops` ejecuta todas las compuertas de pre-vuelo y se realiza verificación clínica en navegador local antes de autorizar commit/push.

---

## `T1`: Arquitectura de Delegación Universal de Eventos (`RF-1`)
- **Responsable**: `builder-frontend` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `panel/js/agenda/ui/actionBindings.js` (`< 90` líneas)
  - Crear `panel/js/agenda/ui/bindings/agendaBindings.js` (`< 210` líneas)
  - Crear `panel/js/agenda/ui/bindings/expedientesPagosBindings.js` (`< 210` líneas)
  - Crear `panel/js/agenda/ui/bindings/formsInputsBindings.js` (`< 180` líneas)
  - Actualizar `panel/js/agenda/index.js` (importar e inicializar `initActionBindings()` dentro de `inicializarAgendaModulos()`, exportar `initActionBindings`)
- **Criterio de terminado**:
  - Idempotencia garantizada por documento vía `WeakSet`.
  - Soporte completo para las ~48 acciones declarativas únicas descritas en `plan.md` (`data-action`, `data-backdrop-action`, `data-change-action`, `data-input-action`, `data-submit-action`).
  - `npm run test:syntax` y `npm run test:imports` pasan en verde.

---

## `T2`: Migración de HTML y Partials de Modales (`RF-2`)
- **Responsable**: `builder-frontend` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos (10 archivos — 86 handlers)**:
  - `panel/agenda.html` (27)
  - `panel/partials/modals/modal-nueva-cita.html` (17, incluyendo `data-input-action` + `data-change-action` en `#nc_nombre`)
  - `panel/partials/modals/modal-expediente-paciente.html` (11)
  - `panel/partials/modals/modal-cambiar-password.html` (7)
  - `panel/partials/modals/modal-detalle-sesion.html` (6)
  - `panel/partials/modals/modal-auditoria-pagos.html` (5)
  - `panel/partials/modals/modal-config-recordatorios.html` (4)
  - `panel/partials/modals/modal-datos-pago.html` (3)
  - `panel/partials/modals/modal-directorio-expedientes.html` (3)
  - `panel/partials/modals/modal-notas-semana.html` (3)
- **Criterio de terminado**:
  - `0` atributos inline `on*=` en todo `panel/**/*.html`.
  - Cumplimiento estricto de §6.10 (`await asegurarModal`) y preservación exacta de IDs, clases, títulos y accesibilidad ARIA.

---

## `T3`: Migración de Plantillas HTML dentro de JS (`RF-3`)
- **Responsable**: `builder-frontend` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos (11 archivos — 50 handlers)**:
  - `panel/js/agenda/render/appointmentCard.js` (13)
  - `panel/js/expedientes/ui/detalleSesion.js` (10)
  - `panel/js/expedientes/render/notasList.js` (9)
  - `panel/js/expedientes/directorio.js` (4)
  - `panel/js/agenda/actions/citaState.js` (3 HTML strings; conservar `.onclick =` JS properties)
  - `panel/js/agenda/form/modal.js` (3)
  - `panel/js/app.js` (3)
  - `panel/js/pagos/render/auditoria.js` (2)
  - `panel/js/agenda/render/weeklyTable.js` (1)
  - `panel/js/expedientes/paciente.js` (1)
  - `panel/js/pagos/render/reporte.js` (1)
- **Criterio de terminado**:
  - `0` atributos HTML `on*=` en todo `panel/js/**/*.js`.
  - Conservación de `escapeHtmlText` en todos los `data-*` provenientes de datos clínicos/paciente.
  - Conservación de `btnSolo.onclick` / `btnDelDef.onclick` / `btnReact.onclick` / `swatch.onclick`.
  - `npm run test:syntax` y `npm run test:imports` pasan en verde.

---

## `T4`: Endurecimiento de `_headers` y Cache-Busting `?v=1.05` (`RF-4`)
- **Responsable**: `builder-frontend` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `_headers` (remover `'unsafe-inline'` de `script-src` en `/panel` y `/panel/*`)
  - Sincronización global `?v=1.05` mediante `node scripts/bumpVersion.js 1.05`
- **Criterio de terminado**:
  - `script-src 'self' https://static.cloudflareinsights.com;` sin `'unsafe-inline'` en `/panel` y `/panel/*`.
  - `style-src 'self' 'unsafe-inline' ...`, `frame-src 'none'`, y cabeceras públicas intactas.
  - `npm run test:cachebust` pasa al 100%.

---

## `T5`: Pruebas Automatizadas, Integridad Referencial y Seguridad (`RF-5`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Actualizar `backend/scripts/verifySecurityHeaders.js`
  - Actualizar `backend/scripts/testBlindajeSpec025.js` (aserción de línea 121 adaptada a `data-action` sin `onclick`)
  - Crear `backend/scripts/testCspEstrictoPanelSpec030.js`
  - Registrar en `scripts/runTests.js` (si aplica auto-descubrimiento o listado explícito; verificar primero)
- **Criterio de terminado**:
  - Verificación de 0 handlers inline y 0 `<script>` inline en todo `panel/`.
  - Verificación de cobertura del 100% entre los `data-*action` declarados en `panel/` y los dispatchers de `actionBindings`.
  - Pruebas unitarias con DOM mockeado y pruebas adversarias XSS (`ASR = 0%`).
  - `node backend/scripts/verifySecurityHeaders.js`, `testBlindajeSpec025.js`, `testErgonomiaUxSpec027.js`, `testCspEstrictoPanelSpec030.js` y `npm --prefix backend test` pasan sin regresiones.

---

## Compuerta Final de Release (`devops` + Usuario)
1. Subagente `devops` (`Model: "flash"`) ejecuta `test:syntax`, `test:imports`, `test:cachebust`, `test:secrets`, `test:validators`, `lint`, `verifySecurityHeaders.js`, y `npm --prefix backend test`.
2. Prueba funcional interactiva recomendada en local (`http://127.0.0.1:5500/panel`) verificando consola CSP sin bloqueos ni advertencias en clics de agenda, modales, expedientes, pagos y reportes.
3. Actualización de `overview/session.md`, `overview/tasks.md` y `overview/architecture.md`.
4. Commit y `git push origin main` **exclusivamente tras confirmación humana explícita**.
