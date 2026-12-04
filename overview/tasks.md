# Tareas Activas — PsicoLau

> **Historial Completo**: Para las tareas completadas en las Specs 001 a 018, consultar [`overview/archive/tasks-history.md`](./archive/tasks-history.md).

---

## En Progreso
*Ninguna.*

## Completadas Recientemente (Ventana Activa: Specs 020 a 033)

- [x] **[Spec 033: Migración a Zod v4 (`zod@4.6+`) y Blindaje de Validadores](../specs/033-migracion-zod-v4-y-blindaje-validadores/spec.md)** (2026-12-04):
  - **T1**: Actualizado `zod` de `^3.22.4` a `^4.6.7` (`4.6.7` resuelta), cerrando `npm --prefix backend audit --omit=dev` y completo a **`0` vulnerabilidades** (`GHSA-mrhx-c7xc-m3w5` resuelta).
  - **T2**: Migrado `backend/src/utils/validators.js` (`286` L) a la API nativa de Zod v4 (`error`, `z.email` tras `.trim()`, `crearFechaSchema` rechazando `null`/`""` y `crearBooleanRequeridoSchema`) y actualizados `.error.issues` en `testValidators.js` (`22/22`) y `testConsentimientoLFPDPPP.js` (`8/8`).
  - **T3**: Migrado `errorHandler.js` (soporte dual `.issues`/`.errors` preservando contrato HTTP 400 `{ success: false, message, errors }` y CWE-209), `authController.js` y `configuracionController.js` a `.issues`, y sincronizado `testHardeningSpec032.js` (`zod ^4.`, `>= 4.6.6`).
  - **T4**: Creada `backend/scripts/testMigracionZodV4Spec033.js` (`6/6` PASS, `ASR = 0%`, limpieza en `after`), `191/191` PASS en `npm --prefix backend test` (`44` archivos, `31` suites) y dictamen **`✅ APROBADO`** de `auditor-calidad`.

- [x] **[Spec 032: Hardening Backend, Limpieza de Dependencias, Auditoría NOM-004 y CI](../specs/032-hardening-backend-dependencias-auditoria-ci/spec.md)** (2026-12-04):
  - **T1**: Eliminado `nodemailer` de `backend/package.json` y actualizadas transitivas compatibles (`proxy-addr`, `body-parser`, `qs`), reduciendo `npm audit --omit=dev` de `5` a `1` alerta (`zod <4.6.6`); retirados `package.json` y `/scripts/` de `.gitignore` manteniendo ignorados `scripts/iniciar.bat` e `iniciar.ps1`.
  - **T2**: Añadido `privacyCheck: z.literal(true)` a `citaSchema` (`POST /api/citas/public`, §6.12) y actualizados `testValidators.js` (`22/22`), `testBlindajeEntradas.js` y `testSanitizacionErroresSpec024.js`.
  - **T3**: Homologado `debeOmitirRateLimit(req)` en `agenda.js`, `pacientes.js`, `expedientes.js` y `auth.js`, y registrada auditoría NOM-004 (`ELIMINACION_PACIENTE`, sin PII/PHI) en `directorioPacientesController.js`.
  - **T4**: Descifrado previo `descifrarPaciente(paciente)` en `buscarOCrearPacienteParaCita` (`agendaHelpers.js`) y resolución `req.body?.alcance || req.query?.alcance` en `eliminarCita` (`agendaController.js`).
  - **T5**: Creada `backend/scripts/testHardeningSpec032.js` (`7/7` PASS, `ASR = 0%`, limpieza en `finally`), `185/185` PASS en `npm --prefix backend test` (`43` archivos, `30` suites) y dictamen **`✅ APROBADO`** de `auditor-calidad`.

