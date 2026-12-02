# Plan Técnico 025 — Blindaje XSS en Expedientes, Impresión Compatible con CSP, Anti-Caché PHI, Guardias CI y Cache-Busting Uniforme

## 1. Resumen de la Solución Técnica
La Spec 025 ejecuta los 5 frentes de la **Ola 1** de mejora continua sin cambios en base de datos ni dependencias de runtime en frontend:

1. **Sanitización XSS centralizada en Expedientes**:
   - Extracción del helper único `panel/js/utils/escapeHtml.js` (con compatibilidad ESM y puentes globales `window.escapeHtml` / `window.escapeHtmlText` para módulos y scripts legacy).
   - Consumo consistente en `panel/js/expedientes/directorio.js`, `panel/js/expedientes/paciente.js` y reexportación retrocompatible desde `panel/js/expedientes/render/notasList.js` para asegurar el escape de `nombre`, `telefono`, `email` y `data.message` antes de cualquier inserción en el DOM.
2. **Impresión compatible con CSP y cabeceras anti-caché PHI**:
   - Sustitución del `<iframe>` en `panel/js/expedientes/ui/detalleSesion.js` por `abrirVentanaImpresion(htmlDoc)` basada en `window.open('', '_blank')`, disparando `print()` cuando la ventana termina de cargar y mostrando un aviso empático en UI si `window.open` devuelve `null` (bloqueo de pop-ups).
   - Adición de `Cache-Control: no-store, no-cache, must-revalidate, private` en los bloques `/panel` y `/panel/*` de `_headers` para impedir almacenamiento local de vistas con datos clínicos sin tocar las directivas CSP segmentadas (§6.7).
3. **Guardias automáticas, ESLint universal y validadores en memoria**:
   - Creación de `scripts/checkSecretsGuard.js` para auditar archivos activos y todo el historial Git (`--history`), con lista blanca documentada exclusivamente para valores ficticios de prueba, conectado también al hook fail-fast `scripts/hooks/quickCheck.js`.
   - Configuración de ESLint Flat Config universal (`eslint.config.js` en raíz + actualización de `backend/eslint.config.js`) con `eslint-plugin-security` cubriendo `backend/src/`, `backend/scripts/`, `panel/js/`, `js/` y `scripts/`.
   - Sustitución de `nodemon` por `node --watch src/index.js` en `backend/package.json`.
   - Creación de `backend/scripts/testValidators.js` en memoria (`node:test` + `node:assert/strict`) para probar los 6 esquemas exportados en `backend/src/utils/validators.js`, incluyendo payloads adversarios (`ASR = 0%`) sin conexión a Supabase Dev.
4. **Control canónico de cache-busting (`?v=1.01`)**:
   - Creación de `scripts/bumpVersion.js` y `scripts/testCacheBusting.js` adaptados exactamente a la estructura de `Web PsicoLau` (10 páginas públicas `*.html`, `/panel/index.html`, `/panel/agenda.html`, `panel/css/panel.css`, `panel/panel.css` e imports ESM relativos en `panel/js/`).
   - Compatibilidad verificada con `scripts/testModuleImports.js` (su línea 85 ya limpia `?v=...` con `raw.split('?')[0]`).
5. **Verificación integral de la Spec**:
   - Suite `backend/scripts/testBlindajeSpec025.js` para validar los 8 requisitos funcionales de forma automatizada en memoria/estática.

---

## 2. Alineación con la Constitución
- **Principio 1 (Datos sensibles cifrados)**: No altera la capa criptográfica `AES-256-GCM`; evita además que el navegador cachee pantallas con datos ya descifrados mediante `Cache-Control: no-store` en `/panel*`.
- **Principio 2 (Entornos dev/prod separados)**: Ninguna tarea toca Supabase Producción; `testValidators.js` y `testBlindajeSpec025.js` corren en memoria sin depender de PostgreSQL Dev.
- **Principio 3 (Frontend simple sin dependencias innecesarias)**: Todo el código de cliente permanece en HTML5, CSS3 y Vanilla JavaScript ESM sin bundlers ni frameworks.
- **Principio 4 (Autenticación real sin atajos)**: Mantiene intactos JWT, `bcryptjs` y los middlewares de autenticación.
- **Principio 5 (CORS y superficie explícitos)**: Preserva `allowedOrigins` y endurece las cabeceras de `/panel*` sin relajar `frame-src 'none'`.
- **Principio 6 (No regresión para Laura)**: Mantiene intactos los contratos API, exportaciones globales y flujos de agenda, pagos, expedientes y contacto.

---

## 3. Módulos y Archivos Afectados

