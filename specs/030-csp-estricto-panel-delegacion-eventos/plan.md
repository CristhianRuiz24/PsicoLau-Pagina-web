# Plan Técnico — Spec 030: CSP Estricto en `/panel` y Delegación Universal de Eventos

## 1. Arquitectura de Delegación Centralizada

Para cumplir con **CSP `script-src 'self' https://static.cloudflareinsights.com;`** sin `'unsafe-inline'` en `/panel` y `/panel/*`, manteniendo archivos pequeños, cohesivos y alineados con la siguiente ola de modularización (Spec 031), la capa de eventos se organiza bajo `panel/js/agenda/ui/`:

```
panel/js/agenda/ui/
├── actionBindings.js                (< 90 líneas)  Orquestador idempotente: initActionBindings(doc = document)
└── bindings/
    ├── agendaBindings.js            (< 210 líneas) Clics de agenda, citas, modal nueva cita, notas semanales, WhatsApp, auth
    ├── expedientesPagosBindings.js  (< 210 líneas) Clics de directorio, expediente, notas clínicas, detalle de sesión, auditoría y reporte
    └── formsInputsBindings.js       (< 180 líneas) Backdrops, input, change y submit delegados en todo /panel
```

### Ciclo de Vida e Idempotencia
1. `panel/js/agenda/index.js` importa `initActionBindings` desde `./ui/actionBindings.js?v=1.05` y lo invoca dentro de `inicializarAgendaModulos()` (que corre tras `DOMContentLoaded` o inmediatamente si `document.readyState !== 'loading'`).
2. `actionBindings.js` mantiene un `const initializedDocs = new WeakSet();`. Si `initializedDocs.has(doc)`, retorna sin duplicar listeners; en caso contrario, registra 4 listeners sobre `doc`:
   - `doc.addEventListener('click', (event) => handleDocumentClick(event))`
   - `doc.addEventListener('change', (event) => manejarEventoChange(event))`
   - `doc.addEventListener('input', (event) => manejarEventoInput(event))`
   - `doc.addEventListener('submit', (event) => manejarEventoSubmit(event))`
3. **Orden de resolución en `click`**:
   - Paso A (Backdrop): Si `event.target?.dataset?.backdropAction` existe (`event.target === el` garantizado porque la lectura es directa sobre `event.target`, no `closest`), ejecutar `manejarBackdrop(event.target.dataset.backdropAction, event)` y retornar.
   - Paso B (Acción explícita): `const actionEl = event.target?.closest?.('[data-action]');` Si no existe, retornar.
   - Paso C (Bloqueo de celda padre): Si `actionEl.dataset.action === 'stop-propagation'`, llamar `event.stopPropagation()` y retornar.
   - Paso D (Si `actionEl.dataset.stopPropagation === 'true'`), llamar `event.stopPropagation()`.
   - Paso E: Despachar `actionEl.dataset.action` a `manejarAccionAgenda(action, actionEl.dataset, event, actionEl)` o `manejarAccionExpedientesYPagos(action, actionEl.dataset, event, actionEl)`.
4. **Resolución segura de funciones lazy-loaded**:
   - Funciones ya importadas en `agenda/index.js` o `pagos/index.js` / `whatsapp.js` pueden llamarse vía `window.<fn>` (respetando la interfaz pública existente del panel) o imports directos cuando no creen dependencias circulares.
   - Para funciones del submódulo `expedientes` (cargado lazy vía `import('../expedientes/index.js')` cuando se abre el directorio o un expediente), `expedientesPagosBindings.js` usa helper `callWindowFn(name, ...args)` para acciones ya montadas dentro de modales cargados (ej. `cerrarModalExpediente`, `guardarNotaExpediente`) y delega las entradas principales (`abrirDirectorioExpedientes`, `abrirExpedientePorId`, `abrirExpedientePorCita`) a las funciones globales/wrappers de `agenda/index.js` que hacen el dynamic import.

---

## 2. Convención Oficial de Atributos Declarativos (`data-*`)

| Evento | Atributo Declarativo | Argumentos típicos en `dataset` |
|---|---|---|
| `click` | `data-action="<kebab-case>"` | `data-id`, `data-paciente-id`, `data-fecha`, `data-hora`, `data-delta`, `data-dias`, `data-tipo`, `data-estado`, `data-filtro`, `data-input-id`, `data-icon-id`, `data-nombre`, `data-citas-count`, `data-es-cancelada`, `data-stop-propagation="true"` |
| `click` (solo overlay) | `data-backdrop-action="<kebab-case>"` | Se ejecuta únicamente si `event.target === backdropEl` |
| `input` | `data-input-action="<kebab-case>"` | Lee `el.value` |
| `change` | `data-change-action="<kebab-case>"` | Lee `el.value` o `el.checked` |
| `submit` | `data-submit-action="<kebab-case>"` | Invoca handler pasando `event` |