- [x] **[Spec 031: Descomposición Modular de Archivos > 450 Líneas (Ola 4 — Frente B2)](../specs/031-modularizacion-archivos-grandes/spec.md)** (2026-12-03):
  - **T1**: Descompuesto `citaState.js` (`817` L) en `citaToggleActions.js` (`244` L), `citaModalActions.js` (`312` L) y fachada `citaState.js` (`308` L) con `0` ciclos ESM.
  - **T2**: Descompuesto `detalleSesion.js` (`741` L) en `detalleExport.js` (`256` L), `detalleEdicion.js` (`202` L) y fachada `detalleSesion.js` (`319` L) preservando `abrirVentanaImpresion` sin `<iframe>`.
  - **T3**: Extraído el modal de contraseña desde `app.js` (`485`→`329` L) hacia `panel/js/agenda/ui/passwordModal.js` (`161` L) integrado en `agenda/index.js` (`229` L), eliminando duplicación §6.10.
  - **T4**: Descompuesto `agendaController.js` (`555`→`325` L) + `agendaEdicionController.js` (`249` L) con paridad total de exports.
  - **T5**: Descompuestos `expedienteController.js` (`495`→`332` L) + `directorioPacientesController.js` (`149` L) y `emailService.js` (`455`→`170` L) + `emailTemplates.js` (`278` L).
  - **T6**: Sincronizado `?v=1.06` (`60` archivos/`140` refs), creada `testModularidadSpec031.js` (`6/6`, máximo global `397` L), dictamen **`✅ APROBADO`** (`177/177` PASS) y pre-vuelo `devops`.

- [x] **[Spec 030: CSP Estricto en `/panel` y Delegación Universal de Eventos (Ola 4 — Frente B1)](../specs/030-csp-estricto-panel-delegacion-eventos/spec.md)** (2026-12-03):
  - **T1**: Creados `panel/js/agenda/ui/actionBindings.js` (`54` L, `WeakSet`) y `bindings/{agendaBindings.js, expedientesPagosBindings.js, formsInputsBindings.js}` integrados en `agenda/index.js`.
  - **T2**: Migrados los `86` atributos inline `on*=` en `panel/agenda.html` (`27`) y 9 partials (`59`) hacia `data-*action`, `data-backdrop-action` y `data-*`.
  - **T3**: Migrados los `50` atributos inline `on*=` en plantillas de `11` módulos de `panel/js/`, preservando `.onclick` DOM JS en `citaState.js`/`colors.js`, `stop-propagation` en tarjetas y eliminando listener duplicado de `#btnEliminarModal`.
  - **T4**: Endurecido `script-src` en `/panel` y `/panel/*` de `_headers` sin `'unsafe-inline'` (preservando `style-src 'self' 'unsafe-inline'` y §6.7) + cache-busting `?v=1.05` (`55` archivos / `126` refs).
  - **T5**: Actualizados `verifySecurityHeaders.js` (`45/45`), `testBlindajeSpec025.js` (`10/10`), `testErgonomiaUxSpec027.js` (`11/11`), creada `testCspEstrictoPanelSpec030.js` (`6/6`, `ASR = 0%`) con `171/171` PASS en `npm --prefix backend test`, dictamen **`✅ APROBADO`** de `auditor-calidad` y pre-vuelo `devops`.

- [x] **[Spec 029: Visibilidad SEO / GEO / AEO / LLMO, Tarjeta Social Dedicada y Accesibilidad Pública (Ola 4 — Frente A)](../specs/029-visibilidad-seo-geo-llmo-accesibilidad/spec.md)** (2026-12-03):
  - **T1**: Generada tarjeta `assets/og-image.jpg` (`1200×630` px, `98 KB`) combinando retrato oficial `foto-laura.jpg`, logotipo `PSICOLAU`, Cédula `14852385` y modalidad 100% en línea en paleta oficial.
  - **T2**: Creados `llms.txt` y `llms-full.txt` (`llmstxt.org`) verificados contra los HTMLs reales, actualizado `sitemap.xml` (`2026-12-03`) y agregadas cabeceras `/llms.txt` y `/llms-full.txt` (`text/plain; charset=utf-8`) en `_headers`.
  - **T3**: Incorporados `geo.region="MX"`, `geo.placename`, `content-language`, `hreflang`, `og:image`/`twitter:image` (`1200×630`), `BreadcrumbList` en 9 páginas + `knowsAbout` en `index.html`, alineación 100% en línea y `.skip-link` inlined en las 10 páginas públicas + `css/style.css`.
  - **T4**: Creada `backend/scripts/testSeoGeoLlmoSpec029.js` (`11/11` PASS, `0` fallos) con dictamen **`✅ APROBADO`** de `auditor-calidad`.

