# Plan Técnico — Spec 031: Descomposición Modular de Archivos > 450 Líneas

## 1. Estrategia Arquitectónica (Patrón Fachada + Grafo Acíclico DAG)

Toda descomposición en **Spec 031** sigue dos invariantes estrictos para garantizar **0 regresiones** y **0 ciclos ESM**:
1. **Patrón Fachada Retrocompatible**: El módulo original mantiene su ruta física, sus mismas exportaciones (`export { ... }` / `module.exports`) y sus mismos efectos secundarios esperados por consumidores y tests existentes (`testBlindajeSpec025.js`, `testErgonomiaUxSpec027.js`, `testSeguridadClinicaSpec028.js`, `testRecordatoriosConfigSpec028.js`, `testAislamientoEmail.js`, etc.).
2. **Grafo Acíclico Estricto (DAG)**: Los submódulos extraídos son hojas o capas inferiores; **ningún submódulo hijo puede importar a la fachada padre**. Cuando un submódulo hijo requiere invocar una acción de la fachada padre (ej. abrir detalle tras editar o eliminar desde el modal de edición), se inyecta mediante objeto de callbacks/contexto o fallback controlado en `window.*`.

> **Regla crítica de cache-busting durante ejecución**: Durante `T1`–`T3`, todos los `import` relativos nuevos en `panel/js/` deben usar `?v=1.05` (versión actual en `main`) para no romper `npm run test:cachebust` entre tareas. En `T6`, `node scripts/bumpVersion.js 1.06` sincroniza de forma atómica el 100% de referencias a `?v=1.06`.

---

## 2. Mapa de Descomposición por Tarea y Presupuesto de Líneas

### `T1` — `panel/js/agenda/actions/citaState.js` (817 L → 3 archivos `<= 330` L)
```text
panel/js/agenda/actions/
├── citaToggleActions.js   (~230 L)  [hoja] getCancelacionesPendientes, abrirZoomSesion, toggleCompletarCita, toggleCancelarCita, toggleReactivarCita, reactivarCita
├── citaModalActions.js    (~310 L)  [importa de citaToggleActions.js?v=1.05] agendarEnCelda, editarCita, revisarCitaCancelada
└── citaState.js           (~290 L)  [fachada] detectarCitasFuturasEnMemoria, pedirAlcanceSerie, eliminarCita, eliminarDefinitivamente + re-exports + window.*
```
- **Manejo anti-ciclo**: En `revisarCitaCancelada`, `btnReact.onclick` usa `reactivarCita` importado de `./citaToggleActions.js?v=1.05`; `btnDelDef.onclick` y `btnEliminar.onclick` invocan `callbacks.onEliminarDefinitivo?.(cita.id)` / `callbacks.onEliminar?.(cita.id, e)` con fallback `window.eliminarDefinitivamente` / `window.eliminarCita` (y `citaState.js` re-envuelve/pasa los handlers si hace falta). Así `citaModalActions.js` NO importa `citaState.js`.
- **Preservación de contratos**: `testErgonomiaUxSpec027.js` importa `panel/js/agenda/actions/citaState.js` directo → encuentra intactas `getCancelacionesPendientes`, `toggleCancelarCita`, `toggleReactivarCita`, `pedirAlcanceSerie`, `eliminarDefinitivamente`, `detectarCitasFuturasEnMemoria`, `editarCita`, `revisarCitaCancelada`, `btnSolo.onclick =`, `btnCancelar.onclick =` y cero `window.confirm`.
- **Preservación CSP (Spec 030)**: Los HTML strings generados dentro de `citaModalActions.js` conservan exactamente `data-action="cerrar-modal-cita"` y `data-action="eliminar-cita-modal"` (cero `onclick=`).

### `T2` — `panel/js/expedientes/ui/detalleSesion.js` (741 L → 3 archivos `<= 320` L)
```text
panel/js/expedientes/ui/
├── detalleExport.js   (~270 L)  [hoja] construirTextoNotaIndividual, generarHtmlNotaIndividualImprimible
├── detalleEdicion.js  (~210 L)  [hoja] actualizarBotonesBarraDetalle, editarNotaDesdeDetalle, guardarEdicionInSituDetalle, cancelarEdicionInSituDetalle
└── detalleSesion.js   (~290 L)  [fachada] estado activo (notaActivaDetalleId, esDetalleMaximizado, esModoEdicionDetalle), abrirDetalleSesion, cerrarDetalleSesion, toggleAgrandarDetalleSesion, mostrarAvisoPopupBloqueado, abrirVentanaImpresion, imprimirNota*, descargarNota* + re-exports + window.*
```
- **Manejo anti-ciclo**: `detalleEdicion.js` recibe estado/callbacks vía parámetro opcional `ctx` (y lee `window.notaActivaDetalleId` / callback registrado por `detalleSesion.js` al invocarse `actualizarBotonesBarraDetalle`, `editarNotaDesdeDetalle`, etc.) sin importar `detalleSesion.js`.
- **Preservación de contratos**: `testBlindajeSpec025.js:L132-138` exige que `detalleSesion.js` exporte `abrirVentanaImpresion`, utilice `window.open` y contenga **0 referencias a `iframe`**. Todo ello permanece en `detalleSesion.js`. Los botones renderizados en `detalleEdicion.js` conservan exactamente `data-action` y `data-submit-action` de Spec 030.

