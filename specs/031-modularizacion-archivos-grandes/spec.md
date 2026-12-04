# Spec 031 — Descomposición Modular de Archivos > 450 Líneas (Ola 4 — Frente B2)

- **Estado**: Borrador para aprobación (SDD)
- **Fecha**: 2026-12-03
- **Prioridad**: Media-Alta (Mantenibilidad, Cohesión y Deuda Técnica Estructural)
- **Relacionadas**:
  - Spec 010 / Spec 013 / Spec 018 (Modularización inicial del Panel Clínico)
  - Spec 025 / Spec 027 / Spec 028 / Spec 030 (Suites de seguridad, ergonomía, cifrado y CSP estricto)

---

## 1. Contexto y Motivación

Tras completar la **Spec 030** (CSP estricto en `/panel`), un escaneo completo sobre los directorios activos (`panel/js/`, `js/` y `backend/src/`) identifica exactamente **6 archivos fuente que superan las 450 líneas** y concentran múltiples responsabilidades en una misma unidad:

| Archivo | Líneas actuales | Responsabilidades mezcladas |
|---|---:|---|
| `panel/js/agenda/actions/citaState.js` | `817` | Toggles de estado/Zoom + modales de edición/revisión + detección de series/eliminación |
| `panel/js/expedientes/ui/detalleSesion.js` | `741` | Estado/visor de detalle + edición in-situ + generación HTML imprimible/`.txt` |
| `backend/src/controllers/agendaController.js` | `555` | Consultas/alta/estado/cancelación/borrado + edición de citas/series y monto |
| `backend/src/controllers/expedienteController.js` | `495` | Cifrado/descifrado de notas + CRUD notas/búsqueda + directorio/eliminación de pacientes |
| `panel/js/app.js` | `485` | Boot de agenda + buscador global + gestión completa del modal de contraseña |
| `backend/src/services/emailService.js` | `455` | Transporte Resend/aislamiento dev + construcción de plantillas HTML/políticas |

El objetivo de la **Spec 031** es descomponer estos 6 archivos mediante un patrón estricto de **fachada retrocompatible** + submódulos cohesionados y un grafo acíclico de dependencias (DAG), dejando **el 100% de los archivos de código fuente del proyecto en `<= 450` líneas** con **0 regresiones** funcionales ni en contratos de pruebas existentes.

---

## 2. Alcance y Exclusiones

### En Alcance
- Refactorización modular de los 6 archivos `> 450` líneas listados arriba.
- Preservación estricta de todas las firmas exportadas, hooks globales en `window.*`, comportamiento clínico y contratos HTTP/Prisma.
- Eliminación de la duplicación histórica de `abrirModalCambiarPassword` / `cerrarModalCambiarPassword` entre `panel/js/agenda/index.js` y `panel/js/app.js` (§6.10).
- Sincronización uniforme de cache-busting (`?v=1.06`) mediante `node scripts/bumpVersion.js 1.06`.
- Suite automatizada `backend/scripts/testModularidadSpec031.js` que haga cumplir el techo de `<= 450` líneas y la ausencia de ciclos ESM.

### Fuera de Alcance (Explícito)
- Cambios de lógica de negocio, contratos HTTP, esquemas de base de datos Prisma, `_headers` o diseño visual.
- Descomposición de archivos que ya están por debajo de `400` líneas (ej. `weeklyTable.js` 398 L, `modal.js` 393 L, `idleTimer.js` 374 L).

---

## 3. Requisitos Funcionales (Notación EARS)

### `RF-1`: Descomposición Modular de `citaState.js` (`panel/js/agenda/actions/`)
- **EARS**: *WHEN* se ejecuten acciones sobre el estado, edición, revisión de canceladas o eliminación en serie de citas, *THE SYSTEM SHALL* delegar dichas responsabilidades en módulos cohesionados `<= 350` líneas sin ciclos de importación ESM ni ruptura de exportaciones previas desde `citaState.js`.
- **Criterios de comportamiento**:
  - Se crean `panel/js/agenda/actions/citaToggleActions.js` (`getCancelacionesPendientes`, `abrirZoomSesion`, `toggleCompletarCita`, `toggleCancelarCita`, `toggleReactivarCita`, `reactivarCita`) y `panel/js/agenda/actions/citaModalActions.js` (`agendarEnCelda`, `editarCita`, `revisarCitaCancelada`).
  - `panel/js/agenda/actions/citaState.js` conserva `detectarCitasFuturasEnMemoria`, `pedirAlcanceSerie`, `eliminarCita`, `eliminarDefinitivamente`, re-exporta todas las funciones públicas de los submódulos y mantiene sus hooks `window.*`.
  - Se conservan las propiedades DOM `.onclick` requeridas por `testErgonomiaUxSpec027.js` (`btnSolo.onclick`, `btnSerie.onclick`, `btnCancelar.onclick`, `btnEliminar.onclick`, `btnDelDef.onclick`, `btnReact.onclick`) y **0** `window.confirm`.