> **Nota sobre `#nc_nombre`**: Conserva dos acciones en el mismo `<input>` (`data-input-action="manejar-input-nombre-paciente"` y `data-change-action="manejar-input-nombre-paciente"`) para cubrir tanto escritura como selección desde `<datalist>`.
> **Nota sobre `formNuevaCita`**: Ya usa `initSubmitHandler()` en `panel/js/agenda/form/submitHandler.js` mediante `document.addEventListener('submit', ...)` filtrando `e.target.id === 'formNuevaCita'`, por lo que NO tenía `onsubmit` y se mantiene sin cambios duplicados.

---

## 3. Catálogo Completo de Migración (21 Archivos, 136 Handlers)

### A. HTML y Partials (10 archivos — 86 handlers)

1. **`panel/agenda.html` (27)**
   - `#busquedaInput`: `oninput="filtrarCitasEnTabla(this.value)"` → `data-input-action="filtrar-citas-tabla"`
   - `#btnLimpiarBusqueda`: `onclick="limpiarBusqueda()"` → `data-action="limpiar-busqueda"`
   - Botones de cabecera: `abrir-directorio-expedientes`, `abrir-reporte-mensual`, `abrir-auditoria-pagos`, `abrir-datos-pago`, `abrir-config-recordatorios`, `toggle-notas-semana`, `abrir-cambiar-password`
   - Navegación semanal: `cambiar-semana` (`data-delta="-1"` / `data-delta="1"`), `ir-hoy`
   - `#pillPorPagar`: `abrir-auditoria-pagos`
   - Filtros: `set-filtro-dias` (`data-dias="5"` / `data-dias="7"`)
   - Toolbar: `abrir-modal-cita`, `init-agenda`
   - Modal Reporte Mensual: `cerrar-reporte-mensual` (×2), `cambiar-mes-reporte` (`data-delta="-1"` / `data-delta="1"`), `data-change-action="actualizar-periodo-reporte"` (`#reporteSelectMes`, `#reporteSelectAnio`), `ir-mes-actual-reporte`, `copiar-reporte-contadora`, `descargar-reporte-csv`, `imprimir-reporte-mensual`
   *(El botón `Cerrar Sesión` `#btnLogout` ya usa listener o mantiene su hook en `app.js`; verificar no introducir regresiones.)*

2. **`panel/partials/modals/modal-nueva-cita.html` (17)**
   - Cerrar (×2): `data-action="cerrar-modal-cita"`
   - Tabs tipo (×4): `data-action="seleccionar-tipo-registro"` + `data-tipo="CITA|EVALUACION|GRUPAL|BLOQUEO"`
   - `#nc_nombre`: `data-input-action="manejar-input-nombre-paciente"` + `data-change-action="manejar-input-nombre-paciente"`
   - `#nc_prefijo`: `data-change-action="actualizar-placeholder-telefono"`
   - Cortesía: `data-action="establecer-monto-cortesia"`
   - Grupal (`#nc_cuota_persona`, `#nc_num_participantes`): `data-input-action="calcular-total-grupal"`
   - `#nc_repetir`: `data-change-action="toggle-opciones-recurrencia"`
   - Estados (×3): `data-action="seleccionar-estado-modal"` + `data-estado="PENDIENTE|REALIZADA|CANCELADA"`
   - `#btnEliminarModal`: `data-action="eliminar-cita-modal"`

3. **`panel/partials/modals/modal-expediente-paciente.html` (11)**
   - Volver (×2): `data-action="volver-directorio-expedientes"`
   - Expandir: `data-action="toggle-maximizar-expediente"`
   - Nueva nota: `data-action="mostrar-formulario-nota"`
   - Cerrar (×2): `data-action="cerrar-modal-expediente"`
   - Buscador notas: `data-input-action="buscar-notas-expediente"`
   - Ocultar form (×2): `data-action="ocultar-formulario-nota"`
   - `#formNotaExpediente`: `data-submit-action="guardar-nota-expediente"`
   - `#btnEliminarExpedienteModal`: `data-action="eliminar-paciente-expediente-activo"` (el handler en JS valida `getPacienteActivoExpediente()` antes de invocar `eliminarPacienteDirectorio`)

