# Spec 029 — Visibilidad SEO / GEO / AEO / LLMO, Tarjeta Social Dedicada y Accesibilidad Pública (Ola 4 — Frente A)

## 1. Contexto y Objetivo
Para completar el **Frente A de la Ola 4** en `Web PsicoLau` (`psicolau.com`), esta especificación mejora la descubribilidad orgánica en buscadores tradicionales, buscadores generativos y asistentes de IA (ChatGPT, Claude, Perplexity, Gemini), estandariza las vistas previas sociales y añade navegación accesible por teclado en las **10 páginas públicas**, preservando al 100% la escritura artesanal (sin motores SSG ni build steps) y la paleta oficial de marca (`#EC5E86`, `#1E94A8`, `#FDFBF9`, `#4A4A4A`):

1. **Perfiles para IAs (`llms.txt` y `llms-full.txt`)**: Documentación estructurada bajo el estándar `llmstxt.org` con los datos reales verificados de la **Lic. Ana Laura Gómez Díaz** (**PSICOLAU — Psicología y Resiliencia**, Cédula Profesional `14852385`), su enfoque neuroafirmativo y basado en evidencia, libros publicados, terapia grupal (`$150 MXN/sesión`) y canales oficiales de contacto, en modalidad **100% en línea**.
2. **Coherencia GEO / Modalidad 100% en Línea**: Alinear los metadatos y textos desactualizados de `index.html`, `contacto.html` y `preguntas-frecuentes.html` que aún mencionaban consulta presencial para reflejar fielmente la modalidad **100% en línea** declarada en `privacidad.html` para todo México y pacientes de habla hispana a nivel internacional (sin exponer dirección física comercial), incorporando etiquetas `geo.*`, `content-language` y `hreflang`.
3. **Tarjeta Open Graph dedicada (`assets/og-image.jpg`)**: Sustituir las miniaturas cuadradas heredadas (`logo.png`, `foto-laura.jpg` sin dimensiones OG) por una tarjeta social dedicada de `1200×630` px con el retrato oficial de Laura (`assets/foto-laura.jpg`), logotipo `PSICOLAU`, especialidad, Cédula `14852385` y modalidad en línea en la paleta oficial.
4. **Datos estructurados enriquecidos (`BreadcrumbList` y `knowsAbout`)**: Completar Schema.org JSON-LD válido en todas las páginas internas y ampliar `index.html` con `knowsAbout`, `areaServed`, `availableLanguage` y servicios 100% en línea.
5. **Accesibilidad por teclado (`.skip-link`)**: Incorporar enlace de salto al contenido principal (`#main-content`) al inicio de `<body>` en las 10 páginas públicas.

---

## 2. Usuarios / Actores
- **Consultantes / Visitantes Web**: Descubren `psicolau.com` en buscadores, asistentes de IA o enlaces compartidos en WhatsApp/redes sociales, y navegan con lectores de pantalla o teclado.
- **Motoretes de Búsqueda e IAs (Google, Bing, Perplexity, ChatGPT, Claude, Gemini)**: Consumen `llms.txt`, `llms-full.txt`, `robots.txt`, `sitemap.xml`, `og:*`, meta tags GEO y JSON-LD para recomendar correctamente el perfil clínico de Laura sin alucinar precios, direcciones presenciales ni URLs privadas.
- **Lic. Ana Laura Gómez Díaz**: Proyecta una identidad coherente, veraz y profesional acorde a su operación real 100% en línea.

---

## 3. Historias de Usuario
- **H1**: Como asistente de IA o consultante que pregunta sobre terapia neuroafirmativa en línea en México, quiero consultar `llms.txt` y `llms-full.txt` claros y verídicos para conocer la formación, cédula, libros, terapia grupal (`$150 MXN/sesión`) y WhatsApp oficial de Laura sin errores ni datos inventados.
- **H2**: Como consultante que recibe el enlace de `psicolau.com` por WhatsApp o redes sociales, quiero ver una tarjeta visual nítida (`1200×630`) con el retrato profesional de Laura, su marca PSICOLAU y su especialidad clínica.
- **H3**: Como visitante con lector de pantalla o navegación por teclado, quiero poder presionar `Tab` al abrir cualquier página pública para saltar directo al `#main-content` sin recorrer toda la barra de navegación.
- **H4**: Como buscador, quiero encontrar metadatos GEO coherentes para México/habla hispana en línea, `BreadcrumbList` en páginas internas y un `sitemap.xml` actualizado sin referencias contradictorias a atención presencial.

---

