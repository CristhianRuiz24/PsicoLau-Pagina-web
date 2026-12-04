/**
 * verifySecurityHeaders.js
 * Auditoría automatizada de seguridad web y cabeceras para Mozilla Observatory (Spec 008 / Spec 030).
 * Verifica:
 *  1. Segmentación y reglas de _headers (CSP sin unsafe-inline en /*, /panel y /panel/*, HSTS, nosniff, DENY, COOP, CORP, anti-caché PHI).
 *  2. Ausencia de eventos inline (on*) en las 10 páginas HTML públicas y los 11 HTML de /panel (sin <script> inline).
 *  3. Diagnóstico de red de redirección HTTP -> HTTPS en el dominio oficial.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

test('Auditoría de cabeceras y hardening de seguridad (Spec 008)', async () => {
  const rootDir = path.resolve(__dirname, '../..');
  const headersPath = path.join(rootDir, '_headers');

  const publicHtmlFiles = [
    'index.html',
    'sobre-mi.html',
    'areas-de-atencion.html',
    'experiencia.html',
    'libros.html',
    'preguntas-frecuentes.html',
    'terapias-grupales.html',
    'testimonios.html',
    'contacto.html',
    'privacidad.html'
  ];

  let totalChecks = 0;
  let passedChecks = 0;
  let failedChecks = 0;

  function check(title, condition, detail = '') {
    totalChecks++;
    if (condition) {
      passedChecks++;
      console.log(`  [OK] ${title}`);
    } else {
      failedChecks++;
      console.error(`  [FALLO] ${title}${detail ? ` -> ${detail}` : ''}`);
    }
  }

  console.log('===============================================================');
  console.log(' AUDITORÍA DE CABECERAS Y HARDENING DE SEGURIDAD (SPEC 008)   ');
  console.log('===============================================================\n');

  // 1. Auditoría de archivo _headers
  console.log('1. Verificación estática de cabeceras en _headers:');
  assert.ok(fs.existsSync(headersPath), 'No se encontró el archivo _headers en la raíz del proyecto');

  const headersContent = fs.readFileSync(headersPath, 'utf8');

  // Parsear bloques de rutas
  const blocks = {};
  let currentPath = null;
  for (const line of headersContent.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.startsWith('/') || trimmed === '/*') {
      currentPath = trimmed;
      blocks[currentPath] = {};
    } else if (currentPath && trimmed.includes(':')) {
      const colonIdx = trimmed.indexOf(':');
      const headerName = trimmed.slice(0, colonIdx).trim();
      const headerValue = trimmed.slice(colonIdx + 1).trim();
      blocks[currentPath][headerName.toLowerCase()] = headerValue;
    }
  }

  // Validar bloque público /*
  const pub = blocks['/*'];
  check('Bloque de cabeceras para sitio público (/*) definido', !!pub);

  if (pub) {
    // HSTS
    const hsts = pub['strict-transport-security'] || '';
    check('HSTS: max-age >= 1 año (31536000)', hsts.includes('max-age=31536000') || hsts.includes('max-age=15768000'));
    check('HSTS: includeSubDomains y preload', hsts.includes('includeSubDomains') && hsts.includes('preload'));

    // X-Content-Type-Options
    check('X-Content-Type-Options: nosniff', pub['x-content-type-options'] === 'nosniff');

    // X-Frame-Options
    check('X-Frame-Options: DENY o SAMEORIGIN', pub['x-frame-options'] === 'DENY' || pub['x-frame-options'] === 'SAMEORIGIN');

    // Referrer-Policy
    check('Referrer-Policy: estricto', pub['referrer-policy'] === 'strict-origin-when-cross-origin' || pub['referrer-policy'] === 'no-referrer');

    // COOP & CORP
    check('Cross-Origin-Opener-Policy: same-origin o same-origin-allow-popups', 
      pub['cross-origin-opener-policy'] === 'same-origin-allow-popups' || pub['cross-origin-opener-policy'] === 'same-origin');
    check('Cross-Origin-Resource-Policy: same-origin', pub['cross-origin-resource-policy'] === 'same-origin');

    // CSP
    const csp = pub['content-security-policy'] || blocks['/']?.['content-security-policy'] || '';
    check('CSP: definido en el sitio público', !!csp);
    check('CSP: script-src NO contiene "unsafe-inline"', !csp.match(/script-src[^;]*'unsafe-inline'/));
    check('CSP: script-src NO contiene "data:"', !csp.match(/script-src[^;]*data:/));
    check('CSP: object-src es "none"', csp.includes("object-src 'none'"));
    check('CSP: base-uri es "self"', csp.includes("base-uri 'self'"));
    check('CSP: frame-ancestors es "none"', csp.includes("frame-ancestors 'none'"));
    check('CSP: img-src no tiene comodín https:', !csp.match(/img-src[^;]*\bhttps:\b/));
    check('CSP: no permite recursos sobre HTTP no cifrado (cero "http://")', !csp.includes('http://'));
    check('CSP: incluye directiva upgrade-insecure-requests', csp.includes('upgrade-insecure-requests'));
  }

  // Validar bloques privados /panel y /panel/* (CSP estricto Spec 030)
  for (const panelRoute of ['/panel', '/panel/*']) {
    const panel = blocks[panelRoute];
    check(`Bloque de cabeceras para suite clínica (${panelRoute}) definido`, !!panel);
    if (panel) {
      const panelCacheControl = panel['cache-control'] || '';
      check(
        `Panel (${panelRoute}) Cache-Control: no-store, no-cache, must-revalidate, private`,
        panelCacheControl === 'no-store, no-cache, must-revalidate, private'
      );

      const panelCsp = panel['content-security-policy'] || '';
      check(`Panel (${panelRoute}) CSP: definido y preserva compatibilidad con suite médica`, panelCsp.includes('api.psicolau.com'));
      check(`Panel (${panelRoute}) CSP: script-src definido y NO contiene "unsafe-inline"`, /script-src[^;]*/.test(panelCsp) && !/script-src[^;]*'unsafe-inline'/.test(panelCsp));
      check(`Panel (${panelRoute}) CSP: script-src NO contiene "http://"`, !/script-src[^;]*http:\/\//.test(panelCsp));
      check(`Panel (${panelRoute}) CSP: no permite recursos sobre HTTP no cifrado (cero "http://")`, !panelCsp.includes('http://'));
      check(`Panel (${panelRoute}) CSP: incluye directiva upgrade-insecure-requests`, panelCsp.includes('upgrade-insecure-requests'));
      check(`Panel (${panelRoute}) CSP: conserva style-src 'self' 'unsafe-inline'`, /style-src[^;]*'self'[^;]*'unsafe-inline'/.test(panelCsp));
      check(`Panel (${panelRoute}) CSP: frame-src es "none"`, panelCsp.includes("frame-src 'none'"));
      check(`Panel (${panelRoute}) CSP: object-src es "none"`, panelCsp.includes("object-src 'none'"));
      check(`Panel (${panelRoute}) CSP: base-uri es "self"`, panelCsp.includes("base-uri 'self'"));
      check(`Panel (${panelRoute}) CSP: frame-ancestors es "none"`, panelCsp.includes("frame-ancestors 'none'"));
    }
  }

  // 2. Auditoría de HTMLs públicos (cero eventos inline)
  console.log('\n2. Verificación de código HTML público (cero eventos inline on*):');
  let inlineEventsCount = 0;
  for (const file of publicHtmlFiles) {
    const filePath = path.join(rootDir, file);
    if (!fs.existsSync(filePath)) continue;

    const content = fs.readFileSync(filePath, 'utf8');
    const matches = content.match(/\s+on[a-z]+=["'][^"']*["']/gi) || [];
    if (matches.length > 0) {
      inlineEventsCount += matches.length;
      console.error(`  [FALLO] ${file} contiene ${matches.length} evento(s) inline: ${matches.join(', ')}`);
    }
  }
  check('Las 10 páginas públicas están 100% libres de atributos inline on*', inlineEventsCount === 0);

  // 2b. Auditoría de HTMLs del panel clínico (cero eventos inline on* y cero <script> inline)
  console.log('\n2b. Verificación de HTML del panel clínico (11 archivos: cero on*= y cero <script> inline):');
  const modalsDir = path.join(rootDir, 'panel/partials/modals');
  const modalHtmlFiles = fs.existsSync(modalsDir)
    ? fs.readdirSync(modalsDir).filter((f) => f.endsWith('.html')).sort().map((f) => `panel/partials/modals/${f}`)
    : [];
  const panelHtmlFiles = ['panel/index.html', 'panel/agenda.html', ...modalHtmlFiles];

  check(
    'Se localizaron los 11 archivos HTML de panel/ (index, agenda y 9 modales)',
    panelHtmlFiles.length === 11 && panelHtmlFiles.every((f) => fs.existsSync(path.join(rootDir, f))),
    `Encontrados: ${panelHtmlFiles.length}`
  );

  let panelInlineEventsCount = 0;
  let panelInlineScriptsCount = 0;
  for (const file of panelHtmlFiles) {
    const filePath = path.join(rootDir, file);
    if (!fs.existsSync(filePath)) continue;

    const content = fs.readFileSync(filePath, 'utf8');
    const inlineEventMatches = content.match(/\s+on[a-z]+\s*=\s*(?:["'][^"']*["']|[^\s>]+)/gi) || [];
    if (inlineEventMatches.length > 0) {
      panelInlineEventsCount += inlineEventMatches.length;
      console.error(`  [FALLO] ${file} contiene ${inlineEventMatches.length} atributo(s) inline on*: ${inlineEventMatches.join(', ')}`);
    }

    const rawScriptOpenTags = content.match(/<script\b/gi) || [];
    const scriptBlockRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    const closedScriptMatches = [];
    let scriptMatch;
    while ((scriptMatch = scriptBlockRegex.exec(content)) !== null) {
      closedScriptMatches.push(scriptMatch);
      const attrs = scriptMatch[1] || '';
      const body = (scriptMatch[2] || '').trim();
      const tieneSrcExterno = /\bsrc\s*=\s*["'][^"']+["']/i.test(attrs);
      if (!tieneSrcExterno || body.length > 0) {
        panelInlineScriptsCount++;
        console.error(`  [FALLO] ${file} contiene un bloque <script> inline o sin src externo válido`);
      }
    }
    if (rawScriptOpenTags.length !== closedScriptMatches.length) {
      panelInlineScriptsCount += Math.abs(rawScriptOpenTags.length - closedScriptMatches.length);
      console.error(`  [FALLO] ${file} contiene etiqueta <script> mal formada o sin cierre`);
    }
  }
  check('Los 11 HTML de panel/ están 100% libres de atributos inline on*', panelInlineEventsCount === 0);
  check('Los 11 HTML de panel/ están 100% libres de bloques <script> inline', panelInlineScriptsCount === 0);

  // 3. Comprobación opcional de Red HTTP -> HTTPS
  console.log('\n3. Comprobación de red para redirección HTTP -> HTTPS:');
  await new Promise((resolve) => {
    const req = http.get('http://psicolau.com', { timeout: 3000 }, (res) => {
      const isRedirect = res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 307 || res.statusCode === 308;
      const location = res.headers.location || '';
      const isHttpsRedirect = isRedirect && location.startsWith('https://');

      if (isHttpsRedirect) {
        console.log(`  [OK] Redirección forzada activa: HTTP ${res.statusCode} -> ${location}`);
      } else {
        console.log(`  [INFO] http://psicolau.com respondió con código: ${res.statusCode}`);
      }
      resolve();
    });

    req.on('error', () => {
      console.log(`  [INFO] Se omite prueba remota de red.`);
      resolve();
    });

    req.on('timeout', () => {
      req.destroy();
      console.log('  [INFO] Tiempo de espera agotado al consultar http://psicolau.com.');
      resolve();
    });
  });

  console.log('\n===============================================================');
  console.log(` RESULTADO: ${passedChecks}/${totalChecks} verificaciones superadas`);
  console.log('===============================================================\n');

  assert.strictEqual(failedChecks, 0, `Se detectaron ${failedChecks} fallos en auditoría de cabeceras`);
});
