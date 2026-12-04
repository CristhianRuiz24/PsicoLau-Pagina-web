# Spec 030 — CSP Estricto en `/panel` y Delegación Universal de Eventos

- **Estado**: Borrador para aprobación (SDD)
- **Fecha**: 2026-12-03
- **Prioridad**: Alta (Seguridad Clínica / Endurecimiento XSS Defense-in-Depth)
- **Relacionadas**:
  - Spec 023 (Arquitectura Multiagente y Eficiencia de Contexto)
  - Spec 025 (Blindaje XSS en Directorio y Ficha de Paciente)
  - Spec 027 (Ergonomía y UX Clínica)
  - Spec 028 (Seguridad Clínica Avanzada, Cifrado `Cita.notas`, Revocación JWT)
  - Spec 031 (Siguiente ola: Descomposición Modular de Archivos > 450 Líneas)

---

## 1. Contexto y Motivación

El sitio público (`/*` y rutas públicas) ya opera en Cloudflare Pages (`_headers`) con una política `Content-Security-Policy` estricta en `script-src` sin `'unsafe-inline'`. Sin embargo, la suite clínica privada (`/panel` y `/panel/*`) aún conserva `script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com;` debido a **136 atributos de eventos inline HTML (`on*=`)** distribuidos en `panel/agenda.html`, los 9 partials de modales en `panel/partials/modals/` y plantillas de cadenas HTML dentro de 11 módulos JavaScript en `panel/js/`.

Eliminar `'unsafe-inline'` de `script-src` en `/panel` y `/panel/*` y migrar todos los controladores inline a un patrón centralizado de **delegación declarativa de eventos** (`data-action`, `data-backdrop-action`, `data-change-action`, `data-input-action`, `data-submit-action`) cierra una vectorización clásica de XSS basado en atributos HTML, alinea la suite clínica con la defensa en profundidad de OWASP / LFPDPPP y mantiene 100% intacta la UX operativa de Laura.

### Inventario Verificado (Línea Base Actual)
- **Bloques `<script>` inline en `panel/**/*.html`**: `0` (`panel/index.html` y `panel/agenda.html` ya cargan exclusivamente scripts externos).
- **Atributos HTML inline `on*=` en HTML/partials (10 archivos, 86 ocurrencias)**:
  - `panel/agenda.html` (27)
  - `panel/partials/modals/modal-nueva-cita.html` (17; nota: `#nc_nombre` tiene `oninput` + `onchange`)
  - `panel/partials/modals/modal-expediente-paciente.html` (11)
  - `panel/partials/modals/modal-cambiar-password.html` (7)
  - `panel/partials/modals/modal-detalle-sesion.html` (6)
  - `panel/partials/modals/modal-auditoria-pagos.html` (5)
  - `panel/partials/modals/modal-config-recordatorios.html` (4)
  - `panel/partials/modals/modal-datos-pago.html` (3)
  - `panel/partials/modals/modal-directorio-expedientes.html` (3)
  - `panel/partials/modals/modal-notas-semana.html` (3)
- **Atributos HTML inline `on*=` en plantillas dentro de `panel/js/**/*.js` (11 archivos, 50 ocurrencias)**:
  - `panel/js/agenda/render/appointmentCard.js` (13)
  - `panel/js/expedientes/ui/detalleSesion.js` (10)
  - `panel/js/expedientes/render/notasList.js` (9)
  - `panel/js/expedientes/directorio.js` (4)
  - `panel/js/agenda/actions/citaState.js` (3 en HTML string; conserva propiedades JS `.onclick`)
  - `panel/js/agenda/form/modal.js` (3)
  - `panel/js/app.js` (3)
  - `panel/js/pagos/render/auditoria.js` (2)
  - `panel/js/agenda/render/weeklyTable.js` (1)
  - `panel/js/expedientes/paciente.js` (1)
  - `panel/js/pagos/render/reporte.js` (1)
- **Total global a migrar**: **136 atributos HTML inline `on*=`** en **21 archivos**.

---

## 2. Alcance y Exclusiones

### En Alcance
- Creación del sistema modular de delegación universal de eventos en `panel/js/agenda/ui/`.
- Migración completa de los 136 atributos HTML inline `on*=` a atributos declarativos `data-*`.
- Endurecimiento de `script-src` en `/panel` y `/panel/*` dentro de `_headers` (removiendo `'unsafe-inline'`).
- Actualización de versión cache-busting (`?v=1.05`) de forma uniforme en todo el sitio/panel.
- Suite de pruebas automatizadas y actualización de aserciones legacy afectadas en `verifySecurityHeaders.js` y `testBlindajeSpec025.js`.