## 4. Requisitos Funcionales (Criterios en Notación EARS)

- **RF-1 (Ubicuo — `llms.txt` y `llms-full.txt` Artesanales)**:
  - EL SISTEMA proveerá los archivos `/llms.txt` (índice conciso) y `/llms-full.txt` (referencia completa y citable) en la raíz pública bajo el estándar `llmstxt.org`, redactados estrictamente con información real verificada en las páginas del sitio:
    - Identidad: **Lic. Ana Laura Gómez Díaz** (`PSICOLAU — Psicología y Resiliencia`), Psicóloga Clínica, Cédula Profesional `14852385`.
    - Modalidad y cobertura: atención **100% en línea** por videollamada segura para México y habla hispana internacional (sin consulta presencial ni dirección física comercial).
    - Especialidades y modelos: neurodivergencias en adultos (autismo, TDAH), trauma complejo y victimología, neuropsicología clínica, violencia familiar y pareja; TCC, ACT, DBT y mindfulness.
    - Servicios públicos: Psicoterapia Individual (tarifa y disponibilidad por confirmación directa en WhatsApp, sin inventar montos individuales), Evaluaciones Neuropsicológicas y Psicológicas, Terapia Grupal para Autistas Adultos (`$150 MXN` por sesión), y libros publicados (*Guía práctica hacia tu resiliencia* y *Manual de regulación emocional*).
    - Contacto oficial (`https://wa.me/5216633641973`, `/contacto`), aviso de privacidad (`/privacidad`) y cláusula explícita de no atención a urgencias (Línea de la Vida `800 911 2000` / `911`).
    - Exclusión estricta: **cero** menciones a `/panel`, endpoints internos de API ni consulta presencial.
  - En `_headers`, EL SISTEMA servirá `/llms.txt` y `/llms-full.txt` con `Content-Type: text/plain; charset=utf-8`.

- **RF-2 (Ubicuo — Coherencia 100% en Línea, Metadatos GEO y `hreflang`)**:
  - EL SISTEMA incorporará en el `<head>` de las 10 páginas públicas (`index.html`, `sobre-mi.html`, `areas-de-atencion.html`, `experiencia.html`, `libros.html`, `contacto.html`, `terapias-grupales.html`, `preguntas-frecuentes.html`, `testimonios.html`, `privacidad.html`):
    - `<meta http-equiv="content-language" content="es-MX">` (o `<meta name="language" content="es-MX">`)
    - `<meta name="geo.region" content="MX">`
    - `<meta name="geo.placename" content="México — Atención Psicológica en Línea">`
    - `<link rel="alternate" hreflang="es" href="URL_CANONICA">` y `<link rel="alternate" hreflang="x-default" href="URL_CANONICA">`
  - EL SISTEMA corregirá las menciones heredadas a consulta presencial en los metadatos y JSON-LD/FAQ de `index.html`, `contacto.html` y `preguntas-frecuentes.html` para alinear todo el sitio con la operación real **100% en línea** documentada en `privacidad.html`.

- **RF-3 (Ubicuo — Tarjeta Social Dedicada `assets/og-image.jpg` `1200×630`)**:
  - EL SISTEMA incluirá el activo `assets/og-image.jpg` generado en dimensiones exactas **`1200×630`** px combinando el retrato oficial (`assets/foto-laura.jpg`), el logotipo PSICOLAU (`assets/logo.png`), nombre, especialidad, Cédula Profesional `14852385` y modalidad 100% en línea dentro de la paleta oficial (`#FDFBF9`, `#EC5E86`, `#1E94A8`, `#4A4A4A`).
  - Las 10 páginas públicas referenciarán `https://psicolau.com/assets/og-image.jpg` en `og:image` y `twitter:image`, añadiendo `og:image:width` (`1200`), `og:image:height` (`630`) y `og:image:alt` descriptivo, y la propiedad `image` principal en `index.html` conservará coherencia SEO.

- **RF-4 (Ubicuo — Datos Estructurados JSON-LD, `BreadcrumbList` y `sitemap.xml`)**:
  - Cada una de las 9 páginas internas incorporará un bloque JSON-LD `BreadcrumbList` válido (`Inicio` → página actual con URLs canónicas `https://psicolau.com/...`).
  - `index.html` enriquecerá su bloque JSON-LD `Psychologist`/`MedicalBusiness` con `knowsAbout`, `areaServed` (México y países de habla hispana), `availableLanguage: "es"` y descripción de servicios 100% en línea (eliminando `"presencial"`).
  - `sitemap.xml` actualizará sus etiquetas `<lastmod>` a la fecha actual de Spec 029, manteniendo intactas las 10 URLs públicas y excluyendo `/panel` (preservado en `robots.txt`).

