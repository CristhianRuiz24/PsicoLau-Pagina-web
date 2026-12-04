# Arquitectura Viva - PsicoLau

\\\mermaid
graph TD
    subgraph Frontend_Publico ["Sitio Web Público (HTML5 + CSS3 + JS Vanilla + SEO/LLMO)"]
        A[index.html / sobre-mi.html / areas.html / experiencia.html + JSON-LD + .skip-link]
        B[contacto.html Formulario WhatsApp + LFPDPPP]
        C[terapias-grupales.html / testimonios.html / llms.txt / llms-full.txt / og-image.jpg]
    end

    subgraph Suite_Clinica ["Panel Administrativo (/panel)"]
        D[panel/index.html + js/login.js + js/errorHelper.js - Login Resiliente con Reintento]
        E[panel/agenda.html - Easy Table Semanal]
        F[panel/js/agenda/ - ESM Entry Point + actionBindings.js / bindings/ + Submódulos]
        F2[panel/js/expedientes/ - Dynamic import lazy-load + 6 Submódulos]
        F3[panel/partials/modals/ - 9 Modales HTML Lazy-Loaded vía fetch]
        F4[panel/css/components/ - 16 Componentes CSS vía @import]
        F5[panel/js/pagos/ - ESM Entry Point + 8 Submódulos de contabilidad y exportación]
        F6[Global Scripts y Utils: config.js, whatsapp.js, audio.js, app.js, toastManager.js, idleTimer.js]
    end

    subgraph Backend_API ["Backend API (Node.js + Express)"]
        G[index.js / Rutas API + errorHandler.js Sanitizado + /api/health/db Keep-Alive]
        H[authMiddleware - JWT 8h + Verificación tokenVersion]
        I[crypto.js - AES-256-GCM Pacientes, Expedientes y Cita.notas]
        J[Controllers: agenda, pacientes, expedientes, pagos, auth, contacto, configuracion]
        O[agendaHelpers.js + auditLogger.js NOM-004 + recordatorioConfigService.js]
        P[logger.js - Sanitización y Seguridad en Producción]
        K[emailService.js - Resend API / HTTPS]
    end

    subgraph Base_de_Datos ["PostgreSQL (Supabase)"]
        L[(DB Desarrollo)]
        M[(DB Producción)]
        N[Modelos Prisma: Usuario, Paciente, Cita, Expediente, LogNotificacion, LogAuditoriaClinica, ConfiguracionRecordatorio]
    end

    A -.->|Navegación / Lectura| Frontend_Publico
    B -->|POST /api/contacto| J
    D -->|POST /api/auth/login| H
    E -->|Carga ESM| F
    E -->|Import dinámico on-demand| F2
    F -->|Inyecta bajo demanda| F3
    F2 -->|Inyecta bajo demanda| F3
    E -->|Aplica estilos modulares| F4
    F -->|REST API + JWT Auth| G
    F2 -->|REST API + JWT Auth| G
    G --> H
    H --> J
    J --> I
    I <-->|Cifra / Descifra en memoria| J
    J <-->|Prisma ORM| N
    N -->|Dev| L
    N -->|Prod| M
    J -->|Notificaciones por Correo| K
\\\

## Decisiones Técnicas Relevantes