4. **`panel/partials/modals/modal-cambiar-password.html` (7)**
   - Backdrop `#modalCambiarPassword`: `data-backdrop-action="cerrar-cambiar-password"`
   - Cerrar (×2): `data-action="cerrar-cambiar-password"`
   - `#formCambiarPassword`: `data-submit-action="guardar-cambio-password"`
   - Toggle ver password (×3): `data-action="toggle-ver-password"` + `data-input-id="..."` + `data-icon-id="..."`

5. **`panel/partials/modals/modal-detalle-sesion.html` (6)**
   - `imprimir-nota-actual-detalle`, `descargar-nota-actual-txt`, `editar-nota-desde-detalle`, `toggle-agrandar-detalle-sesion`, `cerrar-detalle-sesion` (×2)

6. **`panel/partials/modals/modal-auditoria-pagos.html` (5)**
   - Cerrar (×2): `data-action="cerrar-auditoria-pagos"`
   - Filtros (×2): `data-action="cambiar-filtro-auditoria"` + `data-filtro="SEMANA|TODAS"`
   - Configurar datos bancarios: `data-action="abrir-datos-pago-desde-auditoria"` (cierra auditoría y abre datos de pago)

7. **`panel/partials/modals/modal-config-recordatorios.html` (4)**
   - Backdrop `#modalConfigRecordatorios`: `data-backdrop-action="cerrar-config-recordatorios"`
   - Cerrar (×2): `data-action="cerrar-config-recordatorios"`
   - `#formConfigRecordatorios`: `data-submit-action="guardar-config-recordatorios"`

8. **`panel/partials/modals/modal-datos-pago.html` (3)**
   - Cerrar (×2): `data-action="cerrar-datos-pago"`
   - `#formDatosPago`: `data-submit-action="guardar-datos-pago"`

9. **`panel/partials/modals/modal-directorio-expedientes.html` (3)**
   - Cerrar (×2): `data-action="cerrar-directorio-expedientes"`
   - `#busquedaDirectorioInput`: `data-input-action="filtrar-directorio-expedientes"`

10. **`panel/partials/modals/modal-notas-semana.html` (3)**
    - Cerrar / Listo (×2): `data-action="toggle-notas-semana"`
    - `#textoNotasConsultorio`: `data-input-action="guardar-notas-consultorio"`

### B. Plantillas HTML dentro de JS (11 archivos — 50 handlers)

1. **`panel/js/agenda/render/appointmentCard.js` (13)**
   - Contenedor `.cita-block`: `data-action="stop-propagation"`
   - Botones de tarjeta con `data-id="${Number(cita.id)}"`: `toggle-reactivar-cita` (×2), `abrir-expediente-por-cita` (×2), `toggle-completar-cita`, `toggle-cancelar-cita`, `abrir-zoom-sesion`, `enviar-whatsapp-recordatorio`, `enviar-whatsapp-cobro`, `editar-cita`, `eliminar-cita`, `toggle-pago-directo`. Todos los botones dentro de `.cita-block` llevan implícito o explícito el aislamiento frente a `<td class="slot-cell">` porque `closest('[data-action]')` detiene la resolución en el botón.

2. **`panel/js/expedientes/ui/detalleSesion.js` (10)**
   - Botones barra edición y lectura: `guardar-edicion-detalle-submit` (o `type="submit"` + click trigger `requestSubmit()` en `#formEdicionInSituDetalle`!), `cancelar-edicion-detalle` (×2), `toggle-agrandar-detalle-sesion` (×2), `imprimir-nota-actual-detalle`, `descargar-nota-actual-txt`, `editar-nota-desde-detalle`, `cerrar-detalle-sesion`, `data-submit-action="guardar-edicion-detalle"`.

3. **`panel/js/expedientes/render/notasList.js` (9)**
   - `mostrar-formulario-nota`, y sobre cada tarjeta de nota con `data-id="${Number(nota.id)}"`: `abrir-detalle-sesion` (×4), `imprimir-nota-individual`, `descargar-nota-individual-txt`, `editar-nota-expediente-modal`, `eliminar-nota-expediente-confirm`.

4. **`panel/js/expedientes/directorio.js` (4)**
   - `.directorio-card`: `data-action="abrir-expediente-por-id"` `data-id="${pacienteId}"`
   - `.btn-ver-expediente-directorio`: `data-action="abrir-expediente-por-id"` `data-id="${pacienteId}"` `data-stop-propagation="true"`
   - `.btn-borrar-paciente-directorio` (×2): `data-nombre="${escapeHtmlText(p.nombre)}"` `data-action="eliminar-paciente-directorio"` `data-id="${pacienteId}"` `data-citas-count="${numCitas}"` `data-stop-propagation="true"`
   *(Preserva exactamente el blindaje XSS de Spec 025 sin literales JS.)*