### `RF-2`: Descomposición Modular de `detalleSesion.js` (`panel/js/expedientes/ui/`)
- **EARS**: *WHEN* el profesional clínico visualice, edite in-situ, imprima o exporte en `.txt` el detalle de una sesión clínica, *THE SYSTEM SHALL* operar mediante submódulos desacoplados `<= 350` líneas preservando intacta la exportación e interfaz pública de `detalleSesion.js` y el aislamiento CSP sin `<iframe>`.
- **Criterios de comportamiento**:
  - Se crean `panel/js/expedientes/ui/detalleExport.js` (generación HTML imprimible `generarHtmlNotaIndividualImprimible` y constructor `.txt`) y `panel/js/expedientes/ui/detalleEdicion.js` (`actualizarBotonesBarraDetalle`, `editarNotaDesdeDetalle`, `guardarEdicionInSituDetalle`, `cancelarEdicionInSituDetalle`).
  - `panel/js/expedientes/ui/detalleSesion.js` actúa como orquestador y fachada (`abrirDetalleSesion`, `cerrarDetalleSesion`, `toggleAgrandarDetalleSesion`, `mostrarAvisoPopupBloqueado`, `export function abrirVentanaImpresion(htmlDoc)` vía `window.open`, `imprimirNotaIndividual`, `imprimirNotaActualDetalle`, `descargarNotaIndividualTxt`, `descargarNotaActualTxt`, y re-exportaciones), sin `<iframe>` (cumpliendo `testBlindajeSpec025.js`).

### `RF-3`: Descomposición Modular de `app.js` y Consolidación del Modal de Contraseña
- **EARS**: *WHEN* el panel clínico inicialice la agenda, ejecute el buscador global o gestione el cambio de contraseña in-app, *THE SYSTEM SHALL* encapsular la lógica de contraseña en un módulo ESM dedicado (`panel/js/agenda/ui/passwordModal.js`) reduciendo `panel/js/app.js` a `<= 350` líneas sin afectar su ejecución clásica ni en `node:vm`.
- **Criterios de comportamiento**:
  - `panel/js/agenda/ui/passwordModal.js` (`<= 200` L) implementa `abrirModalCambiarPassword` (con `await asegurarModal` §6.10), `cerrarModalCambiarPassword`, `toggleVerPassword` y `guardarCambioPassword`.
  - `panel/js/agenda/index.js` importa, exporta y expone en `window.*` las 4 funciones de contraseña, eliminando la definición duplicada que coexistía entre `agenda/index.js` y `app.js` (Regla §6.10).
  - `panel/js/app.js` conserva `iniciarApp`, `initAgenda`, `filtrarCitasEnTabla`, `irAFechaDeCita` (con guarda `typeof window.irAFechaDeCita !== 'function'`), `limpiarBusqueda` y `logout` (vía módulo/compatibilidad) compatible con `vm.runInContext` en Specs 027/028/030.

### `RF-4`: Descomposición Modular de `agendaController.js` (`backend/src/controllers/`)
- **EARS**: *WHEN* Express despache rutas de edición o actualización de monto de citas (`/api/agenda/citas/:id`, `/monto`), *THE SYSTEM SHALL* servirlas desde un controlador modular separado preservando íntegramente `module.exports` de `agendaController.js` (`<= 360` líneas por archivo).
- **Criterios de comportamiento**:
  - Se extrae `backend/src/controllers/agendaEdicionController.js` (`construirUpdatePacienteCita`, `editarCita`, `actualizarMontoCita`).
  - `backend/src/controllers/agendaController.js` conserva `obtenerCitas`, `actualizarEstadoCita`, `actualizarEstadoPago`, `crearCita`, `cancelarCita`, `eliminarCita` y re-exporta `editarCita` y `actualizarMontoCita` preservando compatibilidad 100% con `backend/src/routes/agenda.js` y pruebas de integración.