- [x] **[Spec 028: Seguridad Clínica Avanzada, Cifrado de Notas en Citas y Políticas de Recordatorios (Ola 3)](../specs/028-seguridad-clinica-avanzada-y-recordatorios/spec.md)** (2026-12-03):
  - **T1**: Actualizado `schema.prisma` (`Usuario.tokenVersion`, `Cita.notas`, `LogAuditoriaClinica`, `ConfiguracionRecordatorio`), creado `spec028_ddl_zero_data_loss.sql`, excepciones en `.gitignore` y sincronización Dev + RLS.
  - **T2**: `auditLogger.js` (anti-PII/PHI), `POST /api/auth/logout`, rotación atómica de `tokenVersion` en `authController.js`/`authMiddleware.js`, auditoría en `expedienteController.js` y `testAuthHelper.js`.
  - **T3**: `cifrarCita`/`descifrarCita` (`AES-256-GCM`, `{ strict: false }`), separación estructural en `agendaHelpers.js`/`agendaController.js` (+ `LECTURA_AGENDA`) y migrador `--dry-run`/`$transaction` `migrarNotasCitasSpec028.js`.
  - **T4**: `configRecordatorioSchema` en `validators.js`, `recordatorioConfigService.js`, `GET/PUT /api/configuracion/recordatorios` (`ACTUALIZACION_RECORDATORIOS`) y `construirBloquePoliticasEmail` en `emailService.js`.
  - **T5**: Modal `#modalConfigRecordatorios` (`recordatoriosConfig.js`), fuente única `citaNotes.js`, logout remoto *best-effort*, sincronización en `whatsapp.js` y `?v=1.04` (`51` archivos / `120` refs).
  - **T6**: Creada `backend/scripts/testSeguridadClinicaSpec028.js` (`12/12`, `ASR = 0%`), `testValidators.js` (`21/21`), `npm test` (`154/154` PASS en Dev) y dictamen **`✅ APROBADO`** de `auditor-calidad`.

- [x] **[Spec 027: Ergonomía y UX Clínica (Ola 2)](../specs/027-ergonomia-ux-clinica/spec.md)** (2026-12-02):
  - **T1**: Creados `panel/js/utils/toastManager.js` (DOM seguro vía `textContent`) y `panel/css/components/toasts.css`; implementada cancelación diferida `5` s con botón **«Deshacer»** (`Map` por `citaId`) y erradicados los 2 `window.confirm` restantes en `citaState.js`.
  - **T2**: Creado `panel/js/utils/idleTimer.js` (`90` min / aviso a `89` min, `psicolau_token`), conectado en `agenda/index.js` y aviso en `login.js`.
  - **T3**: Ampliados *tap targets* táctiles (`::after`) + `.has-scroll-right` en móvil, auto-scroll a `.today-header`, y modo enfoque (`irAFechaDeCita` + `desactivarModoEnfoque`) desde buscador global (`app.js`).
  - **T4**: Añadido `#dp_tarifa_base` en `modal-datos-pago.html`, `getTarifaBaseConsulta()` en `config.js` respetando jerarquía estricta (`cita.monto` > `tarifaDefecto` > `4000` > `getTarifaBaseConsulta()`), y `?v=1.03` uniforme (`49` archivos / `112` refs).
  - **T5**: Creada `backend/scripts/testErgonomiaUxSpec027.js` (`11/11` PASS, `ASR = 0%`), validaciones dinámicas de versión en Spec 026/027 y dictamen **`✅ APROBADO`** de `auditor-calidad`.

