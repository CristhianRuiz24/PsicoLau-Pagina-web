/**
 * Suite de Pruebas de Cache-Busting Frontend (Spec 025 / RF-8)
 * Garantiza que todo recurso local (.css/.js) en las 10 páginas públicas y en la suite /panel
 * cuente con query-string uniforme ?v=X.YY sin omisiones ni versiones dispares.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const PUBLIC_HTML_FILES = [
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
].map((file) => path.join(ROOT, file));

const PANEL_HTML_FILES = [
  path.join(ROOT, 'panel', 'index.html'),
  path.join(ROOT, 'panel', 'agenda.html')
];

const PANEL_CSS_FILES = [
  path.join(ROOT, 'panel', 'css', 'panel.css'),
  path.join(ROOT, 'panel', 'panel.css')
];

const PANEL_JS_DIR = path.join(ROOT, 'panel', 'js');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'vendor']);

const LINK_RE = /<link\b[^>]*\bhref=["']([^"']+)["']/gi;
const SCRIPT_RE = /<script\b[^>]*\bsrc=["']([^"']+)["']/gi;
const ATIMPORT_RE = /@import\s+url\(\s*["']?([^"')]+)["']?\s*\)/gi;
const JS_FROM_RE = /\bfrom\s+["']([^"']+)["']/g;
const JS_BARE_RE = /\bimport\s+["']([^"']+)["']/g;
const JS_DYNAMIC_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

function walkJs(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkJs(path.join(dir, entry.name), acc);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      acc.push(path.join(dir, entry.name));
    }
  }
  return acc;
}

function stripCommentsPreservingLines(code) {
  const withoutBlock = code.replace(/\/\*[\s\S]*?\*\//g, (match) => {
    return '\n'.repeat((match.match(/\n/g) || []).length);
  });
  return withoutBlock.replace(/\/\/[^\r\n]*/g, '');
}

function stripQueryAndHash(ref) {
  return ref.split('?')[0].split('#')[0];
}

function isLocalRef(ref) {
  if (!ref) return false;
  const trimmed = ref.trim();
  if (/^(https?:)?\/\//i.test(trimmed)) return false;
  if (/^(data:|mailto:|tel:|javascript:|#)/i.test(trimmed)) return false;
  if (/(?:^|\/)vendor\//i.test(trimmed)) return false;
  return true;
}

function getVersionMatches(ref) {
  return ref.match(/[?&]v=\d+\.\d+(?:\.\d+)?/g) || [];
}

const violations = [];
const duplicateVersionViolations = [];
const versions = new Set();
let versionedRefs = 0;

function record(ref, file, lineNo, kind) {
  if (!isLocalRef(ref)) return;

  const vMatches = getVersionMatches(ref);
  if (vMatches.length > 1) {
    duplicateVersionViolations.push(`${kind}: ${path.relative(ROOT, file)}:${lineNo} -> ${ref}`);
    return;
  }

  if (vMatches.length === 1) {
    const m = ref.match(/[?&]v=(\d+\.\d+(?:\.\d+)?)/);
    if (m) versions.add(m[1]);
    versionedRefs++;
    return;
  }

  violations.push(`${kind}: ${path.relative(ROOT, file)}:${lineNo} -> ${ref}`);
}

function scanLine(line, file, lineNo) {
  const ext = path.extname(file).toLowerCase();
  let m;

  if (ext === '.css') {
    ATIMPORT_RE.lastIndex = 0;
    while ((m = ATIMPORT_RE.exec(line)) !== null) {
      if (stripQueryAndHash(m[1]).toLowerCase().endsWith('.css')) {
        record(m[1], file, lineNo, '@import CSS');
      }
    }
  }

  if (ext === '.html') {
    LINK_RE.lastIndex = 0;
    while ((m = LINK_RE.exec(line)) !== null) {
      if (stripQueryAndHash(m[1]).toLowerCase().endsWith('.css')) {
        record(m[1], file, lineNo, '<link CSS>');
      }
    }
    SCRIPT_RE.lastIndex = 0;
    while ((m = SCRIPT_RE.exec(line)) !== null) {
      if (stripQueryAndHash(m[1]).toLowerCase().endsWith('.js')) {
        record(m[1], file, lineNo, '<script JS>');
      }
    }
  }

  if (ext === '.js') {
    for (const re of [JS_FROM_RE, JS_BARE_RE, JS_DYNAMIC_RE]) {
      re.lastIndex = 0;
      while ((m = re.exec(line)) !== null) {
        if (stripQueryAndHash(m[1]).toLowerCase().endsWith('.js')) {
          record(m[1], file, lineNo, 'import JS');
        }
      }
    }
  }
}

function run() {
  console.log('\n[TEST CACHE-BUSTING] Validando versionado uniforme en sitio público y suite /panel...\n');

  const files = [
    ...PUBLIC_HTML_FILES,
    ...PANEL_HTML_FILES,
    ...PANEL_CSS_FILES,
    ...walkJs(PANEL_JS_DIR)
  ].filter((file) => fs.existsSync(file));

  for (const file of files) {
    const raw = fs.readFileSync(file, 'utf8');
    const ext = path.extname(file).toLowerCase();
    const content = (ext === '.js' || ext === '.css') ? stripCommentsPreservingLines(raw) : raw;
    content.split(/\r?\n/).forEach((line, idx) => scanLine(line, file, idx + 1));
  }

  let tests = 0;
  function test(name, fn) {
    tests++;
    try {
      fn();
      console.log(`  ✔ ${name}`);
    } catch (err) {
      console.error(`  ✖ ${name}`);
      console.error(err.message || err);
      process.exit(1);
    }
  }

  const byKind = (kind) => violations.filter((v) => v.startsWith(kind));

  test('1. Cero @import CSS locales sin cache-buster', () => {
    const fails = byKind('@import CSS');
    assert.strictEqual(fails.length, 0, `Encontrados:\n${fails.join('\n')}`);
  });

  test('2. Cero imports/export-from JS locales sin cache-buster', () => {
    const fails = byKind('import JS');
    assert.strictEqual(fails.length, 0, `Encontrados:\n${fails.join('\n')}`);
  });

  test('3. Cero <link CSS> locales sin cache-buster en HTML', () => {
    const fails = byKind('<link CSS>');
    assert.strictEqual(fails.length, 0, `Encontrados:\n${fails.join('\n')}`);
  });

  test('4. Cero <script JS> locales sin cache-buster en HTML', () => {
    const fails = byKind('<script JS>');
    assert.strictEqual(fails.length, 0, `Encontrados:\n${fails.join('\n')}`);
  });

  test('5. Cero query-strings ?v= duplicadas', () => {
    assert.strictEqual(
      duplicateVersionViolations.length,
      0,
      `Referencias con versión duplicada:\n${duplicateVersionViolations.join('\n')}`
    );
  });

  test('6. Versión única y uniforme en todas las referencias auditadas', () => {
    assert.ok(versionedRefs > 0, 'No se detectó ningún recurso local versionado');
    assert.strictEqual(versions.size, 1, `Versiones dispares detectadas: ${[...versions].join(', ')}`);
  });

  console.log(`\n  Archivos auditados: ${files.length} | Referencias locales versionadas: ${versionedRefs} | Versión única: ${[...versions].join(', ')}`);
  console.log(`✔ Todas las pruebas de cache-busting pasaron satisfactoriamente (${tests}/${tests}).\n`);
}

run();
