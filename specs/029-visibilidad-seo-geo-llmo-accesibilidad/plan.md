# Plan Técnico 029 — Visibilidad SEO / GEO / AEO / LLMO, Tarjeta Social Dedicada y Accesibilidad Pública

## 1. Resumen de la Solución Técnica
Implementación artesanal sobre los archivos estáticos públicos de `psicolau.com`, sin introducir motores SSG, build steps, cambios en `/panel` ni modificaciones en PostgreSQL/Express:

1. **Tarjeta Social Dedicada `assets/og-image.jpg` (`1200×630`)**:
   - Composición gráfica de `1200×630` px usando las herramientas disponibles en el entorno (`python3` con Pillow o `convert`/ImageMagick + fuentes del sistema, o generación desde los activos originales `assets/foto-laura.jpg` y `assets/logo.png`).
   - Diseño en paleta oficial: fondo marfil suave `#FDFBF9` con barra lateral/superior en `#EC5E86` y `#1E94A8`, retrato oficial circular o enmarcado de **Ana Laura Gómez Díaz** (`assets/foto-laura.jpg`), logotipo `PSICOLAU`, título *"PSICOLAU — Psicología y Resiliencia"*, especialidad *"Psicóloga Clínica · Neurodivergencias y Trauma"*, *"Cédula Profesional: 14852385"* y insignia *"Atención Psicológica 100% en Línea · México e Internacional"*.
   - Optimización JPEG baseline (`<= 300 KB`) y verificación visual directa leyendo la imagen generada (`read_file` en imagen) para validar legibilidad y proporciones antes de auditar.

2. **Perfiles LLMO (`llms.txt` y `llms-full.txt`), `sitemap.xml`, `robots.txt` y `_headers`**:
   - Crear `llms.txt` (resumen conciso estándar `llmstxt.org` con secciones `>`, enlaces con descripción a todas las páginas relevantes, datos de identidad y contacto) y `llms-full.txt` (versión extensa estructurada con formación, modelos terapéuticos TCC/ACT/DBT, libros con resumen y enlace, terapia grupal `$150 MXN`, FAQs resumidas y protocolo de no-emergencias).
   - Actualizar `<lastmod>` en `sitemap.xml` a `2026-12-03` manteniendo intactas las 10 URLs públicas. Verificar que `robots.txt` mantiene `Disallow: /panel/` y referencia `Sitemap: https://psicolau.com/sitemap.xml`.
   - En `_headers`: añadir bloques explícitos para `/llms.txt` y `/llms-full.txt` con `Content-Type: text/plain; charset=utf-8` sin tocar el bloque `/*` ni los bloques `/panel` / `/panel/*`.

3. **Actualización SEO / GEO / AEO / Accesibilidad en las 10 Páginas Públicas (`*.html`) + `css/style.css`**:
   - En los 10 archivos públicos (`index.html`, `sobre-mi.html`, `areas-de-atencion.html`, `experiencia.html`, `libros.html`, `contacto.html`, `terapias-grupales.html`, `preguntas-frecuentes.html`, `testimonios.html`, `privacidad.html`):
     - Insertar `<meta http-equiv="content-language" content="es-MX">`, `<meta name="geo.region" content="MX">`, `<meta name="geo.placename" content="México — Atención Psicológica en Línea">`, `<link rel="alternate" hreflang="es" href="...">` y `<link rel="alternate" hreflang="x-default" href="...">`.
     - Actualizar `og:image` y `twitter:image` hacia `https://psicolau.com/assets/og-image.jpg`, añadiendo `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">` y `<meta property="og:image:alt" content="...">`.
     - Corregir menciones desactualizadas a atención "presencial" en `<meta name="description">`, `<meta name="twitter:description">`, JSON-LD (`index.html` y `preguntas-frecuentes.html`) y texto FAQ correspondiente, dejando **100% en línea** en coherencia con `privacidad.html`.
     - Añadir bloque JSON-LD `BreadcrumbList` válido en las 9 páginas internas (`Inicio` → página actual) y ampliar `index.html` con `knowsAbout`, `areaServed`, `availableLanguage: "es"` y descripción 100% en línea.
     - Insertar `<a class="skip-link" href="#main-content">Ir al contenido principal</a>` inmediatamente después de `<body>` y añadir reglas `.skip-link` / `.skip-link:focus` tanto en `css/style.css` como en el bloque `<style>` inlined del `<head>` de las 10 páginas.