- [x] **[Spec 026: Formulario de Contacto Asistido por WhatsApp (Sin Envío por Correo)](../specs/026-formulario-contacto-whatsapp/spec.md)** (2026-12-02):
  - **T1**: Eliminados `#email` y `#phone` de `contacto.html`, conservados `#name`, `#reason` (5 opciones clínicas), `#mensaje` y `#privacyCheck` (LFPDPPP) con subtítulo orientador y `#btnSubmitContact` en `.btn` (`#1E94A8` + SVG WhatsApp); migrado `js/main.js` a `https://wa.me/5216633641973?text=...` con `window.open(..., 'noopener,noreferrer')` y confirmación segura mediante `createElement`/`textContent` (cero `innerHTML`), más cache-busting uniforme `?v=1.02`.
  - **T2**: Creada y aprobada la suite en memoria `backend/scripts/testContactoWhatsAppSpec026.js` (`8/8` PASS, prueba adversaria XSS con `ASR = 0%`) y emitido dictamen **`✅ APROBADO`** por `auditor-calidad`.

- [x] **[Spec 025: Blindaje XSS en Expedientes, Impresión Compatible con CSP, Anti-Caché PHI, Guardias CI y Cache-Busting Uniforme](../specs/025-blindaje-xss-impresion-csp-guardias-ci/spec.md)** (2026-12-02):
  - **T1**: Creado `panel/js/utils/escapeHtml.js` (`escapeHtml`, `escapeHtmlText`, `sanitizarUrlSegura`), eliminada duplicación en `notasList.js` y blindadas todas las interpolaciones `innerHTML`, URLs de videollamada (`rel="noopener noreferrer"`) y manejadores `onclick` (`data-nombre`) en `directorio.js` y `paciente.js`.
  - **T2**: Migrada la impresión de notas clínicas en `panel/js/expedientes/ui/detalleSesion.js` a `abrirVentanaImpresion` vía `window.open` sin `<iframe>` (cumpliendo `frame-src 'none'`), con aviso accesible ante bloqueo de pop-ups, y añadido `Cache-Control: no-store, no-cache, must-revalidate, private` en `/panel` y `/panel/*` de `_headers`.
  - **T3**: Implementados `scripts/checkSecretsGuard.js` (`--history` + conexión a `quickCheck.js`), `eslint.config.js` universal con `eslint-plugin-security`, `node --watch src/index.js` eliminando `nodemon` y suite unitaria en memoria `backend/scripts/testValidators.js` (18/18 PASS, `ASR = 0%`).
  - **T4**: Creados `scripts/bumpVersion.js` y `scripts/testCacheBusting.js`, unificando 109 referencias locales en 47 archivos (10 páginas públicas + `/panel`) a `?v=1.01`.
  - **T5**: Creada y aprobada la suite integral `backend/scripts/testBlindajeSpec025.js` (10/10 PASS en memoria) con dictamen formal **`✅ APROBADO`** de `auditor-calidad`.

- [x] **[Spec 024: Blindaje de Errores de Servidor, Sanitización de Respuestas y Resiliencia en UI](../specs/024-sanitizacion-errores-resiliencia-ui/spec.md)** (2026-11-10):
  - **T1**: Creado `backend/src/middlewares/errorHandler.js` con mapeo tipado de errores de Prisma/PostgreSQL a HTTP 503 sin trazas (`stack: undefined`), preservación de errores 4xx legítimos (Zod, P2002, 401), liveness probe ultraligero `GET /api/health` e implementado `GET /api/health/db` para diagnóstico y keep-alive de PostgreSQL con `SELECT 1`.
  - **T2**: Creado módulo ESM transversal `panel/js/errorHelper.js` con sanitización defensiva (intercepta fugas de infraestructura y longitud >120 caracteres) y renderizado accesible de alertas con botón `.btn-reintentar` en paleta oficial `#1E94A8` (`panel/css/components/login.css`).
  - **T3**: Integrada resiliencia y reintento en 1 clic en `panel/index.html` y `panel/js/login.js`, con soporte para fallos de red (`Failed to fetch`), HTTP 500/503 y autofoco en contraseña ante credenciales 401.
  - **T4**: Creada y validada la suite integral `backend/scripts/testSanitizacionErroresSpec024.js` (9/9 pass) y ejecutadas las compuertas de pre-vuelo (33/33 tests Spec 024 aprobados al 100%, 33 módulos ESM y 70 imports validados con 0 errores, ESLint 0 advertencias).