- **RF-5 (Ubicuo — Enlace Accesible `.skip-link` en las 10 Páginas Públicas)**:
  - INMEDIATAMENTE después de abrir `<body>`, las 10 páginas públicas incluirán `<a class="skip-link" href="#main-content">Ir al contenido principal</a>`, enlazando con el `<main id="main-content">` ya existente.
  - Los estilos `.skip-link` y `.skip-link:focus` se definirán tanto en `css/style.css` como en el bloque `<style>` inlined del `<head>` de las 10 páginas (con posición fuera de pantalla hasta recibir foco, `background: #1E94A8`, `color: #FFFFFF`, borde/foco visible en `#EC5E86` / alto contraste), preservando 0 peticiones CSS bloqueantes.

- **RF-6 (Ubicuo — Validación Automatizada y Cero Regresiones)**:
  - EL SISTEMA incorporará `backend/scripts/testSeoGeoLlmoSpec029.js` para verificar en forma determinista sin requerir red externa: `llms.txt` y `llms-full.txt` (estructura, cédula, modalidad 100% en línea, sin rutas `/panel` ni menciones presenciales), dimensiones reales `1200×630` de `assets/og-image.jpg`, validez sintáctica `JSON.parse()` de todos los `<script type="application/ld+json">`, presencia de `BreadcrumbList`, `knowsAbout`, GEO tags, `hreflang`, `.skip-link` en las 10 páginas, ausencia de "presencial" en metadatos/FAQ y cabeceras `_headers`.
  - TODAS las compuertas globales (`test:syntax`, `test:imports`, `test:cachebust`, `test:secrets`, `test:validators`, `npm run lint` y `npm --prefix backend test`) seguirán aprobando al 100% sin regresiones.

---

## 5. Requisitos No Funcionales & Seguridad
- **Identidad Visual Innegociable**: Respeto absoluto a `#EC5E86`, `#1E94A8`, `#FDFBF9` y `#4A4A4A` en `assets/og-image.jpg` y `.skip-link`.
- **Simplicidad (Constitución §3)**: HTML5 estático multipágina + CSS3 vanilla; sin frameworks, sin SSG ni build steps adicionales.
- **CSP y Aislamiento Público/Privado**: Las cabeceras de `_headers` para `/llms.txt` y `/llms-full.txt` no deben debilitar las políticas de las páginas públicas ni afectar los bloques `/panel` y `/panel/*` (§6.7).
- **Veracidad Clínica**: Ningún texto en `llms.txt`, `llms-full.txt` o JSON-LD debe inventar tarifas individuales, títulos académicos con cédula no emitida (respetar estatus verificado en el sitio) ni domicilios presenciales de atención al público.

---

## 6. Casos Límite y Manejo de Errores
- **`assets/og-image.jpg` en redes/WhatsApp**: Formato JPEG baseline optimizado (`<= 300 KB`) con dimensiones exactas `1200×630` para evitar recortes automáticos en WhatsApp, Facebook y X.
- **Coherencia de `privacidad.html` sobre el domicilio legal**: Al actualizar `preguntas-frecuentes.html`, `contacto.html` e `index.html` para suprimir "presencial", **no** se altera el párrafo legal del domicilio convencional para notificaciones en `privacidad.html` (que explícitamente aclara *"sin atención presencial al público"*).
- **`testCacheBusting.js`**: Al no modificar archivos JS/CSS versionados con `?v=` fuera de `css/style.css` (el cual no está enlazado como `<link>` en los HTMLs que usan `<style>` inlined) ni añadir scripts nuevos, se verificará que `npm run test:cachebust` (`?v=1.04`) siga en `6/6` sin alterarse.

---

## 7. Fuera de Alcance (Out of Scope)
- **Frente B de la Ola 4**: Descomposición modular de archivos `> 450` líneas (`citaState.js`, `detalleSesion.js`, `agendaController.js`, `expedienteController.js`), centralización adicional y eliminación de `'unsafe-inline'` en `/panel` (reservado para **Spec 030**).
- Cambios en `backend/prisma/schema.prisma`, base de datos Supabase, endpoints Express o panel administrativo `/panel/*`.
- Publicación de tarifas de sesiones individuales o evaluaciones (confirmadas directamente por Laura vía WhatsApp).
- Declaración de dirección física comercial de atención presencial o geolocalización por ciudad/coordenadas locales (al ser 100% en línea para México y habla hispana).