### `RF-5`: Descomposición Modular de `expedienteController.js` y `emailService.js`
- **EARS**: *WHEN* la API gestione directorios/expedientes de pacientes o envíe correos transaccionales, *THE SYSTEM SHALL* delegar el directorio de pacientes y las plantillas HTML de correo en módulos dedicados con archivos `<= 350` líneas y cero ruptura de `require(...)`.
- **Criterios de comportamiento**:
  - Se extrae `backend/src/controllers/directorioPacientesController.js` (`listarDirectorioPacientes`, `eliminarPaciente`, junto con utilidad/helpers compartidos para `expedienteController.js` si aplica), y `expedienteController.js` re-exporta los 7 handlers esperados por `routes/expedientes.js` y tests (`RF-2` de Spec 028 NOM-004).
  - Se extrae `backend/src/services/emailTemplates.js` (`construirPlantillaBase`, `construirBloquePoliticasEmail`, constructores HTML de confirmación/aviso/contacto), mientras `emailService.js` (`<= 280` L) conserva el transporte `enviarEmailResend`, el aislamiento dev (`esDominioFicticio`, etc.) y re-exporta todas sus funciones públicas (`enviarEmailResend`, `construirPlantillaBase`, `construirBloquePoliticasEmail`, `enviarConfirmacionPaciente`, `enviarAvisoLaura`, `enviarMensajeContacto`).

### `RF-6`: Guardia Estructural de Modularidad, Cache-Busting `?v=1.06` y No-Regresión
- **EARS**: *WHEN* se ejecuten las pruebas automatizadas del proyecto tras cualquier edición, *THE SYSTEM SHALL* validar que el 100% de los archivos `.js`/`.mjs` activos bajo `panel/js/`, `js/` y `backend/src/` midan `<= 450` líneas, formen un grafo ESM libre de ciclos, mantengan versiones `?v=1.06` uniformes y superen toda la suite existente sin regresiones.
- **Criterios de comportamiento**:
  - Cache-busting sincronizado uniformemente a `?v=1.06` (`node scripts/bumpVersion.js 1.06`).
  - Creación de `backend/scripts/testModularidadSpec031.js` autodescubierto por `backend/scripts/runTests.js`.

---

## 4. Criterios de Aceptación y Trazabilidad

| Req | Criterio de Verificación | Evidencia Esperada |
|---|---|---|
| `RF-1` | `citaState.js`, `citaToggleActions.js` y `citaModalActions.js` `<= 350` L; re-exports + `.onclick` + 0 `confirm` intactos | `testErgonomiaUxSpec027.js`, `testSeguridadClinicaSpec028.js`, `testModularidadSpec031.js` |
| `RF-2` | `detalleSesion.js`, `detalleExport.js` y `detalleEdicion.js` `<= 350` L; `abrirVentanaImpresion` exportada y 0 `iframe` | `testBlindajeSpec025.js`, `testCspEstrictoPanelSpec030.js`, `testModularidadSpec031.js` |
| `RF-3` | `app.js` `<= 350` L y `passwordModal.js` `<= 200` L; sin duplicación §6.10; compatible con `vm.runInContext` | `testErgonomiaUxSpec027.js`, `testSeguridadClinicaSpec028.js`, `testCspEstrictoPanelSpec030.js` |
| `RF-4` | `agendaController.js` y `agendaEdicionController.js` `<= 360` L; paridad total de exports y tests de integración | `testCifradoNotasCitasSpec028.js`, `testSeguridadClinicaSpec028.js`, `npm --prefix backend test` |
| `RF-5` | `expedienteController.js`, `directorioPacientesController.js`, `emailService.js`, `emailTemplates.js` `<= 350` L; paridad exports | `testAuditoriaYRevocacionJwtSpec028.js`, `testRecordatoriosConfigSpec028.js`, `testAislamientoEmail.js` |
| `RF-6` | 0 archivos `> 450` L en `panel/js/`, `js/` y `backend/src/`; 0 ciclos ESM; `?v=1.06` uniforme; suite `100%` en verde | `testModularidadSpec031.js`, pre-vuelo `devops`, dictamen **`✅ APROBADO`** de `auditor-calidad` |
