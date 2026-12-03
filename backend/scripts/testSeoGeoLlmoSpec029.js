/**
 * backend/scripts/testSeoGeoLlmoSpec029.js
 *
 * Suite automatizada (100% determinista en sistema de archivos/memoria, sin servidor HTTP ni BD)
 * para la Spec 029: "Visibilidad SEO / GEO / AEO / LLMO, Tarjeta Social Dedicada y Accesibilidad Pública".
 *
 * Requisitos Verificados (Notación EARS):
 * - RF-1: llms.txt, llms-full.txt (estructura llmstxt.org, datos verificados, exclusiones estrictas)
 *         y cabeceras explícitas en _headers sin debilitar /* ni /panel*.
 * - RF-2: Metadatos GEO (content-language, geo.region, geo.placename), enlaces hreflang
 *         consistentes con canonical y coherencia 100% en línea (cero "presencial" fuera del deslinde legal).
 * - RF-3: Tarjeta social assets/og-image.jpg (JPEG baseline/SOF exactamente 1200x630 px, <= 300 KB)
 *         y meta tags og:image / twitter:image / og:image:width / og:image:height / og:image:alt en las 10 páginas.
 * - RF-4: Validez sintáctica de los 19 bloques JSON-LD, BreadcrumbList (2 pasos) en las 9 páginas internas,
 *         knowsAbout / areaServed / availableLanguage / telephone / image en index.html, sitemap.xml y robots.txt.
 * - RF-5: Accesibilidad .skip-link después de <body>, <main id="main-content">, Critical CSS inlined
 *         sin petición bloqueante a css/style.css y estilos alineados en css/style.css.
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '../..');

const PAGINAS_PUBLICAS = [
  { archivo: 'index.html', canonical: 'https://psicolau.com/', esInicio: true },
  { archivo: 'sobre-mi.html', canonical: 'https://psicolau.com/sobre-mi', esInicio: false },
  { archivo: 'areas-de-atencion.html', canonical: 'https://psicolau.com/areas-de-atencion', esInicio: false },
  { archivo: 'experiencia.html', canonical: 'https://psicolau.com/experiencia', esInicio: false },
  { archivo: 'libros.html', canonical: 'https://psicolau.com/libros', esInicio: false },
  { archivo: 'contacto.html', canonical: 'https://psicolau.com/contacto', esInicio: false },
  { archivo: 'terapias-grupales.html', canonical: 'https://psicolau.com/terapias-grupales', esInicio: false },
  { archivo: 'preguntas-frecuentes.html', canonical: 'https://psicolau.com/preguntas-frecuentes', esInicio: false },
  { archivo: 'testimonios.html', canonical: 'https://psicolau.com/testimonios', esInicio: false },
  { archivo: 'privacidad.html', canonical: 'https://psicolau.com/privacidad', esInicio: false }
];

const OG_IMAGE_URL = 'https://psicolau.com/assets/og-image.jpg';
const MAX_OG_IMAGE_BYTES = 307200; // 300 KB

function leerArchivoUtf8(rutaRelativa) {
  return fs.readFileSync(path.join(ROOT_DIR, rutaRelativa), 'utf8');
}

function leerArchivoBuffer(rutaRelativa) {
  return fs.readFileSync(path.join(ROOT_DIR, rutaRelativa));
}

function parsearAtributosTag(tagHtml) {
  const attrs = new Map();
  const attrRegex = /([a-zA-Z0-9:-]+)\s*=\s*"([^"]*)"/g;
  let match;
  while ((match = attrRegex.exec(tagHtml)) !== null) {
    attrs.set(match[1].toLowerCase(), match[2]);
  }
  return attrs;
}

function extraerEtiquetas(html, tagName) {
  const resultados = [];
  const lower = html.toLowerCase();
  const prefix = `<${tagName.toLowerCase()}`;
  let pos = 0;

  while (pos < lower.length) {
    const start = lower.indexOf(prefix, pos);
    if (start === -1) break;
    const delim = lower.charAt(start + prefix.length);
    if (delim !== ' ' && delim !== '\t' && delim !== '\r' && delim !== '\n' && delim !== '>') {
      pos = start + prefix.length;
      continue;
    }
    const end = html.indexOf('>', start);
    if (end === -1) break;
    const raw = html.slice(start, end + 1);
    resultados.push({
      raw,
      attrs: parsearAtributosTag(raw)
    });
    pos = end + 1;
  }

  return resultados;
}

function extraerBloquesJsonLd(html) {
  const bloques = [];
  const lower = html.toLowerCase();
  let pos = 0;

  while (pos < lower.length) {
    const start = lower.indexOf('<script', pos);
    if (start === -1) break;
    const tagEnd = html.indexOf('>', start);
    if (tagEnd === -1) break;

    const openTag = html.slice(start, tagEnd + 1);
    const attrs = parsearAtributosTag(openTag);
    const closeStart = lower.indexOf('</script>', tagEnd + 1);
    if (closeStart === -1) break;

    if ((attrs.get('type') || '').toLowerCase() === 'application/ld+json') {
      const contenido = html.slice(tagEnd + 1, closeStart).trim();
      bloques.push(contenido);
    }

    pos = closeStart + '</script>'.length;
  }

  return bloques;
}

function extraerBloquesStyle(html) {
  const estilos = [];
  const lower = html.toLowerCase();
  let pos = 0;

  while (pos < lower.length) {
    const start = lower.indexOf('<style', pos);
    if (start === -1) break;
    const delim = lower.charAt(start + '<style'.length);
    if (delim !== ' ' && delim !== '\t' && delim !== '\r' && delim !== '\n' && delim !== '>') {
      pos = start + '<style'.length;
      continue;
    }
    const tagEnd = html.indexOf('>', start);
    if (tagEnd === -1) break;
    const closeStart = lower.indexOf('</style>', tagEnd + 1);
    if (closeStart === -1) break;

    estilos.push(html.slice(tagEnd + 1, closeStart));
    pos = closeStart + '</style>'.length;
  }

  return estilos;
}

function parsearHeadersCloudflare(contenido) {
  const rutas = new Map();
  let rutaActual = null;

  for (const lineaCruda of contenido.split(/\r?\n/)) {
    const sinTrim = lineaCruda;
    const trimmed = sinTrim.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (!sinTrim.startsWith(' ') && !sinTrim.startsWith('\t')) {
      rutaActual = trimmed;
      if (!rutas.has(rutaActual)) {
        rutas.set(rutaActual, []);
      }
    } else if (rutaActual) {
      rutas.get(rutaActual).push(trimmed);
    }
  }

  return rutas;
}

function leerDimensionesJpeg(buffer) {
  if (buffer.length < 4) {
    throw new Error('Archivo JPEG demasiado pequeño');
  }
  if (buffer.readUInt8(0) !== 0xFF || buffer.readUInt8(1) !== 0xD8) {
    throw new Error('Cabecera SOI JPEG (0xFF 0xD8) inválida');
  }
  if (buffer.readUInt8(buffer.length - 2) !== 0xFF || buffer.readUInt8(buffer.length - 1) !== 0xD9) {
    throw new Error('Marcador EOI JPEG (0xFF 0xD9) ausente al final del archivo');
  }

  let offset = 2;
  while (offset + 1 < buffer.length) {
    if (buffer.readUInt8(offset) !== 0xFF) {
      throw new Error(`Marcador JPEG inválido en offset ${offset}`);
    }

    while (offset < buffer.length && buffer.readUInt8(offset) === 0xFF) {
      offset += 1;
    }
    if (offset >= buffer.length) break;

    const marker = buffer.readUInt8(offset);
    offset += 1;

    if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
      continue;
    }
    if (marker === 0xDA) {
      break;
    }
    if (offset + 1 >= buffer.length) {
      break;
    }

    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      throw new Error(`Longitud de segmento JPEG inválida (${segmentLength}) en offset ${offset}`);
    }

    if (marker === 0xC0 || marker === 0xC2) {
      if (segmentLength < 7) {
        throw new Error('Segmento SOF JPEG truncado');
      }
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      return { marker, width, height };
    }

    offset += segmentLength;
  }

  throw new Error('No se encontró marcador JPEG SOF0 (0xC0) ni SOF2 (0xC2)');
}

function extraerEntradasSitemap(xml) {
  const entradas = [];
  let pos = 0;

  while (pos < xml.length) {
    const urlStart = xml.indexOf('<url>', pos);
    if (urlStart === -1) break;
    const urlEnd = xml.indexOf('</url>', urlStart);
    if (urlEnd === -1) break;

    const bloque = xml.slice(urlStart, urlEnd + '</url>'.length);
    const locStart = bloque.indexOf('<loc>');
    const locEnd = bloque.indexOf('</loc>');
    const lastmodStart = bloque.indexOf('<lastmod>');
    const lastmodEnd = bloque.indexOf('</lastmod>');

    assert.ok(locStart !== -1 && locEnd > locStart, `Entrada de sitemap sin <loc>: ${bloque}`);
    assert.ok(lastmodStart !== -1 && lastmodEnd > lastmodStart, `Entrada de sitemap sin <lastmod>: ${bloque}`);

    entradas.push({
      loc: bloque.slice(locStart + '<loc>'.length, locEnd).trim(),
      lastmod: bloque.slice(lastmodStart + '<lastmod>'.length, lastmodEnd).trim()
    });

    pos = urlEnd + '</url>'.length;
  }

  return entradas;
}

function obtenerLineasConCoincidencia(texto, subcadenaLower) {
  const coincidencias = [];
  const lineas = texto.split(/\r?\n/);
  for (const [idx, linea] of lineas.entries()) {
    if (linea.toLowerCase().includes(subcadenaLower)) {
      coincidencias.push({ linea: idx + 1, contenido: linea.trim() });
    }
  }
  return coincidencias;
}

// ============================================================================
// SUITE 1 — RF-1: llms.txt, llms-full.txt y _headers
// ============================================================================
describe('Suite 1 (RF-1): llms.txt, llms-full.txt y cabeceras _headers', () => {
  test('llms.txt y llms-full.txt existen, inician con H1 (#) + blockquote (>) e incluyen identidad, tarifa grupal, WhatsApp, emergencias y las 10 URLs canónicas', () => {
    const llmsPath = path.join(ROOT_DIR, 'llms.txt');
    const llmsFullPath = path.join(ROOT_DIR, 'llms-full.txt');

    assert.equal(fs.existsSync(llmsPath), true, 'Debe existir llms.txt en la raíz');
    assert.equal(fs.existsSync(llmsFullPath), true, 'Debe existir llms-full.txt en la raíz');

    const llmsTxt = leerArchivoUtf8('llms.txt');
    const llmsFullTxt = leerArchivoUtf8('llms-full.txt');

    for (const [nombre, contenido] of [
      ['llms.txt', llmsTxt],
      ['llms-full.txt', llmsFullTxt]
    ]) {
      assert.ok(contenido.startsWith('# '), `${nombre} debe iniciar con encabezado Markdown H1 (# )`);
      const tieneBlockquote = contenido.split(/\r?\n/).some((linea) => linea.startsWith('> '));
      assert.equal(tieneBlockquote, true, `${nombre} debe incluir blockquote resumen (>)`);

      for (const datoRequerido of ['14852385', '$150', 'wa.me/5216633641973', '800 911 2000', '911']) {
        assert.ok(
          contenido.includes(datoRequerido),
          `${nombre} debe incluir el dato verificado "${datoRequerido}"`
        );
      }

      for (const pagina of PAGINAS_PUBLICAS) {
        if (pagina.esInicio) {
          const tieneRaizExacta =
            contenido.includes('(https://psicolau.com/)') ||
            contenido.includes('https://psicolau.com/\n') ||
            contenido.includes('https://psicolau.com/\r\n');
          assert.equal(tieneRaizExacta, true, `${nombre} debe incluir la URL canónica raíz https://psicolau.com/`);
        } else {
          assert.ok(
            contenido.includes(pagina.canonical),
            `${nombre} debe incluir la URL canónica ${pagina.canonical}`
          );
        }
      }
    }

    assert.ok(
      llmsTxt.includes('https://psicolau.com/llms-full.txt'),
      'llms.txt debe enlazar a https://psicolau.com/llms-full.txt'
    );
    assert.ok(
      llmsFullTxt.includes('https://psicolau.com/llms.txt'),
      'llms-full.txt debe referenciar al índice conciso https://psicolau.com/llms.txt'
    );
  });

  test('llms.txt y llms-full.txt excluyen estrictamente "presencial", "/panel", "/api/" y domicilio postal', () => {
    const exclusiones = ['presencial', '/panel', '/api/', 'acozac', 'santa bárbara', 'santa barbara', '56530'];

    for (const archivo of ['llms.txt', 'llms-full.txt']) {
      const contenido = leerArchivoUtf8(archivo);
      for (const termino of exclusiones) {
        const hallazgos = obtenerLineasConCoincidencia(contenido, termino);
        assert.equal(
          hallazgos.length,
          0,
          `${archivo} no debe mencionar "${termino}". Hallazgos: ${JSON.stringify(hallazgos)}`
        );
      }
    }
  });

  test('_headers declara bloques explícitos para /llms.txt y /llms-full.txt sin alterar Cache-Control ni CSP de /panel y /panel/*', () => {
    const headersContenido = leerArchivoUtf8('_headers');
    const rutas = parsearHeadersCloudflare(headersContenido);

    for (const rutaLlms of ['/llms.txt', '/llms-full.txt']) {
      assert.equal(rutas.has(rutaLlms), true, `_headers debe definir bloque explícito para ${rutaLlms}`);
      const directivas = rutas.get(rutaLlms);
      assert.ok(
        directivas.includes('Content-Type: text/plain; charset=utf-8'),
        `${rutaLlms} debe servir Content-Type: text/plain; charset=utf-8`
      );
    }

    const globalHeaders = rutas.get('/*') || [];
    assert.equal(
      globalHeaders.some((line) => line.startsWith('Content-Security-Policy:')),
      false,
      'El bloque global /* no debe imponer Content-Security-Policy (§6.7)'
    );

    for (const rutaPanel of ['/panel', '/panel/*']) {
      assert.equal(rutas.has(rutaPanel), true, `_headers debe conservar el bloque ${rutaPanel}`);
      const directivas = rutas.get(rutaPanel);
      assert.ok(
        directivas.includes('Cache-Control: no-store, no-cache, must-revalidate, private'),
        `${rutaPanel} debe conservar Cache-Control: no-store, no-cache, must-revalidate, private`
      );
      const cspLine = directivas.find((line) => line.startsWith('Content-Security-Policy:'));
      assert.ok(cspLine, `${rutaPanel} debe conservar su Content-Security-Policy`);
      assert.ok(cspLine.includes("default-src 'self'"), `${rutaPanel} CSP debe mantener default-src 'self'`);
      assert.ok(cspLine.includes("frame-src 'none'"), `${rutaPanel} CSP debe mantener frame-src 'none'`);
      assert.ok(cspLine.includes("object-src 'none'"), `${rutaPanel} CSP debe mantener object-src 'none'`);
      assert.ok(cspLine.includes("frame-ancestors 'none'"), `${rutaPanel} CSP debe mantener frame-ancestors 'none'`);
    }
  });
});

// ============================================================================
// SUITE 2 — RF-2: Metadatos GEO, hreflang y coherencia 100% en línea
// ============================================================================
describe('Suite 2 (RF-2): Metadatos GEO, hreflang y coherencia 100% en línea', () => {
  test('Las 10 páginas públicas declaran content-language, geo.region, geo.placename y hreflang es / x-default alineados con canonical', () => {
    for (const pagina of PAGINAS_PUBLICAS) {
      const html = leerArchivoUtf8(pagina.archivo);
      const metas = extraerEtiquetas(html, 'meta');
      const links = extraerEtiquetas(html, 'link');

      const canonical = links.find((l) => l.attrs.get('rel') === 'canonical')?.attrs.get('href');
      assert.equal(
        canonical,
        pagina.canonical,
        `${pagina.archivo} debe declarar <link rel="canonical" href="${pagina.canonical}">`
      );

      const contentLang = metas.find(
        (m) => (m.attrs.get('http-equiv') || '').toLowerCase() === 'content-language'
      )?.attrs.get('content');
      assert.equal(contentLang, 'es-MX', `${pagina.archivo} debe declarar content-language="es-MX"`);

      const geoRegion = metas.find((m) => m.attrs.get('name') === 'geo.region')?.attrs.get('content');
      assert.equal(geoRegion, 'MX', `${pagina.archivo} debe declarar geo.region="MX"`);

      const geoPlacename = metas.find((m) => m.attrs.get('name') === 'geo.placename')?.attrs.get('content');
      assert.equal(
        geoPlacename,
        'México — Atención Psicológica en Línea',
        `${pagina.archivo} debe declarar geo.placename="México — Atención Psicológica en Línea"`
      );

      const hreflangEs = links.find(
        (l) => l.attrs.get('rel') === 'alternate' && l.attrs.get('hreflang') === 'es'
      )?.attrs.get('href');
      const hreflangXDefault = links.find(
        (l) => l.attrs.get('rel') === 'alternate' && l.attrs.get('hreflang') === 'x-default'
      )?.attrs.get('href');

      assert.equal(
        hreflangEs,
        canonical,
        `${pagina.archivo} debe igualar hreflang="es" con su URL canónica`
      );
      assert.equal(
        hreflangXDefault,
        canonical,
        `${pagina.archivo} debe igualar hreflang="x-default" con su URL canónica`
      );
    }
  });

  test('Cero menciones a "presencial" en las 9 páginas públicas; privacidad.html solo admite el deslinde legal explícito', () => {
    for (const pagina of PAGINAS_PUBLICAS) {
      const html = leerArchivoUtf8(pagina.archivo);
      const coincidencias = obtenerLineasConCoincidencia(html, 'presencial');

      if (pagina.archivo === 'privacidad.html') {
        assert.equal(
          coincidencias.length,
          1,
          `privacidad.html debe contener exactamente 1 mención legal a presencialidad, encontradas: ${coincidencias.length}`
        );
        assert.ok(
          coincidencias[0].contenido.toLowerCase().includes('sin atención presencial al público'),
          'La única mención en privacidad.html debe ser "sin atención presencial al público"'
        );
      } else {
        assert.equal(
          coincidencias.length,
          0,
          `${pagina.archivo} no debe contener "presencial". Hallazgos: ${JSON.stringify(coincidencias)}`
        );
      }
    }
  });
});

// ============================================================================
// SUITE 3 — RF-3: Tarjeta social assets/og-image.jpg (1200x630) y tags OG/Twitter
// ============================================================================
describe('Suite 3 (RF-3): Tarjeta social assets/og-image.jpg (1200×630) y etiquetas OG/Twitter', () => {
  test('assets/og-image.jpg existe, es JPEG válido (SOF0/SOF2 1200x630) y pesa <= 300 KB', () => {
    const ogImagePath = path.join(ROOT_DIR, 'assets/og-image.jpg');
    assert.equal(fs.existsSync(ogImagePath), true, 'Debe existir assets/og-image.jpg');

    const buffer = leerArchivoBuffer('assets/og-image.jpg');
    assert.ok(buffer.length > 0, 'assets/og-image.jpg no debe estar vacío');
    assert.ok(
      buffer.length <= MAX_OG_IMAGE_BYTES,
      `assets/og-image.jpg pesa ${buffer.length} bytes y debe ser <= ${MAX_OG_IMAGE_BYTES} bytes (300 KB)`
    );

    const { marker, width, height } = leerDimensionesJpeg(buffer);
    assert.ok(marker === 0xC0 || marker === 0xC2, 'El marcador JPEG debe ser SOF0 (0xC0) o SOF2 (0xC2)');
    assert.equal(width, 1200, `El ancho real del JPEG debe ser 1200 px (obtenido: ${width})`);
    assert.equal(height, 630, `El alto real del JPEG debe ser 630 px (obtenido: ${height})`);
  });

  test('Todas las 10 páginas definen og:image, twitter:image, og:image:width="1200", og:image:height="630" y og:image:alt', () => {
    for (const pagina of PAGINAS_PUBLICAS) {
      const html = leerArchivoUtf8(pagina.archivo);
      const metas = extraerEtiquetas(html, 'meta');

      const ogImage = metas.find((m) => m.attrs.get('property') === 'og:image')?.attrs.get('content');
      const twitterImage = metas.find((m) => m.attrs.get('name') === 'twitter:image')?.attrs.get('content');
      const ogWidth = metas.find((m) => m.attrs.get('property') === 'og:image:width')?.attrs.get('content');
      const ogHeight = metas.find((m) => m.attrs.get('property') === 'og:image:height')?.attrs.get('content');
      const ogAlt = metas.find((m) => m.attrs.get('property') === 'og:image:alt')?.attrs.get('content');

      assert.equal(ogImage, OG_IMAGE_URL, `${pagina.archivo} debe definir og:image=${OG_IMAGE_URL}`);
      assert.equal(twitterImage, OG_IMAGE_URL, `${pagina.archivo} debe definir twitter:image=${OG_IMAGE_URL}`);
      assert.equal(ogWidth, '1200', `${pagina.archivo} debe definir og:image:width="1200"`);
      assert.equal(ogHeight, '630', `${pagina.archivo} debe definir og:image:height="630"`);
      assert.ok(ogAlt && ogAlt.trim().length > 10, `${pagina.archivo} debe definir og:image:alt descriptivo`);
    }
  });
});

// ============================================================================
// SUITE 4 — RF-4: JSON-LD BreadcrumbList, knowsAbout, sitemap.xml y robots.txt
// ============================================================================
describe('Suite 4 (RF-4): Datos estructurados JSON-LD, BreadcrumbList, knowsAbout, sitemap.xml y robots.txt', () => {
  test('Todos los bloques JSON-LD de las 10 páginas parsean sin error (19 bloques en total) y cumplen BreadcrumbList / knowsAbout', () => {
    let totalBloques = 0;

    for (const pagina of PAGINAS_PUBLICAS) {
      const html = leerArchivoUtf8(pagina.archivo);
      const bloquesRaw = extraerBloquesJsonLd(html);
      assert.ok(bloquesRaw.length >= 1, `${pagina.archivo} debe contener al menos 1 bloque JSON-LD`);
      totalBloques += bloquesRaw.length;

      const bloquesParsed = bloquesRaw.map((raw, idx) => {
        try {
          return JSON.parse(raw);
        } catch (err) {
          assert.fail(`Error parseando JSON-LD #${idx + 1} en ${pagina.archivo}: ${err.message}`);
        }
      });

      if (pagina.esInicio) {
        const principal = bloquesParsed.find(
          (doc) => Array.isArray(doc['@type']) && doc['@type'].includes('Psychologist')
        );
        assert.ok(principal, 'index.html debe declarar JSON-LD Psychologist / MedicalBusiness');
        assert.ok(
          Array.isArray(principal.knowsAbout) && principal.knowsAbout.length >= 5,
          'index.html JSON-LD debe incluir knowsAbout con >= 5 especialidades'
        );
        assert.ok(
          Array.isArray(principal.areaServed) ? principal.areaServed.length >= 1 : Boolean(principal.areaServed),
          'index.html JSON-LD debe declarar areaServed'
        );
        assert.equal(principal.availableLanguage, 'es', 'index.html JSON-LD debe declarar availableLanguage: "es"');
        assert.equal(principal.telephone, '+526633641973', 'index.html JSON-LD debe declarar telephone: "+526633641973"');
        assert.equal(principal.image, OG_IMAGE_URL, `index.html JSON-LD debe declarar image: "${OG_IMAGE_URL}"`);
      } else {
        const breadcrumb = bloquesParsed.find((doc) => doc['@type'] === 'BreadcrumbList');
        assert.ok(breadcrumb, `${pagina.archivo} debe incluir bloque JSON-LD BreadcrumbList`);
        assert.ok(
          Array.isArray(breadcrumb.itemListElement) && breadcrumb.itemListElement.length === 2,
          `${pagina.archivo} BreadcrumbList debe tener exactamente 2 pasos en itemListElement`
        );

        const [paso1, paso2] = breadcrumb.itemListElement;
        assert.equal(paso1.position, 1, `${pagina.archivo} BreadcrumbList paso 1 debe tener position 1`);
        assert.equal(paso1.name, 'Inicio', `${pagina.archivo} BreadcrumbList paso 1 debe llamarse "Inicio"`);
        assert.equal(paso1.item, 'https://psicolau.com/', `${pagina.archivo} BreadcrumbList paso 1 debe apuntar a https://psicolau.com/`);

        assert.equal(paso2.position, 2, `${pagina.archivo} BreadcrumbList paso 2 debe tener position 2`);
        assert.ok(paso2.name && String(paso2.name).trim().length > 0, `${pagina.archivo} BreadcrumbList paso 2 debe tener name`);
        assert.equal(paso2.item, pagina.canonical, `${pagina.archivo} BreadcrumbList paso 2 debe apuntar a ${pagina.canonical}`);
      }
    }

    assert.equal(totalBloques, 19, `Deben existir exactamente 19 bloques JSON-LD en las 10 páginas (obtenidos: ${totalBloques})`);
  });

  test('sitemap.xml contiene las 10 URLs canónicas con lastmod 2026-12-03 sin /panel y robots.txt mantiene Disallow: /panel/', () => {
    const sitemapXml = leerArchivoUtf8('sitemap.xml');
    assert.equal(sitemapXml.toLowerCase().includes('/panel'), false, 'sitemap.xml no debe incluir /panel');

    const entradas = extraerEntradasSitemap(sitemapXml);
    assert.equal(entradas.length, 10, `sitemap.xml debe contener exactamente 10 URLs (obtenidas: ${entradas.length})`);

    const esperadas = new Set(PAGINAS_PUBLICAS.map((p) => p.canonical));
    const encontradas = new Set(entradas.map((e) => e.loc));
    assert.deepEqual(encontradas, esperadas, 'Las URLs de sitemap.xml deben coincidir exactamente con las 10 URLs canónicas públicas');

    for (const entrada of entradas) {
      assert.equal(
        entrada.lastmod,
        '2026-12-03',
        `La entrada ${entrada.loc} en sitemap.xml debe tener <lastmod>2026-12-03</lastmod>`
      );
    }

    const robotsTxt = leerArchivoUtf8('robots.txt');
    const lineasRobots = robotsTxt.split(/\r?\n/).map((l) => l.trim());
    assert.ok(lineasRobots.includes('Disallow: /panel/'), 'robots.txt debe mantener Disallow: /panel/');
    assert.ok(
      lineasRobots.includes('Sitemap: https://psicolau.com/sitemap.xml'),
      'robots.txt debe apuntar a Sitemap: https://psicolau.com/sitemap.xml'
    );
  });
});

// ============================================================================
// SUITE 5 — RF-5: Accesibilidad .skip-link sin CSS bloqueante
// ============================================================================
describe('Suite 5 (RF-5): Accesibilidad .skip-link sin CSS bloqueante y paleta oficial en css/style.css', () => {
  test('Las 10 páginas incluyen .skip-link tras <body>, <main id="main-content">, reglas inlined y cero enlaces bloqueantes a css/style.css', () => {
    for (const pagina of PAGINAS_PUBLICAS) {
      const html = leerArchivoUtf8(pagina.archivo);

      const bodyMatch = /<body\b[^>]*>\s*<a\s+class="skip-link"\s+href="#main-content">/i.test(html);
      assert.equal(
        bodyMatch,
        true,
        `${pagina.archivo} debe incluir <a class="skip-link" href="#main-content"> inmediatamente después de <body>`
      );

      const mainMatch = /<main\b[^>]*\bid="main-content"/i.test(html);
      assert.equal(mainMatch, true, `${pagina.archivo} debe incluir <main id="main-content">`);

      const linksStylesheet = extraerEtiquetas(html, 'link').filter(
        (l) => (l.attrs.get('rel') || '').toLowerCase() === 'stylesheet'
      );
      const enlazaStyleCss = linksStylesheet.some((l) => (l.attrs.get('href') || '').includes('css/style.css'));
      assert.equal(
        enlazaStyleCss,
        false,
        `${pagina.archivo} no debe enlazar <link rel="stylesheet" href="css/style.css"> para mantener 0 peticiones CSS bloqueantes`
      );

      const estilosInlined = extraerBloquesStyle(html).join('\n');
      assert.ok(
        estilosInlined.includes('.skip-link') && estilosInlined.includes('.skip-link:focus'),
        `${pagina.archivo} debe definir reglas .skip-link y .skip-link:focus dentro de su <style> inlined`
      );
    }
  });

  test('css/style.css define .skip-link y .skip-link:focus alineados con la paleta oficial', () => {
    const styleCss = leerArchivoUtf8('css/style.css');
    assert.ok(styleCss.includes('.skip-link'), 'css/style.css debe definir .skip-link');
    assert.ok(styleCss.includes('.skip-link:focus'), 'css/style.css debe definir .skip-link:focus');
    assert.ok(
      styleCss.includes('var(--color-secondary)') &&
      styleCss.includes('var(--color-primary)') &&
      styleCss.includes('#FFFFFF'),
      'css/style.css debe alinear .skip-link con --color-secondary, --color-primary y #FFFFFF'
    );
  });
});