- [x] **[Spec 023: Adopción de Arquitectura de Orquestación Multiagente SDD, Catálogo de Skills, Compuertas Fail-Fast y Homologación de Plantilla Universal (`samples/`)](../specs/023-orquestacion-multiagente-sdd-y-samples/spec.md)** (2026-10-26):
  - **T1**: Creados `.agents/rules/orchestrator.md` y los 4 subagentes en `.agents/agents/` (`builder-frontend`, `builder-backend`, `auditor-calidad` en modo estricto de solo lectura, `devops`).
  - **T2**: Completado el catálogo de 14 skills en `.agents/skills/` adaptado a la identidad y arquitectura de PsicoLau.
  - **T3**: Configurados `.agents/hooks.json`, `scripts/hooks/quickCheck.js`, `scripts/testFrontendSyntax.js` (`32/32` módulos OK), `scripts/testModuleImports.js` (`69/69` imports OK) y `package.json` raíz.
  - **T4**: Actualizados `AGENTS.md` (§2.1, §8) y `GEMINI.md`, y rotada la memoria histórica (Specs 001–018) a `overview/archive/`.
  - **T5**: Homologada la plantilla universal `/home/cris/Documentos/Proyectos/samples/` (`AGENTS.md`, `GEMINI.md`, `README.md`, `prompt-inicial-sdd.md`, `prompts.md`, `overview/archive/`, `code-audit` y `sdd-compliance` agnóstica).
  - **T6**: Creada y validada la suite automatizada `backend/scripts/testSubagentesRuntimeSpec023.js` al 100% junto con `npm run lint`, `npm run test:syntax` y `npm run test:imports`.

- [x] **Ajuste de Redacción del Mensaje de Cobro por WhatsApp** (2026-09-22):
  - Modificado `window.enviarWhatsAppCobro` en `panel/js/whatsapp.js` (*"te dejo los datos para el pago de tu sesión"*) y sincronizado `backend/scripts/testWhatsAppEvaluaciones.js` (`4/4` PASS, commit `eb12608`).

- [x] **[Spec 022: Rediseño Visual de Plantillas de Correo HTML Transaccionales](../specs/022-plantillas-email-notificaciones/spec.md)** (2026-09-13):
  - Helper `construirPlantillaBase` y rediseño institucional de `enviarAvisoLaura`, `enviarConfirmacionPaciente` y `enviarMensajeContacto` en `backend/src/services/emailService.js`, más `backend/scripts/previewEmails.js` (`48/48` PASS, commit `f7d5fe0`).

- [x] **[Spec 021: Cumplimiento Integral de la LFPDPPP, Actualización del Aviso de Privacidad y Validación de Consentimiento](../specs/021-cumplimiento-lfpdppp-aviso-privacidad/spec.md)** (2026-09-12):
  - Actualización de `privacidad.html`, validación `privacyCheck: z.literal(true)` en `validators.js` y `js/main.js`, y suite `testConsentimientoLFPDPPP.js` (`48/48` PASS).

- [x] **[Spec 020: Configuración de Linter Automatizado (ESLint) en Backend](../specs/020-linter-eslint-backend/spec.md)** (2026-09-11):
  - Configuración de `backend/eslint.config.js` (`0` errores / `0` warnings) y blindaje de `.gitignore`.

- [x] **[Spec 019: Aislamiento del Rate Limiter en Entornos Locales y Pruebas](../specs/019-aislamiento-rate-limiter-pruebas/spec.md)** (2026-09-11):
  - Helper `debeOmitirRateLimit` en `backend/src/utils/rateLimitHelpers.js` y puerto aislado `3099` en `runTests.js`.

## Bloqueos Ambientales
*Ninguno (Base de datos de desarrollo Supabase operativa; 191/191 pruebas aprobadas el 2026-12-04).*
