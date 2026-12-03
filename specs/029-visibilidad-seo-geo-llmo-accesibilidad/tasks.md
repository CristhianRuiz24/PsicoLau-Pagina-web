# Tareas de Implementación 029 — Visibilidad SEO / GEO / AEO / LLMO, Tarjeta Social Dedicada y Accesibilidad Pública

> **Regla de ejecución**: Implementar y verificar una sola tarea atómica a la vez delegando en el subagente especialista correspondiente, y validar con `auditor-calidad` antes de avanzar a la siguiente.

---

## 📋 Lista de Tareas Atómicas

### [x] T1: Generación de la Tarjeta Social Dedicada `assets/og-image.jpg` (`1200×630`)
- **Subagente asignado**: `builder-frontend` (con revisión obligatoria de `auditor-calidad` e inspección visual directa)
- **Requisitos EARS**: `RF-3`
- **Archivos**:
  - `assets/og-image.jpg` (Crear, utilizando `assets/foto-laura.jpg` y `assets/logo.png`; sin dejar scripts temporales fuera de alcance)
- **Acción**:
  - Componer `assets/og-image.jpg` en resolución exacta `1200×630` px sobre fondo `#FDFBF9` con acentos oficiales (`#EC5E86`, `#1E94A8`, `#4A4A4A`), integrando el retrato oficial `assets/foto-laura.jpg`, logotipo `assets/logo.png`, *"PSICOLAU — Psicología y Resiliencia"*, *"Lic. Ana Laura Gómez Díaz"*, *"Psicóloga Clínica · Neurodivergencias y Trauma"*, *"Cédula Profesional: 14852385"* y *"Atención Psicológica 100% en Línea"*.
  - Optimizar peso (`<= 300 KB`, formato JPEG baseline) e inspeccionar visualmente el resultado.
- **Hecho cuando**:
  - `assets/og-image.jpg` mide exactamente `1200×630` px (`<= 300 KB`), muestra retrato real, logo y texto legibles sin recortes ni solapamientos en paleta oficial.

---

### [x] T2: Creación de `llms.txt`, `llms-full.txt`, Actualización de `sitemap.xml` y Cabeceras `_headers`
- **Subagente asignado**: `builder-frontend` (con revisión obligatoria de `auditor-calidad`)
- **Requisitos EARS**: `RF-1`, `RF-4`, `RF-6`
- **Archivos**:
  - `llms.txt` (Crear)
  - `llms-full.txt` (Crear)
  - `sitemap.xml` (Modificar: `<lastmod>`)
  - `_headers` (Modificar: cabeceras `/llms.txt` y `/llms-full.txt`)
- **Acción**:
  - Redactar `llms.txt` y `llms-full.txt` siguiendo el estándar `llmstxt.org` exclusivamente con datos reales verificados del sitio público (identidad, Cédula `14852385`, modalidad 100% en línea, neurodivergencias, trauma, libros, terapia grupal `$150 MXN/sesión`, honorarios individuales a confirmar por WhatsApp `+52 1 663 364 1973`, Línea de la Vida `800 911 2000` / `911`, `/privacidad`), sin menciones a consulta presencial ni a `/panel`.
  - Actualizar las fechas `<lastmod>` de las 10 URLs públicas en `sitemap.xml`.
  - Añadir bloques `/llms.txt` y `/llms-full.txt` en `_headers` con `Content-Type: text/plain; charset=utf-8` sin alterar las CSP públicas ni `/panel*`.
- **Hecho cuando**:
  - `llms.txt`, `llms-full.txt`, `sitemap.xml` y `_headers` son coherentes, no contienen rutas `/panel` ni referencias presenciales, y el XML es válido.

---

### [x] T3: Meta Tags GEO/`hreflang`, `og:image` `1200×630`, JSON-LD (`BreadcrumbList` / `knowsAbout`), Alineación 100% En Línea y `.skip-link` en las 10 Páginas Públicas
- **Subagente asignado**: `builder-frontend` (con revisión obligatoria de `auditor-calidad`)
- **Requisitos EARS**: `RF-2`, `RF-3`, `RF-4`, `RF-5`
- **Archivos**:
  - `index.html`, `sobre-mi.html`, `areas-de-atencion.html`, `experiencia.html`, `libros.html`, `contacto.html`, `terapias-grupales.html`, `preguntas-frecuentes.html`, `testimonios.html`, `privacidad.html` (Modificar)
  - `css/style.css` (Modificar: estilos `.skip-link` y `.skip-link:focus`)
- **Acción**:
  - En las 10 páginas públicas:
    - Añadir `content-language`, `geo.region="MX"`, `geo.placename="México — Atención Psicológica en Línea"` y enlaces `hreflang="es"` / `hreflang="x-default"` hacia la URL canónica.
    - Unificar `og:image` y `twitter:image` hacia `https://psicolau.com/assets/og-image.jpg` con `og:image:width` (`1200`), `og:image:height` (`630`) y `og:image:alt`.
    - Corregir menciones heredadas a atención "presencial" en metadatos/descripciones/JSON-LD y FAQ de `index.html`, `contacto.html` y `preguntas-frecuentes.html` (conservando intacto el aviso legal postal en `privacidad.html`).
    - Añadir JSON-LD `BreadcrumbList` en las 9 páginas internas y ampliar `index.html` con `knowsAbout`, `areaServed`, `availableLanguage` y servicios 100% en línea.
    - Insertar `<a class="skip-link" href="#main-content">Ir al contenido principal</a>` al inicio de `<body>` y añadir estilos `.skip-link` en `css/style.css` y en el `<style>` inlined del `<head>`.
- **Hecho cuando**:
  - Todos los `<script type="application/ld+json">` de las 10 páginas parsean sin error, no hay menciones "presencial" en metadatos ni FAQ fuera del deslinde legal de `privacidad.html`, y `test:cachebust` (`?v=1.04`) sigue pasando `6/6`.

---

### [x] T4: Suite Automatizada Spec 029, Auditoría Final Integral y Pre-Vuelo DevOps
- **Subagente asignado**: `builder-backend`, `auditor-calidad` y `devops`
- **Requisitos EARS**: `RF-6`
- **Archivos**:
  - `backend/scripts/testSeoGeoLlmoSpec029.js` (Crear)
- **Acción**:
  - Implementar `testSeoGeoLlmoSpec029.js` con `node:test` validando determinísticamente `RF-1`..`RF-5` (`llms.txt`, `llms-full.txt`, JPEG `1200×630` de `assets/og-image.jpg`, `JSON.parse()` de todos los JSON-LD, `BreadcrumbList`, `knowsAbout`, `geo.region`, `hreflang`, `.skip-link`, `_headers`, `sitemap.xml` y cero contradicciones con modalidad 100% en línea).
  - Auditar integralmente toda la Spec 029 con `auditor-calidad` (solo lectura) y ejecutar el pre-vuelo completo con `devops` (`test:syntax`, `test:imports`, `test:cachebust`, `test:secrets`, `test:validators`, `lint`, suites `023`..`029` y `npm --prefix backend test`).
- **Hecho cuando**:
  - `testSeoGeoLlmoSpec029.js` y todas las compuertas aprueban al `100%` con dictamen **`✅ APROBADO`** de `auditor-calidad` y pre-vuelo verde de `devops`.
