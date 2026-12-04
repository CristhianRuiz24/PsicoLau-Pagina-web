/**
 * backend/scripts/testBlindajeSpec025.js
 *
 * Suite integral de verificación automatizada (100% en memoria / estática,
 * sin conexión a Supabase Dev ni servidor activo) para la Spec 025:
 * "Blindaje XSS en Expedientes, Impresión Compatible con CSP, Anti-Caché PHI,
 * Guardias CI y Cache-Busting Uniforme".
 *
 * Requisitos Verificados (Notación EARS):
 * - RF-1: Escape HTML centralizado (escapeHtml/escapeHtmlText/sanitizarUrlSegura)
 *         y ausencia de interpolaciones XSS/onclick inseguras en directorio.js y paciente.js.
 * - RF-2: Impresión de notas clínicas compatible con CSP (sin <iframe>, usando window.open).
 * - RF-3: Manejo amigable y sin excepciones cuando window.open retorna null (pop-up bloqueado).
 * - RF-4: Cabeceras anti-caché PHI en /panel y /panel/* de _headers con CSP segmentada (§6.7).
 * - RF-5: Guardia de secretos (checkSecretsGuard.js) detectando fugas reales sintéticas,
 *         ignorando placeholders obvios y certificando repositorio limpio.
 * - RF-6: Desarrollo nativo con node --watch (sin nodemon) y eslint-plugin-security activo.
 * - RF-7: Suite unitaria de validadores Zod (testValidators.js) ejecutando y pasando al 100%.
 * - RF-8: Cache-busting uniforme (?v=) en las 10 páginas públicas y /panel (testCacheBusting.js).
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../..');
const BACKEND_DIR = path.resolve(__dirname, '..');

function leerArchivo(rutaRelativa) {
  return fs.readFileSync(path.join(ROOT_DIR, rutaRelativa), 'utf8');
}

describe('Suite Integral Spec 025 — Blindaje XSS, CSP, Anti-Caché, Guardias CI y Cache-Busting', () => {
  // --------------------------------------------------------------------------
  // RF-1: Utilidad escapeHtml.js y sanitización en directorio.js / paciente.js
  // --------------------------------------------------------------------------
  test('RF-1: escapeHtml / escapeHtmlText neutralizan XSS y caracteres especiales HTML', async () => {
    const modUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/utils/escapeHtml.js')).href;
    const { escapeHtml, escapeHtmlText } = await import(modUrl);

    assert.equal(typeof escapeHtml, 'function');
    assert.equal(typeof escapeHtmlText, 'function');
    assert.equal(escapeHtmlText, escapeHtml);

    const payloadXss = '<img src=x onerror=alert(1)>';
    const escapadoXss = escapeHtml(payloadXss);
    assert.equal(escapadoXss, '&lt;img src=x onerror=alert(1)&gt;');
    assert.equal(escapadoXss.includes('<'), false);
    assert.equal(escapadoXss.includes('>'), false);

    const caracteresEspeciales = 'Ana & "Laura" \'Gómez\' <test>';
    assert.equal(
      escapeHtmlText(caracteresEspeciales),
      'Ana &amp; &quot;Laura&quot; &#039;Gómez&#039; &lt;test&gt;'
    );

    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
  });

  test('RF-1: sanitizarUrlSegura permite http/https/dominio y rechaza esquemas peligrosos y control chars', async () => {
    const modUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/utils/escapeHtml.js')).href;
    const { sanitizarUrlSegura } = await import(modUrl);

    assert.equal(typeof sanitizarUrlSegura, 'function');

    // URLs válidas
    assert.equal(sanitizarUrlSegura('https://zoom.us/j/123456'), 'https://zoom.us/j/123456');
    assert.equal(sanitizarUrlSegura('http://meet.ejemplo.com/sala'), 'http://meet.ejemplo.com/sala');
    assert.equal(sanitizarUrlSegura('zoom.us/j/998877'), 'https://zoom.us/j/998877');

    // URLs peligrosas o malformadas
    assert.equal(sanitizarUrlSegura('javascript:alert(1)'), null);
    assert.equal(sanitizarUrlSegura('JAVASCRIPT:alert(document.cookie)'), null);
    assert.equal(sanitizarUrlSegura('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizarUrlSegura('vbscript:msgbox(1)'), null);
    assert.equal(sanitizarUrlSegura('//evil.com/phishing'), null);
    assert.equal(sanitizarUrlSegura('https://zoom.us/j/123\nmalicious'), null);
    assert.equal(sanitizarUrlSegura('java\tscript:alert(1)'), null);
    assert.equal(sanitizarUrlSegura('https://zoom.us/j/123\u0000'), null);
    assert.equal(sanitizarUrlSegura('   '), null);
    assert.equal(sanitizarUrlSegura(null), null);
  });

  test('RF-1: directorio.js y paciente.js no contienen interpolaciones crudas ni nombres en literales JS de onclick', () => {
    const directorioSrc = leerArchivo('panel/js/expedientes/directorio.js');
    const pacienteSrc = leerArchivo('panel/js/expedientes/paciente.js');

    assert.match(directorioSrc, /import\s+\{[^}]*escapeHtmlText[^}]*\}\s+from\s+['"][^'"]*escapeHtml\.js/);
    assert.match(pacienteSrc, /import\s+\{[^}]*escapeHtmlText[^}]*sanitizarUrlSegura[^}]*\}\s+from\s+['"][^'"]*escapeHtml\.js/);

    for (const [nombreArchivo, codigo] of [['directorio.js', directorioSrc], ['paciente.js', pacienteSrc]]) {
      // Prohibir interpolación directa sin escape de campos del paciente o mensajes del servidor
      assert.equal(
        /\$\{\s*(?:p|paciente)\.(?:nombre|telefono|email)\s*(?:\|\|[^}]*)?\}/.test(codigo),
        false,
        `${nombreArchivo} no debe interpolar nombre/telefono/email sin escapeHtmlText`
      );
      assert.equal(
        /\$\{\s*data\.message\s*(?:\|\|[^}]*)?\}/.test(codigo),
        false,
        `${nombreArchivo} no debe interpolar data.message sin escapeHtmlText`
      );
      assert.equal(
        /\$\{\s*query\s*\}/.test(codigo),
        false,
        `${nombreArchivo} no debe interpolar query sin escapeHtmlText`
      );

      // Prohibir atributos HTML inline onclick= (Spec 030 CSP estricto) y exigir patrón declarativo
      assert.equal(
        /\bonclick\s*=/i.test(codigo),
        false,
        `${nombreArchivo} debe tener 0 ocurrencias de onclick=`
      );
      assert.match(
        codigo,
        /data-nombre="\$\{escapeHtmlText\((?:p|paciente)\.nombre\)\}"[^>]*data-action="eliminar-paciente-directorio"[^>]*data-id="\$\{[^}]+\}"/,
        `${nombreArchivo} debe usar patrón declarativo CSP estricto con data-nombre escapado, data-action="eliminar-paciente-directorio" y data-id`
      );
    }

    assert.match(pacienteSrc, /sanitizarUrlSegura\(paciente\.enlaceZoom\)/);
  });

  // --------------------------------------------------------------------------
  // RF-2 & RF-3: Impresión compatible con CSP y manejo de pop-up bloqueado
  // --------------------------------------------------------------------------
  test('RF-2: detalleSesion.js no utiliza <iframe> y exporta abrirVentanaImpresion con window.open', () => {
    const detalleSrc = leerArchivo('panel/js/expedientes/ui/detalleSesion.js');

    assert.equal(/iframe/i.test(detalleSrc), false, 'detalleSesion.js no debe contener referencias a iframe');
    assert.match(detalleSrc, /export\s+function\s+abrirVentanaImpresion\s*\(/);
    assert.match(detalleSrc, /window\.open\s*\(/);
  });

  test('RF-3: abrirVentanaImpresion retorna false sin excepciones y avisa para psicolau.com cuando window.open devuelve null', async () => {
    const detalleUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/expedientes/ui/detalleSesion.js')).href;
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const alertas = [];

    try {
      // Caso 1: Sin modal abierto -> fallback a window.alert con aviso empático para psicolau.com
      globalThis.window = {
        open: () => null,
        alert: (msg) => alertas.push(msg)
      };
      globalThis.document = {
        getElementById: () => null
      };

      const { abrirVentanaImpresion } = await import(detalleUrl);
      assert.equal(typeof abrirVentanaImpresion, 'function');

      const resultadoAlert = abrirVentanaImpresion('<html><body><h1>Nota Clínica</h1></body></html>');
      assert.equal(resultadoAlert, false, 'Debe retornar false cuando window.open devuelve null');
      assert.equal(alertas.length, 1, 'Debe emitir exactamente un aviso al bloquearse el pop-up');
      assert.match(alertas[0], /psicolau\.com/i);
      assert.match(alertas[0], /ventanas emergentes|pop-ups/i);

      // Caso 2: Con contenedor modal abierto -> inserta banner accesible role="alert"
      let bannerCreado = null;
      const hijosContenedor = [];
      const contenedorModal = {
        style: { display: 'flex' },
        prepend(el) {
          el.parentNode = this;
          hijosContenedor.unshift(el);
        }
      };

      globalThis.document = {
        getElementById(id) {
          if (id === 'modalDetalleSesionExpediente') return contenedorModal;
          if (id === 'detalleSesionContenido') return contenedorModal;
          if (id === 'bannerPopupBloqueadoImpresion') return bannerCreado;
          return null;
        },
        createElement(tag) {
          const el = {
            tagName: tag.toUpperCase(),
            id: '',
            type: '',
            textContent: '',
            style: {},
            attributes: {},
            children: [],
            parentNode: null,
            setAttribute(k, v) { this.attributes[k] = v; },
            appendChild(child) {
              child.parentNode = this;
              this.children.push(child);
            },
            addEventListener() {},
            querySelector(sel) {
              if (sel === '#bannerPopupBloqueadoTexto') {
                return this.children.find((c) => c.id === 'bannerPopupBloqueadoTexto') || null;
              }
              return null;
            }
          };
          return el;
        }
      };

      const resultadoBanner = abrirVentanaImpresion('<html><body><h1>Nota Clínica</h1></body></html>');
      assert.equal(resultadoBanner, false);
      assert.equal(hijosContenedor.length, 1, 'Debe insertar el banner en el contenedor activo');
      bannerCreado = hijosContenedor[0];
      assert.equal(bannerCreado.id, 'bannerPopupBloqueadoImpresion');
      assert.equal(bannerCreado.attributes.role, 'alert');
      const textoBanner = bannerCreado.querySelector('#bannerPopupBloqueadoTexto');
      assert.ok(textoBanner, 'El banner debe incluir el nodo de texto');
      assert.match(textoBanner.textContent, /psicolau\.com/i);
    } finally {
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWindow;
      }
      if (prevDocument === undefined) {
        delete globalThis.document;
      } else {
        globalThis.document = prevDocument;
      }
    }
  });

  // --------------------------------------------------------------------------
  // RF-4: Anti-Caché PHI en _headers y CSP segmentada (§6.7)
  // --------------------------------------------------------------------------
  test('RF-4: _headers incluye Cache-Control anti-caché PHI en /panel y /panel/* preservando CSP segmentada', () => {
    const headersSrc = leerArchivo('_headers');

    // El bloque global /* no debe definir Content-Security-Policy (§6.7)
    const matchGlobal = headersSrc.match(/^\/\*\r?\n((?:[ \t]+.+\r?\n?)*)/m);
    assert.ok(matchGlobal, 'Debe existir el bloque global /* en _headers');
    assert.equal(
      /Content-Security-Policy:/i.test(matchGlobal[1]),
      false,
      'El bloque /* no debe definir Content-Security-Policy para no colisionar con /panel'
    );

    // Extraer bloques /panel y /panel/*
    const matchPanel = headersSrc.match(/^\/panel\r?\n((?:[ \t]+.+\r?\n?)*)/m);
    const matchPanelWildcard = headersSrc.match(/^\/panel\/\*\r?\n((?:[ \t]+.+\r?\n?)*)/m);

    assert.ok(matchPanel, 'Debe existir el bloque /panel en _headers');
    assert.ok(matchPanelWildcard, 'Debe existir el bloque /panel/* en _headers');

    for (const [ruta, bloque] of [['/panel', matchPanel[1]], ['/panel/*', matchPanelWildcard[1]]]) {
      assert.match(
        bloque,
        /Cache-Control:\s*no-store,\s*no-cache,\s*must-revalidate,\s*private/,
        `${ruta} debe declarar Cache-Control anti-caché PHI`
      );
      assert.match(
        bloque,
        /Content-Security-Policy:[^\n]*frame-src\s+'none'/,
        `${ruta} debe preservar su propia CSP con frame-src 'none'`
      );
    }

    // Bloque público conserva su CSP independiente (sin Cache-Control no-store del panel)
    const matchPublico = headersSrc.match(/^\/\r?\n((?:[ \t]+.+\r?\n?)*)/m);
    assert.ok(matchPublico, 'Debe existir el bloque público / en _headers');
    assert.match(matchPublico[1], /Content-Security-Policy:/);
  });

  // --------------------------------------------------------------------------
  // RF-5: Guardia de secretos (scripts/checkSecretsGuard.js)
  // --------------------------------------------------------------------------
  test('RF-5: checkSecretsGuard detecta patrones sintéticos dinámicos, excluye placeholders y aprueba el repo', () => {
    const {
      escanearTextoPorSecretos,
      escanearRepositorioCompleto
    } = require('../../scripts/checkSecretsGuard');

    // Construidos dinámicamente para nunca activar detección estática sobre este archivo de prueba
    const resendSintetico = ['re', 'Spec025TestKey1234567890ABCD'].join('_');
    const pemSintetico = [
      '-----BEGIN ' + 'RSA PRIVATE KEY-----',
      'MIIEowIBAAKCAQEA0000000000000000000000',
      '-----END ' + 'RSA PRIVATE KEY-----'
    ].join('\n');
    const postgresRealSintetico =
      'postgres' + 'ql://clinica_admin:ClaveRealSintetica2026!@db.ejemplo.local:5432/psicolau';

    const detResend = escanearTextoPorSecretos(`RESEND_API_KEY=${resendSintetico}`);
    assert.ok(detResend.some((d) => d.tipo === 'Resend API Key'), 'Debe detectar Resend API Key sintética');

    const detPem = escanearTextoPorSecretos(pemSintetico);
    assert.ok(detPem.some((d) => d.tipo === 'Llave Privada PEM'), 'Debe detectar llave privada PEM sintética');

    const detPg = escanearTextoPorSecretos(`DATABASE_URL="${postgresRealSintetico}"`);
    assert.ok(
      detPg.some((d) => d.tipo === 'URL PostgreSQL con Credencial'),
      'Debe detectar URL PostgreSQL con contraseña real sintética'
    );

    // Placeholders obvios deben ser excluidos
    const pgPlaceholders = [
      'postgres' + 'ql://usuario:password@localhost:5432/psicolau',
      'postgres' + 'ql://user:tu_password@localhost:5432/psicolau',
      'postgres' + 'ql://user:<PASSWORD>@host.ejemplo.com:5432/db'
    ];
    for (const ejemplo of pgPlaceholders) {
      assert.deepEqual(
        escanearTextoPorSecretos(ejemplo),
        [],
        `Debe excluir placeholder PostgreSQL obvio: ${ejemplo}`
      );
    }

    // Repositorio actual debe aprobar sin fugas
    const reporte = escanearRepositorioCompleto(ROOT_DIR);
    assert.ok(reporte.totalArchivos > 0);
    assert.deepEqual(reporte.fugas, [], `Fugas inesperadas en repositorio: ${JSON.stringify(reporte.fugas)}`);
  });

  // --------------------------------------------------------------------------
  // RF-6: Arranque nativo con node --watch y eslint-plugin-security
  // --------------------------------------------------------------------------
  test('RF-6: backend/package.json usa node --watch sin nodemon y eslint-plugin-security está configurado', () => {
    const pkgBackend = JSON.parse(leerArchivo('backend/package.json'));
    const eslintCfgSrc = leerArchivo('backend/eslint.config.js');

    assert.equal(pkgBackend.scripts.dev, 'node --watch src/index.js');
    assert.equal(Boolean(pkgBackend.dependencies?.nodemon), false, 'nodemon no debe estar en dependencies');
    assert.equal(Boolean(pkgBackend.devDependencies?.nodemon), false, 'nodemon no debe estar en devDependencies');
    assert.ok(pkgBackend.devDependencies?.['eslint-plugin-security'], 'eslint-plugin-security debe estar en devDependencies');

    assert.match(eslintCfgSrc, /require\(['"]eslint-plugin-security['"]\)/);
    assert.match(eslintCfgSrc, /pluginSecurity\.configs\.recommended/);
    assert.match(eslintCfgSrc, /src\/\*\*\/\*\.js/);
    assert.match(eslintCfgSrc, /scripts\/\*\*\/\*\.js/);
    assert.match(eslintCfgSrc, /panel\/js\/\*\*\/\*\.js/);
    assert.match(eslintCfgSrc, /\.\.\/js\/\*\*\/\*\.js/);
  });

  // --------------------------------------------------------------------------
  // RF-7: Suite unitaria testValidators.js existe y pasa al 100%
  // --------------------------------------------------------------------------
  test('RF-7: backend/scripts/testValidators.js existe y aprueba al 100% sin Supabase Dev', () => {
    const validatorsTestPath = path.join(BACKEND_DIR, 'scripts/testValidators.js');
    assert.equal(fs.existsSync(validatorsTestPath), true, 'testValidators.js debe existir');

    const res = spawnSync(process.execPath, ['--test', validatorsTestPath], {
      cwd: BACKEND_DIR,
      encoding: 'utf8'
    });

    assert.equal(
      res.status,
      0,
      `testValidators.js falló (código ${res.status}):\n${res.stdout}\n${res.stderr}`
    );
  });

  // --------------------------------------------------------------------------
  // RF-8: Cache-busting uniforme en las 10 páginas públicas y /panel
  // --------------------------------------------------------------------------
  test('RF-8: scripts/testCacheBusting.js aprueba con versión única en las 10 páginas públicas y /panel', () => {
    const cacheBustScript = path.join(ROOT_DIR, 'scripts/testCacheBusting.js');
    assert.equal(fs.existsSync(cacheBustScript), true, 'scripts/testCacheBusting.js debe existir');

    const res = spawnSync(process.execPath, [cacheBustScript], {
      cwd: ROOT_DIR,
      encoding: 'utf8'
    });

    assert.equal(
      res.status,
      0,
      `testCacheBusting.js falló (código ${res.status}):\n${res.stdout}\n${res.stderr}`
    );
    assert.match(res.stdout, /Versión única:\s*\d+\.\d+/);
    assert.match(res.stdout, /Todas las pruebas de cache-busting pasaron satisfactoriamente/);
  });
});
