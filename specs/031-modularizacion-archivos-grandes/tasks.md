# Tareas Atómicas — Spec 031: Descomposición Modular de Archivos > 450 Líneas

> Gobernanza SDD Multiagente: Cada tarea atómica se delega al subagente builder correspondiente y es auditada en **modo estricto de solo lectura** por `auditor-calidad` (`pro`) antes de avanzar a la siguiente tarea.

---

## `T1`: Modularización de `panel/js/agenda/actions/citaState.js` (`RF-1`)
- **Responsable**: `builder-frontend` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `panel/js/agenda/actions/citaToggleActions.js` (`<= 350` L)
  - Crear `panel/js/agenda/actions/citaModalActions.js` (`<= 350` L)
  - Actualizar fachada `panel/js/agenda/actions/citaState.js` (`<= 350` L)
  - *(Usar `?v=1.05` en todos los imports ESM nuevos hasta `T6`.)*
- **Criterio de terminado**:
  - `0` ciclos ESM (`citaState.js` → `citaModalActions.js` → `citaToggleActions.js`).
  - Re-exportación total y preservación de `window.*`, `.onclick` de modal y `0` `window.confirm` / `0` atributos inline `on*=`.
  - Pasan `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `testErgonomiaUxSpec027.js`, `testSeguridadClinicaSpec028.js`, `testCspEstrictoPanelSpec030.js`.

---

## `T2`: Modularización de `panel/js/expedientes/ui/detalleSesion.js` (`RF-2`)
- **Responsable**: `builder-frontend` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `panel/js/expedientes/ui/detalleExport.js` (`<= 350` L)
  - Crear `panel/js/expedientes/ui/detalleEdicion.js` (`<= 350` L)
  - Actualizar fachada `panel/js/expedientes/ui/detalleSesion.js` (`<= 350` L)
- **Criterio de terminado**:
  - `0` ciclos ESM, `0` referencias a `iframe`, `0` inline `on*=`, `export function abrirVentanaImpresion` conservada en `detalleSesion.js`.
  - Pasan `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `testBlindajeSpec025.js`, `testCspEstrictoPanelSpec030.js`.

---

## `T3`: Modularización de `panel/js/app.js` y `passwordModal.js` (`RF-3`)
- **Responsable**: `builder-frontend` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `panel/js/agenda/ui/passwordModal.js` (`<= 200` L) con `await asegurarModal(...)` (§6.10)
  - Actualizar `panel/js/agenda/index.js` (importar, exportar y exponer en `window.*` las 4 funciones de contraseña eliminando la copia local duplicada)
  - Actualizar `panel/js/app.js` (`<= 350` L), preservando su ejecución como script clásico y compatibilidad `node:vm`
- **Criterio de terminado**:
  - Eliminación completa de la duplicación §6.10 en cambio de contraseña.
  - Pasan `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `testErgonomiaUxSpec027.js`, `testSeguridadClinicaSpec028.js`, `testCspEstrictoPanelSpec030.js`.

---

## `T4`: Modularización de `backend/src/controllers/agendaController.js` (`RF-4`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `backend/src/controllers/agendaEdicionController.js` (`<= 360` L)
  - Actualizar fachada `backend/src/controllers/agendaController.js` (`<= 360` L) re-exportando `editarCita` y `actualizarMontoCita`
- **Criterio de terminado**:
  - Paridad 100% de exports y comportamiento HTTP/Prisma/AES-256-GCM/NOM-004.
  - Pasan `npm --prefix backend run lint`, `testCifradoNotasCitasSpec028.js`, `testSeguridadClinicaSpec028.js`.

---

## `T5`: Modularización de `expedienteController.js` y `emailService.js` (`RF-5`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `backend/src/controllers/directorioPacientesController.js` (`<= 350` L)
  - Actualizar fachada `backend/src/controllers/expedienteController.js` (`<= 350` L)
  - Crear `backend/src/services/emailTemplates.js` (`<= 300` L)
  - Actualizar fachada `backend/src/services/emailService.js` (`<= 280` L) re-exportando `construirPlantillaBase`, `construirBloquePoliticasEmail` y los envíos
- **Criterio de terminado**:
  - Paridad 100% de exports y compatibilidad con `testAuditoriaYRevocacionJwtSpec028.js`, `testRecordatoriosConfigSpec028.js`, `testAislamientoEmail.js`, `previewEmails.js` y `npm --prefix backend run lint`.

---

## `T6`: Cache-Busting `?v=1.06`, Suite `testModularidadSpec031.js` y Compuertas (`RF-6`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría Final**: `auditor-calidad` (`Model: "pro"`, solo lectura) + `devops` (`Model: "flash"`)
- **Archivos**:
  - Ejecutar `node scripts/bumpVersion.js 1.06`
  - Crear `backend/scripts/testModularidadSpec031.js`
- **Criterio de terminado**:
  - `0` archivos `> 450` líneas en `panel/js/`, `js/` y `backend/src/`.
  - `0` dependencias circulares ESM (`DFS`), paridad 100% de fachadas, `100%` de compuertas DevOps (`syntax`, `imports`, `cachebust`, `secrets`, `validators`, `lint`, `verifySecurityHeaders.js`, `npm --prefix backend test`) en verde antes de solicitar autorización para commit/push.