### `T3` — `panel/js/app.js` (485 L) + `panel/js/agenda/ui/passwordModal.js` (`<= 175` L)
```text
panel/js/agenda/ui/passwordModal.js   (~170 L)  abrirModalCambiarPassword (§6.10 await asegurarModal), cerrarModalCambiarPassword, toggleVerPassword, guardarCambioPassword
panel/js/agenda/index.js              (~235 L)  importa de ./ui/passwordModal.js?v=1.05, exporta y asigna window.* (sin copia duplicada local)
panel/js/app.js                       (~330 L)  script clásico: iniciarApp, initAgenda, leerNotasCita, normalizarTexto, filtrarCitasEnTabla, irAFechaDeCita, limpiarBusqueda (y fallback limpio sin el bloque ~155L de contraseña)
```
- **Impacto positivo adicional (§6.10)**: En `panel/js/agenda/index.js` L94–124 existían definiciones duplicadas de `abrirModalCambiarPassword` / `cerrarModalCambiarPassword` respecto a `panel/js/app.js` L331–364. Al extraer las 4 funciones a `passwordModal.js` y registrarlas en `window.*` dentro de `agenda/index.js`, se elimina esa duplicación histórica respetando §6.10.
- **Compatibilidad `node:vm` en tests**: Se verifica explícitamente que `testErgonomiaUxSpec027.js`, `testSeguridadClinicaSpec028.js` y `testCspEstrictoPanelSpec030.js` evalúan `app.js` con `vm.runInContext` — `app.js` mantiene `iniciarApp`, `initAgenda`, `filtrarCitasEnTabla`, `irAFechaDeCita`, `limpiarBusqueda` sin sintaxis `import`/`export` de módulo ES.

### `T4` — `backend/src/controllers/agendaController.js` (555 L → 2 archivos `<= 350` L)
```text
backend/src/controllers/
├── agendaEdicionController.js   (~265 L)  construirUpdatePacienteCita, editarCita, actualizarMontoCita
└── agendaController.js          (~335 L)  obtenerCitas, actualizarEstadoCita, actualizarEstadoPago, crearCita, cancelarCita, eliminarCita + re-exportación de editarCita y actualizarMontoCita
```
- `agendaController.js` importa `{ editarCita, actualizarMontoCita }` desde `./agendaEdicionController` y los incluye en `module.exports`, manteniendo compatibilidad total con `backend/src/routes/agenda.js` y pruebas.

### `T5` — `expedienteController.js` (495 L) y `emailService.js` (455 L)
1. **Controlador de Expedientes y Directorio (`<= 340` L c/u)**:
   ```text
   backend/src/controllers/
   ├── directorioPacientesController.js   (~170 L)  listarDirectorioPacientes, eliminarPaciente (usa helper compartido si aplica)
   └── expedienteController.js            (~340 L)  descifrarExpediente, cifrarPayloadExpediente, obtenerExpedientePaciente, crearNotaExpediente, editarNotaExpediente, buscarEnExpediente, eliminarNotaExpediente + re-exporta listarDirectorioPacientes y eliminarPaciente
   ```
   *(Verificar durante `T5` que `expedienteController.js` quede estrictamente `<= 360` L; los 2 handlers de directorio + helper suman ~150 L, dejando `expedienteController.js` en ~345 L.)*
2. **Servicio y Plantillas de Email (`<= 280` L c/u)**:
   ```text
   backend/src/services/
   ├── emailTemplates.js   (~250 L)  escapeHtml, construirPlantillaBase, construirBloquePoliticasEmail, construirHtmlConfirmacionPaciente, construirHtmlAvisoLaura, construirHtmlMensajeContacto
   └── emailService.js     (~240 L)  esDominioFicticio, enviarEmailResend, enviarConfirmacionPaciente, enviarAvisoLaura, enviarMensajeContacto + re-exporta construirPlantillaBase y construirBloquePoliticasEmail
   ```
   - `emailService.js` mantiene re-exportadas TODAS las claves públicas actuales (`enviarEmailResend`, `construirPlantillaBase`, `construirBloquePoliticasEmail`, `enviarConfirmacionPaciente`, `enviarAvisoLaura`, `enviarMensajeContacto`) consumidas por `testRecordatoriosConfigSpec028.js`, `testSeguridadClinicaSpec028.js`, `testAislamientoEmail.js`, `sendTestEmail.js`, `previewEmails.js` y controladores.

### `T6` — Cache-Busting `?v=1.06`, `testModularidadSpec031.js` y Pre-Vuelo
- Ejecutar `node scripts/bumpVersion.js 1.06`.
- Crear `backend/scripts/testModularidadSpec031.js` verificando:
  1. **Techo de `<= 450` líneas**: ningún archivo `.js`/`.mjs` en `panel/js/`, `js/` y `backend/src/` supera `450` líneas (`0` excepciones).
  2. **Detección DFS de ciclos ESM**: análisis del grafo de `import` en `panel/js/**/*.js` garantizando **0 dependencias circulares**.
  3. **Paridad de exportaciones de fachadas**: verificar exports reales de `citaState.js`, `detalleSesion.js`, `agenda/index.js` + `passwordModal.js`, `agendaController.js`, `expedienteController.js` y `emailService.js`.
  4. **Invariantes CSP y seguridad preservados**: `0` `on*=` en plantillas HTML, `0` `iframe` en `detalleSesion`/`detalleExport`/`detalleEdicion`, `0` `window.confirm` en acciones de citas, y sintaxis clásica válida en `app.js`.
- Ejecutar suite completa: `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `npm run test:validators`, `npm --prefix backend run lint`, `node backend/scripts/verifySecurityHeaders.js` y `npm --prefix backend test`.