5. **`panel/js/agenda/actions/citaState.js` (3 en HTML strings) & `panel/js/agenda/form/modal.js` (3)**
   - Reemplazar `onclick="cerrarModal()"` → `data-action="cerrar-modal-cita"` y `onclick="eliminarCita(...)"` → `data-action="eliminar-cita-modal"`.
   - **CRÍTICO**: Mantener intactos `btnEliminar.onclick`, `btnDelDef.onclick`, `btnReact.onclick`, `btnSolo.onclick`, `btnSerie.onclick`, `btnCancelar.onclick` en `citaState.js` y `swatch.onclick` / `customPicker.oninput` en `colors.js` (son asignaciones de propiedad DOM JS, válidas bajo CSP estricto y cubiertas por `testErgonomiaUxSpec027.js`).

6. **`panel/js/app.js` (3)**
   - Resultado paciente: `data-action="abrir-expediente-por-id"` `data-id="${Number(p.id)}"`
   - Botón jump expediente: `data-action="abrir-expediente-por-id"` `data-id="${Number(c.paciente.id)}"` `data-stop-propagation="true"`
   - Resultado cita: `data-action="${esCancelada ? 'revisar-cita-cancelada' : 'ir-a-fecha-cita'}"` `data-id="${Number(c.id)}"` `data-fecha="${escapeHtml(c.fechaHora || '')}"`

7. **`panel/js/pagos/render/auditoria.js` (2)**: `enviar-whatsapp-cobro` y `toggle-pago-auditoria` con `data-id="${Number(c.id)}"`.

8. **`panel/js/agenda/render/weeklyTable.js` (1)**: `<td class="slot-cell" data-action="agendar-en-celda" data-fecha="${fechaStr}" data-hora="${horaStr}">`.

9. **`panel/js/expedientes/paciente.js` (1)**: `data-nombre="${escapeHtmlText(paciente.nombre)}" data-action="eliminar-paciente-directorio" data-id="${Number(paciente.id)}" data-citas-count="0"`.

10. **`panel/js/pagos/render/reporte.js` (1)**: `data-action="toggle-pago-reporte" data-id="${Number(c.id)}"`.

---

## 4. Endurecimiento `_headers` y Pruebas

### `_headers`
En `/panel` y `/panel/*`, reemplazar únicamente `script-src`:
```
  Content-Security-Policy: default-src 'self'; upgrade-insecure-requests; font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; img-src 'self' data:; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://api.psicolau.com https://*.psicolau.com https://cloudflareinsights.com; form-action 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';
```
Se ejecuta `node scripts/bumpVersion.js 1.05` para actualizar `?v=1.04` → `?v=1.05`.

### Compuertas y Pruebas Automatizadas (`backend/scripts/`)
1. `backend/scripts/verifySecurityHeaders.js`: Añadir validación explícita sobre `/panel` y `/panel/*`:
   - `script-src` NO debe contener `'unsafe-inline'`.
   - Barrido completo de `panel/**/*.html` con 0 atributos inline `on*=` y 0 `<script>` inline.
2. `backend/scripts/testBlindajeSpec025.js`: Actualizar la aserción de la línea 121 para comprobar el patrón declarativo CSP estricto (`data-nombre="${escapeHtmlText(...)}"` + `data-action="eliminar-paciente-directorio"`), además de exigir explícitamente que `directorio.js` y `paciente.js` contengan `0` atributos `onclick=`.
3. `backend/scripts/testCspEstrictoPanelSpec030.js` (registrado en `scripts/runTests.js`):
   - Verifica 0 atributos HTML `on*=` en los 12 HTML/partials y en los 40+ archivos `.js` de `panel/` (respetando propiedades DOM `.onclick =` válidas).
   - Verifica 0 `<script>` inline en `panel/**/*.html`.
   - Verifica `_headers` sin `'unsafe-inline'` en `script-src` de `/panel` y `/panel/*`, conservando `style-src 'self' 'unsafe-inline'` y `frame-src 'none'`.
   - Extrae automáticamente todos los `data-action`, `data-backdrop-action`, `data-change-action`, `data-input-action` y `data-submit-action` presentes en `panel/` y comprueba al 100% que existen en los submódulos de `actionBindings`.
   - Ejecuta pruebas unitarias comportamentales con un `document` simulado (idempotencia de `initActionBindings`, resolución de `data-backdrop-action` estricto, aislamiento `stop-propagation` en tarjetas, despacho a mocks en `window` para agenda/expedientes/pagos/forms).
   - Ejecuta pruebas adversarias con nombres de paciente maliciosos (`" onclick="alert(1)`, `'><img onerror=alert(1)>`) validando `escapeHtmlText` en `data-nombre` y `ASR = 0%`.