### Fuera de Alcance (Explícito)
- **Descomposición modular de archivos `> 450` líneas** (`citaState.js`, `detalleSesion.js`, `app.js`, etc.): reservada íntegramente a **Spec 031** para mantener cambios aislados y auditables.
- **Eliminación de `'unsafe-inline'` en `style-src` o atributos `style="..."`**: `style-src 'self' 'unsafe-inline'` se conserva explícitamente para preservar la paleta dinámica de 24 colores + gotero personalizado de citas (`appointmentCard.js`, `colors.js`) y las transiciones `style.display` de los modales clínicos.
- **Cambios de backend API, esquema Prisma o base de datos Supabase**.

---

## 3. Requisitos Funcionales (Notación EARS)

### `RF-1`: Sistema Modular de Delegación Universal de Eventos
- **EARS**: *WHEN* la aplicación de agenda clínica se inicialice en el navegador o sobre un documento simulado en pruebas (`initActionBindings(doc)`), *THE SYSTEM SHALL* registrar de forma idempotente (protegida por `WeakSet` por instancia de `Document`) listeners delegados para `click`, `change`, `input` y `submit`, despachando acciones declaradas mediante `data-action`, `data-backdrop-action`, `data-change-action`, `data-input-action` y `data-submit-action` hacia sus funciones correspondientes de agenda, expedientes, pagos, modales, WhatsApp y autenticación.
- **Criterios de comportamiento**:
  - La arquitectura se dividirá en `panel/js/agenda/ui/actionBindings.js` (orquestador `< 90` líneas) y 3 submódulos cohesionados en `panel/js/agenda/ui/bindings/` (`agendaBindings.js`, `expedientesPagosBindings.js`, `formsInputsBindings.js`), cada uno `< 220` líneas.
  - En eventos `click`:
    1. Si existe un elemento ancestro/propio con `[data-backdrop-action]` y `event.target === backdropEl`, ejecutar la acción de cierre de backdrop.
    2. Resolver el elemento `[data-action]` más interno mediante `event.target.closest('[data-action]')`, evitando activación inadvertida de ancestros contenedores (ej. tarjeta `.cita-block` o botón de tarjeta dentro de una celda `<td class="slot-cell">`).
  - Los argumentos tipados se leerán exclusivamente desde `dataset` (`data-id`, `data-paciente-id`, `data-fecha`, `data-hora`, `data-delta`, `data-dias`, `data-tipo`, `data-estado`, `data-filtro`, `data-input-id`, `data-icon-id`, `data-nombre`, `data-es-cancelada`, etc.), nunca mediante `eval` ni `new Function`.
  - En invocaciones a módulos lazy-loaded (`expedientes`, `pagos`), los bindings resolverán las funciones de forma segura (vía wrappers exportados / `window.*` ya inicializados al abrirse el módulo correspondiente o import dinámico resiliente).

### `RF-2`: Eliminación Completa de Manejadores Inline en HTML y Partials del Panel
- **EARS**: *WHILE* el usuario navegue por `/panel/index.html`, `/panel/agenda.html` o cualquier modal cargado desde `panel/partials/modals/*.html`, *THE SYSTEM SHALL* operar con cero atributos HTML inline `on*=` y cero bloques `<script>` inline en todos los archivos `.html` de `panel/`, manteniendo idéntica funcionalidad clínica al interactuar con botones, pestañas, selectores, formularios, búsquedas y cierres por backdrop.
- **Criterios de comportamiento**:
  - Los 86 atributos `on*=` distribuidos en `panel/agenda.html` (27) y los 9 partials (`modal-nueva-cita.html`, `modal-expediente-paciente.html`, `modal-cambiar-password.html`, `modal-detalle-sesion.html`, `modal-auditoria-pagos.html`, `modal-config-recordatorios.html`, `modal-datos-pago.html`, `modal-directorio-expedientes.html`, `modal-notas-semana.html`) quedan reemplazados íntegramente por atributos `data-*action` y `data-*`.
  - Se preserva el cumplimiento estricto de la regla **§6.10** (`await asegurarModal(...)` antes de operar con modales lazy-loaded).