- **Cifrado Simétrico AES-256-GCM en Aplicación (2026-08-26)**: Los 8 campos clínicos de notas de sesión se cifran en memoria con clave de 256 bits y tag de autenticación. Cero texto médico en claro en la DB.
- **Separación de Proyectos Supabase Dev / Prod (2026-08-25)**: Aislamiento total de base de datos para no comprometer citas reales durante pruebas locales.
- **Modularización del Panel en 7 Archivos JS (2026-08-25)**: Descomposición de 1,600+ líneas monolíticas en módulos especializados con responsabilidades desacopladas.
- **Autenticación Estricta JWT de 8 Horas (2026-08-28)**: Alineación de sesión de login con la jornada laboral clínica y supresión de accesos de prueba.
- **Resend API por HTTPS (2026-08-28)**: Envío de correos por puerto 443 para evitar bloqueos SMTP tradicionales en Render.
- **Gestión Atómica de Citas Recurrentes en Serie \serieId\ (2026-09-01)**: Vinculación de citas en serie mediante \serieId\ UUID único, con modales de alcance (\SOLO_ESTA\ vs \ESTA_Y_SIGUIENTES\), protección de sesiones \REALIZADA\ y preservación de pagos previos.
- **Visibilidad y Control de Asistencia de Citas Canceladas (2026-09-01)**: Permanencia visual atenuada en matriz semanal para evitar sobreagendamiento involuntario, toggles rápidos en 1 clic y cómputo contable exacto.
- **Gestión de Costos en Terapia Grupal, Evaluaciones y Desglose Contable por Tarifas (2026-09-02)**: Cuatro pestañas de registro (\Individual\, \Evaluación\, \Grupal\, \Bloqueo\), calculadora reactiva para grupales (\cuota × participantes\), persistencia y edición de montos no-individuales, integración financiera total en KPIs contables y motor de agrupación por tarifas para la contadora con exportación a WhatsApp y CSV Excel (\Tipo_Servicio\).
- **Hardening de Seguridad, Logging y Modularización Post-Auditoría (2026-09-02)**:
  - **Modularización de Agenda**: Extracción de helpers puros a \ ackend/src/utils/agendaHelpers.js\ (normalización de prefijos clínicos, validación de unicidad de emails P2002, consulta de series y cálculo de tarifas).
  - **Logging Seguro en Producción**: Implementación de \ ackend/src/utils/logger.js\ que en producción oculta stack traces, rutas internas y queries de base de datos para prevenir fugas de información.
  - **Rate Limiting Diferenciado en Agenda**: Aplicación de \ gendaMutationLimiter\ (45 req/min) en rutas de escritura (\POST\, \PUT\, \DELETE\, \PATCH\) preservando 120 req/min para lecturas (\GET\).
  - **Hardening CSP en Cloudflare**: Inclusión de \object-src 'none';\ y \ ase-uri 'self';\ en \_headers\.