```text
Componente       | Archivos                                                | Tipo de cambio
-----------------|---------------------------------------------------------|------------------
Panel Utils      | panel/js/utils/escapeHtml.js                            | Crear (ESM)
Expedientes UI   | panel/js/expedientes/directorio.js                      | Modificar (escape XSS + ?v=)
Expedientes UI   | panel/js/expedientes/paciente.js                        | Modificar (escape XSS + ?v=)
Expedientes UI   | panel/js/expedientes/render/notasList.js                | Modificar (reexportar util + ?v=)
Expedientes UI   | panel/js/expedientes/ui/detalleSesion.js                | Modificar (window.open sin iframe + ?v=)
Panel ESM / CSS  | panel/js/**/*.js, panel/css/panel.css, panel/panel.css  | Modificar (?v=1.01 en imports/@import)
HTML Público/Pan | 10 *.html públicos, panel/index.html, panel/agenda.html | Modificar (?v=1.01 en CSS/JS locales)
Cabeceras Edge   | _headers                                                | Modificar (Cache-Control PHI en /panel*)
Tooling / Guard  | scripts/checkSecretsGuard.js                            | Crear
Tooling / Guard  | scripts/bumpVersion.js, scripts/testCacheBusting.js     | Crear
Tooling / Hooks  | scripts/hooks/quickCheck.js, package.json               | Modificar (hooks y scripts npm)
Lint / Backend   | eslint.config.js, backend/eslint.config.js              | Crear / Modificar (eslint-plugin-security)
Backend Pkg      | backend/package.json                                    | Modificar (node --watch, quitar nodemon, scripts)
Pruebas          | backend/scripts/testValidators.js                       | Crear (unitaria en memoria)
Pruebas          | backend/scripts/testBlindajeSpec025.js                  | Crear (verificación Spec 025)
```

---

## 4. Modelo de Datos y Esquema
*Sin cambios en `backend/prisma/schema.prisma`. No se requieren migraciones ni mutaciones de base de datos.*

---

## 5. Contratos de API / Cabeceras
No se añaden ni modifican endpoints REST. En `_headers` (Cloudflare Pages), las rutas `/panel` y `/panel/*` añaden la cabecera anti-caché conservando su CSP actual:

```text
/panel
  Cache-Control: no-store, no-cache, must-revalidate, private
  Content-Security-Policy: default-src 'self'; upgrade-insecure-requests; font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; img-src 'self' data:; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; connect-src 'self' https://api.psicolau.com https://*.psicolau.com https://cloudflareinsights.com; form-action 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';

/panel/*
  Cache-Control: no-store, no-cache, must-revalidate, private
  Content-Security-Policy: default-src 'self'; upgrade-insecure-requests; font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; img-src 'self' data:; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; connect-src 'self' https://api.psicolau.com https://*.psicolau.com https://cloudflareinsights.com; form-action 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';
```

---

## 6. Decisiones Técnicas y Alternativas Descartadas

| Decisión tomada | Razón técnica | Alternativa descartada y por qué |
|---|---|---|
| **Impresión vía `window.open` (`abrirVentanaImpresion`)** | Respeta `frame-src 'none'` en `/panel*` sin debilitar la protección contra framing y permite capturar bloqueo de pop-ups con un aviso amigable. | *Relajar `frame-src 'self'` en `_headers`*: Descartada porque abre superficie de ejecución de frames en la suite clínica. |
| **Utilidad única `panel/js/utils/escapeHtml.js`** | Elimina duplicación de `escapeHtmlText` (DRY) y unifica el escape para interpolaciones HTML y atributos en expedientes. | *Mantener copias locales por módulo*: Descartada porque favoreció que `directorio.js` y `paciente.js` quedaran con rutas sin escapar. |
| **Whitelist explícita y documentada en `checkSecretsGuard.js`** | Bloquea secretos reales en todo el historial Git (`--history`) evitando falsos positivos paralizantes sobre cadenas ficticias de tests TDD. | *Bloquear cualquier literal parecido a clave sin excepciones*: Descartada porque rompe los fixtures declarados en `backend/scripts/`. |
| **`node --watch src/index.js` y `eslint-plugin-security`** | Aprovecha el watcher nativo de Node.js reduciendo dependencias y CVEs de `nodemon`, y extiende análisis estático de seguridad a frontend y tooling. | *Mantener `nodemon` y ESLint solo en `backend/`*: Descartada por dejar sin cobertura de seguridad a `panel/js/`, `js/` y `scripts/`. |
| **Cache-busting `?v=` con scripts propios** | Invalida caché en Cloudflare Pages de forma determinista sin romper Constitución §3 ni introducir build steps. | *Introducir Vite/Webpack con hashes*: Descartada por contradecir la arquitectura sin bundler de `Web PsicoLau`. |

---

## 7. Estrategia de Pruebas y Validación
1. **Validadores estáticos y de caché**: `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`.
2. **Seguridad de repositorio y calidad**: `npm run test:secrets` (incluyendo `--history`) y `npm run lint` (`0` errores en `backend/`, `panel/js/`, `js/` y `scripts/`).
3. **Suite unitaria en memoria**: `npm run test:validators` (`node:test`, sin requerir Supabase Dev).
4. **Suite integral de la Spec 025**: `node backend/scripts/testBlindajeSpec025.js` validando RF-1..RF-8.
5. **Auditoría en modo solo lectura**: Dictamen formal `APROBADO` de `auditor-calidad` antes de cerrar la spec.