### `RF-3`: Eliminación Completa de Manejadores Inline en Plantillas HTML dentro de JS
- **EARS**: *WHEN* los módulos cliente de `/panel/js/**/*.js` rendericen dinámicamente tarjetas de cita, celdas semanales, resultados del buscador global, directorio de pacientes, notas de expediente, vista de detalle de sesión, auditoría o reporte mensual, *THE SYSTEM SHALL* emitir únicamente marcado HTML libre de atributos `on*=` utilizando `data-*action` y atributos `data-*` escapados con `escapeHtmlText`.
- **Criterios de comportamiento**:
  - Los 50 atributos `on*=` en plantillas de los 11 archivos JS (`appointmentCard.js`, `detalleSesion.js`, `notasList.js`, `directorio.js`, `citaState.js`, `modal.js`, `app.js`, `auditoria.js`, `weeklyTable.js`, `paciente.js`, `reporte.js`) se reemplazan por `data-action` / `data-submit-action` + `data-*`.
  - Las tarjetas `.cita-block` conservan bloqueo de burbujeo hacia su celda padre (`data-action="stop-propagation"`), y los botones anidados (ej. `.btn-jump` en buscador global o `.btn-ver-expediente-directorio` / `.btn-borrar-paciente-directorio` en directorio) ejecutan `event.stopPropagation()` cuando corresponda para no disparar la acción de la fila/tarjeta contenedora.
  - Se conservan intactas las asignaciones de propiedad JS sobre referencias DOM (`btnSolo.onclick = ...` en `citaState.js` y `swatch.onclick = ...` en `colors.js`), que son 100% válidas bajo CSP estricto `script-src 'self'` y requeridas por `testErgonomiaUxSpec027.js`.
  - La ventana de impresión en `detalleSesion.js` (`abrirVentanaImpresion`) continúa sin scripts ni handlers inline.

### `RF-4`: Endurecimiento de CSP en `_headers` y Cache-Busting Uniforme
- **EARS**: *WHEN* Cloudflare Pages sirva las rutas `/panel` o `/panel/*`, *THE SYSTEM SHALL* responder con la cabecera `Content-Security-Policy` conteniendo `script-src 'self' https://static.cloudflareinsights.com;` sin la directiva `'unsafe-inline'`, conservando el aislamiento estricto CSP (§6.7), `style-src 'self' 'unsafe-inline'`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'` y `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **Criterios de comportamiento**:
  - Todas las referencias versionadas de activos e imports ESM se sincronizan uniformemente a `?v=1.05` mediante `node scripts/bumpVersion.js 1.05`.
  - Las cabeceras de rutas públicas (`/*`, `/testimonios*`, `/contacto*`, `/privacidad*`) y `/llms*.txt` permanecen inalteradas.

### `RF-5`: Validación Automatizada, Pruebas Comportamentales y Pruebas Adversarias
- **EARS**: *WHEN* se ejecute la suite de verificación del repositorio tras cualquier cambio, *THE SYSTEM SHALL* comprobar automáticamente mediante scripts de prueba dedicados: (a) 0 atributos inline `on*=` en HTML, partials y plantillas HTML de `panel/js/`, (b) 0 `<script>` inline en `panel/**/*.html`, (c) ausencia de `'unsafe-inline'` en `script-src` de `/panel` y `/panel/*` en `_headers`, (d) integridad referencial del 100% entre cada acción `data-*action` declarada en `panel/` y los dispatchers en `actionBindings`, (e) pruebas comportamentales de despacho y (f) pruebas adversarias contra payloads XSS en `data-*` (`ASR = 0%`).
- **Criterios de comportamiento**:
  - Se actualiza `backend/scripts/verifySecurityHeaders.js` para auditar también la ausencia de `'unsafe-inline'` en `script-src` de `/panel` y `/panel/*` y 0 eventos `on*=` en `panel/**/*.html`.
  - Se actualiza `backend/scripts/testBlindajeSpec025.js` (aserción de línea ~121) para exigir el patrón CSP estricto `data-nombre="${escapeHtmlText(...)}"` + `data-action="eliminar-paciente-directorio"` con cero `onclick=`.
  - Se crea `backend/scripts/testCspEstrictoPanelSpec030.js` integrado en `scripts/runTests.js` / `npm --prefix backend test`.

---

## 4. Criterios de Aceptación y Trazabilidad

| Req | Criterio de Verificación | Evidencia Esperada |
|---|---|---|
| `RF-1` | `initActionBindings(doc)` es idempotente y despacha `click`, `backdrop`, `change`, `input`, `submit` sin fugas | Tests unitarios en `testCspEstrictoPanelSpec030.js` |
| `RF-2` | Cero coincidencias de `\bon[a-z]+\s*=` y cero `<script>` inline en `panel/**/*.html` | Barrido estático en `verifySecurityHeaders.js` y `testCspEstrictoPanelSpec030.js` |
| `RF-3` | Cero atributos inline `on*=` en plantillas HTML de `panel/js/**/*.js`; propiedades `.onclick` válidas intactas; `100%` de acciones mapeadas | Análisis AST/regex + mapa de cobertura de acciones en `testCspEstrictoPanelSpec030.js` + `testErgonomiaUxSpec027.js` |
| `RF-4` | `/panel` y `/panel/*` en `_headers` sin `'unsafe-inline'` en `script-src`; `?v=1.05` en todo el proyecto | `verifySecurityHeaders.js` + `npm run test:cachebust` |
| `RF-5` | Pre-vuelo completo (`syntax`, `imports`, `cachebust`, `secrets`, `validators`, `lint`, `npm --prefix backend test`) en verde y prueba adversaria `ASR = 0%` | Salida completa de `devops` + `auditor-calidad` (`APROBADO`) |