- **Cambio Seguro de Contraseña in-app con Rate Limiting y Renovación JWT (2026-09-02, Spec 005)**: Endpoint \PUT /api/auth/cambiar-password\ protegido con \ erificarToken\, \cambiarPasswordLimiter\ (5 req / 15 min), validación Zod y hash \ crypt\ (costo 10). Renovación transparente de JWT en \localStorage\ manteniendo la sesión activa sin forzar relogin y modal con alternancia de visibilidad 👁️.
- **Optimización Web Integral y Core Web Vitals (2026-09-02, Spec 006)**: Activos WebP de alto rendimiento (\ ssets/*.webp\), fachadas Click-to-Play con \youtube-nocookie.com\ para testimonios (ahorro de 2 MB y cookies), dimensionado geométrico de imágenes para erradicar CLS y autorización de Cloudflare Web Analytics en CSP de \_headers\.
- **Hardening de Seguridad Web y Segmentación de Cabeceras HTTP (2026-09-05, Spec 008)**: Segmentación perimetral en \_headers\ entre el sitio público (\/*\) con CSP estricto (eliminación total de \'unsafe-inline'\ en \script-src\), \Cross-Origin-Opener-Policy: same-origin-allow-popups\, \Cross-Origin-Resource-Policy: same-origin\ y supresión de dependencias de CDN no utilizadas, mientras que la suite clínica (\/panel/*\) conserva una política dedicada e independiente que preserva la funcionalidad de la agenda interactiva y Web Audio API sin degradar la seguridad pública. Desacoplamiento total de eventos inline hacia \js/main.js\ y script automatizado \ erifySecurityHeaders.js\ para certificar el Grado A+ en Mozilla Observatory.
- **Segmentación Estricta de CSP y Desacoplamiento de Login en Suite Clínica (2026-09-05)**: Corrección de la herencia acumulativa de Cloudflare Pages mediante la asignación de la CSP estricta exclusivamente a rutas públicas (\/\, \/sobre-mi*\, etc.) y una CSP independiente para \/panel\ y \/panel/*\ (permitiendo Font Awesome y scripts interactivos). Desacoplamiento de la lógica de autenticación a \panel/js/login.js\ como script propio \'self'\, erradicando por completo los scripts inline del formulario de login.
- **Modularización Profunda del Panel Clínico - Spec 010 (2026-09-11, Implementado)**: Descomposición total de los monolitos de frontend clínico:
  - **Modularización JS ESM**: Descomposición de `agenda.js` (66 KB / 1800+ líneas) en 10 submódulos organizados por carpetas funcionales (`actions/`, `form/`, `render/`, `ui/`, `utils/`), orquestados desde `panel/js/agenda/index.js` (`type="module"`).
  - **Lazy-Loading de Expedientes Clínicos**: Descomposición de `expedientes.js` (64 KB / 1300+ líneas) en 7 submódulos bajo `panel/js/expedientes/`, cargados dinámicamente (`import()`) exclusivamente cuando el usuario abre el directorio o expediente clínico, reduciendo el footprint inicial del panel en más de 60 KB.
  - **Partials HTML de Modales (DOM bajo demanda)**: Extracción de 8 modales clínicos a `panel/partials/modals/` con inyección lazy-load segura vía helper reutilizable `asegurarModal` (`fetch`), reduciendo `agenda.html` de 972 líneas a 303 líneas (~69% de reducción de peso DOM).
  - **Componentes CSS Desacoplados**: Descomposición de `panel.css` (49 KB) en 15 componentes CSS temáticos en `panel/css/components/`, importados limpiamente mediante `@import` en `panel/css/panel.css` y manteniendo compatibilidad total mediante el alias `panel/panel.css`.
  - **Cero Regresiones**: 100% de la suite de pruebas automatizadas y scripts de verificación superados sin alterar APIs, tokens, contratos ni identidad de marca. API `window` reducida a 11 hooks legacy mínimos. Sin bundler, sin TypeScript - vanilla JS ES2020 modules.
- **Migración a bcryptjs y Eliminación de Dependencias C++ (2026-09-11, Spec 011)**: Adopción de `bcryptjs` en lugar del paquete nativo C++ `bcrypt`, erradicando por completo vulnerabilidades de `tar` y `@mapbox/node-pre-gyp` manteniendo compatibilidad 100% con los hashes de contraseñas existentes.
- **Upgrade a Express 5.x y Manejo Centralizado de Errores Asíncronos (2026-09-11, Spec 012)**: Actualización a `express@5.2.1` con 0 vulnerabilidades en `npm audit`. Aprovechamiento del soporte nativo de excepciones asíncronas en el error handler global de Express 5, formateo automático de `ZodError` y `P2002`, y simplificación de los controladores eliminando bloques `try/catch` redundantes.
- **Modularización ESM de Pagos y Unificación Contable (2026-09-11, Spec 013)**: Descomposición de `panel/js/pagos.js` en 8 submódulos ESM bajo `panel/js/pagos/` (`utils/`, `render/`, `export/`, `actions/`, `index.js`). Centralización de la matemática contable en `utils/contabilidad.js` eliminando la duplicación en reportes, WhatsApp y CSV con codificación UTF-8 BOM.
- **Test Runner Unificado Nativo (2026-09-11, Spec 014)**: Consolidación de los 21 scripts de pruebas e integración en `backend/scripts/` bajo `npm test` con `node scripts/runTests.js`. Orquestador con verificación de salud en `localhost:3001` y arranque/cierre automático de servidor efímero. Estandarización en `node:test` y `node:assert` ejecutados secuencialmente de manera determinista (`--test-concurrency=1`) y con limpieza estricta en base de datos.
- **Aislamiento Seguro de Notificaciones por Correo (2026-09-11, Spec 016)**: Implementación de 3 capas de protección en `emailService.js` (redirección a buzón seguro, validación de dominio `@psicolau.com` y whitelist de pruebas) para evitar fugas de correos a pacientes reales durante el desarrollo.
- **Cifrado PII Clínico y Búsqueda Ciega con HMAC-SHA256 (2026-09-11, Spec 017)**: Ampliación del cifrado AES-256-GCM a la tabla `Paciente` (nombre, email, teléfono, zoom). Implementación de `emailHash` criptográfico determinista (HMAC-SHA256) para permitir búsquedas y unificación de expedientes por correo electrónico en tiempo constante $O(1)$ sin comprometer el texto plano del correo en la base de datos. Orquestación transparente de descifrado en memoria desde los controladores hacia el Frontend Panel.
- **Modularización del Formulario de Citas y Blindaje de Acciones de Agenda (2026-09-11, Spec 018)**: Desacoplamiento del listener procedural de 173 líneas de `app.js` al módulo ESM `panel/js/agenda/form/submitHandler.js` (validación, prefijos clínicos, series y actualización reactiva). Blindaje de la eliminación de citas con modal visual unificado institucional (`#modalAlcanceSerie`) erradicando la dependencia de `window.confirm`, detención explícita de propagación de eventos (`event.stopPropagation`) y delegación global para `#btnEliminarModal`. Sincronización de carga bajo demanda (`asegurarModal`) para el modal de seguridad y cambio de contraseña erradicando salidas silenciosas por colisiones con scripts legacy.
- **Aislamiento de Rate Limiter en Entornos Locales y Servidor Efímero de Tests (2026-09-11, Spec 019)**: Creación de `backend/src/utils/rateLimitHelpers.js` para omitir límites de tasa exclusivamente en loopback local (`127.0.0.1`) en entornos no productivos y omisión total en tests. Desacoplamiento del runner de pruebas unificado en puerto dedicado aislado `3099`, eliminando falsos positivos HTTP 429 durante pruebas de integración concurrentes con el servidor local en `3001`.
- **Estandarización de Calidad de Código con ESLint Flat Config en Backend (2026-09-11, Spec 020)**: Integración de `eslint@10.10.0` con Flat Config moderno (`backend/eslint.config.js`) adaptado para Node.js, enfocado en prevención de errores semánticos y de alcance, permitiendo variables no utilizadas con prefijo `_`. Ejecución automatizada con `npm run lint` reportando 0 errores y 0 advertencias sobre `src/` y `scripts/`.
- **Despliegue y Migración de Producción Zero Data Loss (2026-09-11)**: Protocolo seguro en 5 pasos para sincronización de base de datos en Supabase Producción (respaldo físico, DDL pre-despliegue en SQL Editor, migración transaccional idempotente `migrateEncryptPacientes.js` y push a `main`), garantizando compatibilidad absoluta y 100% de datos PII cifrados en producción sin tiempo de inactividad.
- **Cumplimiento Integral de la LFPDPPP y Validación Semántica de Consentimiento (2026-09-12, Spec 021)**: Actualización exhaustiva del Aviso de Privacidad (`privacidad.html`) conforme a la LFPDPPP, RLFPDPPP, Lineamientos del INAI y la NOM-004-SSA3-2012 (retención médica legal de 5 años y bloqueo, transparencia de cookies y remisiones cifradas a proveedores cloud). Blindaje con defensa en profundidad mediante validación estricta de `privacyCheck: true` con `z.literal(true)` en backend ([validators.js](file:///c:/Users/crist/Documents/Proyectos/Web%20PsicoLau/backend/src/utils/validators.js)) y frontend ([main.js](file:///c:/Users/crist/Documents/Proyectos/Web%20PsicoLau/js/main.js)), formalizado como regla constitucional §6.12 en `AGENTS.md`.
- **Rediseño Visual de Plantillas de Correo HTML Transaccionales (2026-09-13, Spec 022)**: Creación de layout base responsivo (`construirPlantillaBase`) en [emailService.js](file:///c:/Users/crist/Documents/Proyectos/Web%20PsicoLau/backend/src/services/emailService.js) con tablas HTML y CSS 100% inline compatible con Outlook, Gmail, Apple Mail y Yahoo. Erradicación del texto plano legacy *"Revisa el panel de administración para confirmarla"* y de referencias a horarios solicitados ficticios. Enfoque 100% de contacto para Laura con botones de acción directa a WhatsApp (`wa.me/`) y respuesta por correo, degradado institucional rosa `#EC5E86`, tarjetas estructuradas y cláusula de secreto profesional médico.
- **Arquitectura de Orquestación Multiagente SDD, Catálogo de Skills y Compuertas Fail-Fast (2026-10-26, Spec 023)**: Implantación de la arquitectura de Progressive Disclosure gobernada por `.agents/rules/orchestrator.md`. El Orquestador Central asume `spec-generator` como Skill pura en el chat principal para entrevista EARS y delega tareas en 4 subagentes ejecutables en `.agents/agents/` (`builder-frontend`, `builder-backend`, `auditor-calidad` en modo estricto de solo lectura, y `devops`), validados bajo contratos estructurados de Handshake. Compuerta fail-fast `.agents/hooks.json` con `quickCheck.js` que verifica sintaxis ESM (`test:syntax`) e imports (`test:imports`) en caliente tras cada edición. Rotación de memoria a ventana deslizante activa en `overview/` con archivo histórico en `overview/archive/` para máxima economía de tokens en `$boot`.
- **Blindaje XSS en Expedientes, Impresión Compatible con CSP, Anti-Caché PHI, Guardias CI y Cache-Busting Uniforme (2026-12-02, Spec 025)**: Centralización de escape HTML y validación de URLs (`sanitizarUrlSegura`) en `panel/js/utils/escapeHtml.js` cerrando vectores XSS y manejadores inline `onclick` (`data-nombre`) en `directorio.js` y `paciente.js`; migración de impresión de notas clínicas en `detalleSesion.js` a `abrirVentanaImpresion` (`window.open`) sin `<iframe>` para cumplir `frame-src 'none'`; incorporación de `Cache-Control: no-store, no-cache, must-revalidate, private` en `/panel` y `/panel/*` de `_headers`; guardia de secretos `scripts/checkSecretsGuard.js` (`--history` + `quickCheck.js`), ESLint universal con `eslint-plugin-security`, `node --watch` sin `nodemon`, suite unitaria en memoria `backend/scripts/testValidators.js` (`ASR = 0%`), y control de versiones estáticas (`scripts/bumpVersion.js` + `scripts/testCacheBusting.js`, `?v=1.01`).
- **Formulario de Contacto Asistido por WhatsApp (2026-12-02, Spec 026)**: Simplificación de `#contact-form` en `contacto.html` (nombre, motivo opcional, mensaje y consentimiento obligatorio LFPDPPP `#privacyCheck`, manteniendo `.btn` `#1E94A8` + SVG WhatsApp) y migración en `js/main.js` hacia redirección directa `https://wa.me/5216633641973?text=...` (`noopener,noreferrer`) con construcción segura de confirmación vía `createElement`/`textContent` (cero `innerHTML`) y cache-busting `?v=1.02`, preservando `POST /api/contacto` en backend.
- **Ergonomía y UX Clínica — Ola 2 (2026-12-02, Spec 027)**: Incorporación de `panel/js/utils/toastManager.js` + `panel/css/components/toasts.css` (notificaciones seguras vía `textContent`), cancelación diferida `5` s con **«Deshacer»** (`Map` por `citaId`) y erradicación de `window.confirm` en `citaState.js`; protección por inactividad de `90` min (`panel/js/utils/idleTimer.js`) integrada en `agenda/index.js` y `login.js`; ergonomía táctil móvil (`::after`, `.has-scroll-right`, auto-scroll a `.today-header`), modo enfoque desde buscador global (`irAFechaDeCita` + `desactivarModoEnfoque` en `weeklyTable.js` y `app.js`), tarifa base configurable `#dp_tarifa_base` (`getTarifaBaseConsulta()` en `config.js` respetando `cita.monto` > `tarifaDefecto` > `4000` > tarifa base), y cache-busting `?v=1.03`.
- **Seguridad Clínica Avanzada, Cifrado de Notas en Citas y Recordatorios — Ola 3 (2026-12-03, Spec 028)**: Control de versión JWT `Usuario.tokenVersion` con `POST /api/auth/logout` e invalidación atómica al cambiar contraseña; bitácora clínica inmutable NOM-004 (`LogAuditoriaClinica` + `auditLogger.js` asíncrono libre de PII/PHI sin UI visor); cifrado transparente `AES-256-GCM` de `Cita.notas` manteniendo el único textarea `#nc_notas` (`citaNotes.js` + `cifrarCita`/`descifrarCita` retrocompatible) con script Zero Data Loss `migrarNotasCitasSpec028.js` (`--dry-run` + `$transaction`) y DDL pre-despliegue `spec028_ddl_zero_data_loss.sql`; y políticas configurables `ConfiguracionRecordatorio` (`GET/PUT /api/configuracion/recordatorios` + modal `#modalConfigRecordatorios`) sincronizadas en WhatsApp (`whatsapp.js`) y correos de confirmación (`emailService.js`, `escapeHtml`), más cache-busting `?v=1.04`.
- **Visibilidad SEO / GEO / AEO / LLMO, Tarjeta Social Dedicada y Accesibilidad Pública — Ola 4 Frente A (2026-12-03, Spec 029)**: Adopción del estándar `llmstxt.org` (`llms.txt` + `llms-full.txt`) con `Content-Type: text/plain; charset=utf-8` en `_headers`, tarjeta Open Graph dedicada `assets/og-image.jpg` (`1200×630`) con retrato real y paleta oficial, meta tags GEO/`hreflang` alineados al 100% en línea (México y habla hispana internacional), `BreadcrumbList` + `knowsAbout` JSON-LD en las 10 páginas públicas, actualización de `sitemap.xml` y enlace accesible `.skip-link` inlined preservando 0 peticiones CSS bloqueantes.
- **CSP Estricto en `/panel` y Delegación Universal de Eventos — Ola 4 Frente B1 (2026-12-03, Spec 030)**: Eliminación completa de los `136` atributos HTML inline `on*=` en `panel/` (`86` en `agenda.html` y 9 partials de modales + `50` en plantillas de `11` módulos JS) mediante delegación centralizada idempotente (`WeakSet`) en `panel/js/agenda/ui/actionBindings.js` y `bindings/{agendaBindings.js, expedientesPagosBindings.js, formsInputsBindings.js}` (`data-action`, `data-backdrop-action`, `data-input-action`, `data-change-action`, `data-submit-action`, `stop-propagation`), preservando `.onclick` DOM JS en `citaState.js`/`colors.js`. Endurecimiento de `script-src` en `/panel` y `/panel/*` de `_headers` sin `'unsafe-inline'` (conservando `style-src 'self' 'unsafe-inline'` para la paleta de 24 colores, `frame-src 'none'`, aislamiento §6.7 y `Cache-Control: no-store...`), cache-busting `?v=1.05` y suite `testCspEstrictoPanelSpec030.js` (`ASR = 0%`).