4. **Suite de Verificación Spec 029 y Compuertas Globales**:
   - Crear `backend/scripts/testSeoGeoLlmoSpec029.js` (motor `node:test`, sin requerir servidor ni BD, `< 1 s`) validando programáticamente `RF-1`..`RF-5`: presencia/estructura de `llms.txt` y `llms-full.txt`, lectura de cabecera SOF JPEG de `assets/og-image.jpg` verificando exactamente `1200×630` px y tamaño `<= 300 KB`, parseo `JSON.parse()` de todos los JSON-LD en las 10 páginas, existencia de `BreadcrumbList`, `knowsAbout`, `geo.region`, `hreflang`, `.skip-link`, ausencia de `"presencial"` en metadatos/llms y cabeceras `_headers`.

---

## 2. Alineación con la Constitución
- **Principio 1 y 2**: Sin cambios en cifrado, base de datos ni entornos Supabase.
- **Principio 3 (Frontend simple)**: HTML5 estático + CSS3 vanilla puro, manteniendo la arquitectura de Critical CSS inlined con 0 peticiones CSS bloqueantes.
- **Principio 4 y 5 (Auth y CORS)**: El sitio público mantiene intactas sus CSP Grado A+ y el panel administrativo `/panel/*` no se modifica en absoluto.
- **Principio 6 (No regresión)**: Sin alterar el funcionamiento del formulario WhatsApp (Spec 026), reproductores multimedia ni suite clínica (`/panel`).

---

## 3. Módulos y Archivos Afectados

```text
Componente     | Archivos                                                   | Tipo de cambio
---------------|------------------------------------------------------------|---------------
Activos        | assets/og-image.jpg                                        | Crear (1200x630)
SEO / LLMO     | llms.txt, llms-full.txt                                    | Crear
               | sitemap.xml, _headers                                      | Modificar
Páginas Web    | index.html, sobre-mi.html, areas-de-atencion.html,         | Modificar
               | experiencia.html, libros.html, contacto.html,              | Modificar
               | terapias-grupales.html, preguntas-frecuentes.html,         | Modificar
               | testimonios.html, privacidad.html, css/style.css           | Modificar
Pruebas        | backend/scripts/testSeoGeoLlmoSpec029.js                   | Crear
```

---

## 4. Decisiones Técnicas y Alternativas Descartadas

| Decisión tomada | Razón técnica | Alternativa descartada y por qué |
|---|---|---|
| **Composición programática de `assets/og-image.jpg` con `foto-laura.jpg` + `logo.png` en paleta oficial** | Aprovecha los activos reales aprobados de Laura con texto tipográfico exacto (`1200×630`, Cédula `14852385`) sin inventar rasgos faciales con IA. | *Generar una cara sintética o usar solo `logo.png` cuadrado*: La primera comprometería autenticidad clínica y la segunda produce recorte pobre en WhatsApp/Facebook. |
| **Estilos `.skip-link` tanto en `css/style.css` como en `<style>` inlined de los 10 HTML** | El sitio público usa Critical CSS inlined (`0` peticiones bloqueantes en Lighthouse/PageSpeed, Spec 006/007); omitirlo en `<style>` haría invisible o roto el salto visual en vivo. | *Añadir `<link rel="stylesheet" href="css/style.css">`*: Introduciría una petición bloqueante que degradaría Core Web Vitals ya optimizados. |
| **Mantener `geo.region="MX"` y modalidad 100% en línea sin dirección física comercial** | Refleja la operación real de Laura y el aviso legal de `privacidad.html` sin inducir citas presenciales erróneas. | *Inventar `PostalAddress` pública o coordenadas GPS*: Contradice la operación real y la decisión del usuario (Opción A). |
| **Separar Frente A (Spec 029) de Frente B (Spec 030)** | Aísla cambios editoriales/SEO de la refactorización ESM/CSP del panel clínico, minimizando riesgos de regresión. | *Unificar ambos frentes*: Mezclaría 10 páginas públicas con refactor de >2,600 líneas del panel en un solo commit. |

---

## 5. Estrategia de Pruebas y Validación
1. Verificación visual de `assets/og-image.jpg` tras crearla en `T1` para asegurar alineación, contraste y cero textos recortados.
2. `node --test backend/scripts/testSeoGeoLlmoSpec029.js` validando todas las aserciones de `RF-1`..`RF-5` y parseando JSON-LD de las 10 páginas.
3. Compuertas globales: `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `npm run test:validators`, `npm run lint` y `npm --prefix backend test` contra Supabase Dev.
