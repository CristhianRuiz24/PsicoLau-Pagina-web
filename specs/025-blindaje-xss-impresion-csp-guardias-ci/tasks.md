# Tareas de Implementación 025 — Blindaje XSS en Expedientes, Impresión Compatible con CSP, Anti-Caché PHI, Guardias CI y Cache-Busting Uniforme

> **Regla de ejecución**: Implementar y verificar una sola tarea atómica a la vez delegando en el subagente especialista correspondiente, y validar con `auditor-calidad` antes de avanzar a la siguiente.

---

## 📋 Lista de Tareas Atómicas

### [x] T1: Utilidad Central `escapeHtml.js` y Blindaje XSS en Directorio y Expediente
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-1`
- **Archivos**:
  - `panel/js/utils/escapeHtml.js` (Crear)
  - `panel/js/expedientes/render/notasList.js` (Modificar)
  - `panel/js/expedientes/directorio.js` (Modificar)
  - `panel/js/expedientes/paciente.js` (Modificar)
- **Acción**:
  - Crear `panel/js/utils/escapeHtml.js` exportando `escapeHtml` / `escapeHtmlText` (escapando `&`, `<`, `>`, `"`, `'`) y exponiendo `window.escapeHtml` / `window.escapeHtmlText` para retrocompatibilidad.
  - Actualizar `notasList.js` para reexportar desde `../../utils/escapeHtml.js` sin duplicar la lógica.
  - Escapar en `directorio.js` todas las interpolaciones dinámicas en `innerHTML` (`p.nombre`, `p.telefono`, `p.email`, `data.message`) y atributos inline.
  - Escapar en `paciente.js` el mensaje de error `data.message` antes de insertarlo en el DOM.
- **Hecho cuando**:
  - `npm run test:syntax` y `npm run test:imports` pasan al 100% y una inspección estática confirma que no quedan interpolaciones sin escape de `p.nombre`, `p.telefono`, `p.email` ni `data.message` en `directorio.js` y `paciente.js`.

---

### [x] T2: Impresión Compatible con CSP (`window.open`) y Anti-Caché PHI en `_headers`
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-2`, `RF-3`, `RF-4`
- **Archivos**:
  - `panel/js/expedientes/ui/detalleSesion.js` (Modificar)
  - `_headers` (Modificar)
- **Acción**:
  - Reemplazar en `detalleSesion.js` la creación e inyección de `#iframeImpresionExpediente` por un helper `abrirVentanaImpresion(htmlDoc)` usando `window.open('', '_blank')`, escribiendo el HTML, invocando `print()` al cargar y cerrando de forma segura.
  - Manejar explícitamente el caso `window.open` bloqueado (`null`) mostrando un aviso claro y no técnico a Laura indicando habilitar ventanas emergentes para `psicolau.com`.
  - Añadir `Cache-Control: no-store, no-cache, must-revalidate, private` en los bloques `/panel` y `/panel/*` de `_headers`, manteniendo intactas todas las directivas CSP y la segmentación por ruta (§6.7).
- **Hecho cuando**:
  - No existe ninguna creación ni referencia a `iframe` en `detalleSesion.js`, `npm run test:syntax` y `npm run test:imports` aprueban, y `_headers` conserva separación de CSP con `Cache-Control: no-store, no-cache, must-revalidate, private` en `/panel` y `/panel/*`.

---

### [x] T3: Guardia de Secretos, ESLint Universal de Seguridad, `node --watch` y `testValidators.js`
- **Subagente asignado**: `builder-backend`
- **Requisitos EARS**: `RF-5`, `RF-6`, `RF-7`
- **Archivos**:
  - `scripts/checkSecretsGuard.js` (Crear)
  - `scripts/hooks/quickCheck.js` (Modificar)
  - `eslint.config.js` (Crear en raíz)
  - `backend/eslint.config.js` (Modificar)
  - `backend/package.json` (Modificar)
  - `package.json` (Modificar)
  - `backend/scripts/testValidators.js` (Crear)
- **Acción**:
  - Crear `scripts/checkSecretsGuard.js` soportando escaneo del workspace e historial completo (`--history`) con excepciones explícitas y documentadas para fixtures ficticios de pruebas en `backend/scripts/`, integrándolo en `scripts/hooks/quickCheck.js` y como `npm run test:secrets`.
  - Instalar/configurar `eslint-plugin-security` y configurar ESLint Flat Config (`eslint.config.js` raíz y `backend/eslint.config.js`) cubriendo `backend/src/`, `backend/scripts/`, `panel/js/`, `js/` y `scripts/`.
  - Reemplazar `nodemon` por `node --watch src/index.js` en `backend/package.json` (eliminando `nodemon` de `devDependencies` y actualizando el lockfile).
  - Crear `backend/scripts/testValidators.js` (`npm run test:validators`) cubriendo casos válidos y ataques adversarios (`ASR = 0%`) sobre los 6 esquemas exportados en `backend/src/utils/validators.js`, corriendo 100% en memoria sin Supabase Dev.
- **Hecho cuando**:
  - `npm run test:secrets`, `npm run test:validators` y `npm run lint` ejecutan y aprueban con `0` errores sin requerir conexión a base de datos.

---

### [x] T4: Control Canónico de Versiones de Caché Estática (`?v=1.01`) en Web Pública y `/panel`
- **Subagente asignado**: `builder-frontend`
- **Requisitos EARS**: `RF-8`
- **Archivos**:
  - `scripts/bumpVersion.js` (Crear)
  - `scripts/testCacheBusting.js` (Crear)
  - `package.json` (Modificar)
  - `*.html` (10 páginas públicas), `panel/index.html`, `panel/agenda.html`, `panel/css/panel.css`, `panel/panel.css` y módulos en `panel/js/**/*.js` (Modificar referencias locales)
- **Acción**:
  - Crear `scripts/bumpVersion.js` y `scripts/testCacheBusting.js` para unificar y auditar la versión `?v=1.01` en:
    1. Enlaces `<script>`/`<link>` locales de las 10 páginas públicas `*.html` y de `panel/index.html` / `panel/agenda.html`.
    2. Directivas `@import` locales en `panel/css/panel.css` y `panel/panel.css`.
    3. Sentencias `import` / `export ... from` locales en `panel/js/**/*.js` (incluidos imports dinámicos si los hubiera).
  - Exponer `npm run test:cachebust` y `npm run version:bump` en `package.json`.
- **Hecho cuando**:
  - `npm run test:cachebust`, `npm run test:syntax`, `npm run test:imports` y `npm run lint` aprueban con `0` errores y todas las referencias locales comparten exactamente `?v=1.01`.

---

### [x] T5: Suite Integral Spec 025, Pre-Vuelo Completo y Dictamen de Auditoría
- **Subagente asignado**: `builder-backend` y `auditor-calidad`
- **Requisitos EARS**: `RF-1`..`RF-8`
- **Archivos**:
  - `backend/scripts/testBlindajeSpec025.js` (Crear)
- **Acción**:
  - Crear `backend/scripts/testBlindajeSpec025.js` validando automatizadamente todos los criterios RF-1 a RF-8 (sin requerir Supabase Dev activo).
  - Ejecutar `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `npm run test:validators`, `npm run lint` y `node backend/scripts/testBlindajeSpec025.js`.
  - Solicitar dictamen formal en modo estricto de solo lectura al subagente `auditor-calidad` (verificación RF por RF y 5 dimensiones técnicas).
- **Hecho cuando**:
  - Todas las compuertas aprueban al 100% y `auditor-calidad` emite veredicto `✅ APROBADO`.
