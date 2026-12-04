/**
 * Sincronizador idempotente de cache-busting (?v=X.YY) para Web PsicoLau (Spec 025 / RF-8).
 * Uso:
 *   node scripts/bumpVersion.js 1.01
 *   node scripts/bumpVersion.js        (auto-incrementa el parche de la versión actual)
 */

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

function stripQueryAndHash(ref) {
  return ref.split('?')[0].split('#')[0];
}

function isLocalAssetRef(ref, expectedExt) {
  if (!ref) return false;
  const trimmed = ref.trim();
  if (/^(https?:)?\/\//i.test(trimmed)) return false;
  if (/^(data:|mailto:|tel:|javascript:|#)/i.test(trimmed)) return false;
  if (/(?:^|\/)vendor\//i.test(trimmed)) return false;
  return stripQueryAndHash(trimmed).toLowerCase().endsWith(expectedExt);
}

function applyVersionToRef(ref, targetVersion) {
  const hashIdx = ref.indexOf('#');
  const hash = hashIdx !== -1 ? ref.slice(hashIdx) : '';
  const withoutHash = hashIdx !== -1 ? ref.slice(0, hashIdx) : ref;
  const qIdx = withoutHash.indexOf('?');

  if (qIdx === -1) {
    return `${withoutHash}?v=${targetVersion}${hash}`;
  }

  const basePath = withoutHash.slice(0, qIdx);
  const queryStr = withoutHash.slice(qIdx + 1);
  const params = queryStr
    .split('&')
    .filter(Boolean)
    .filter((pair) => !/^v=/i.test(pair));

  params.unshift(`v=${targetVersion}`);
  return `${basePath}?${params.join('&')}${hash}`;
}

function compareVersions(a, b) {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

function incrementPatchVersion(version) {
  const parts = version.split('.');
  const last = parts[parts.length - 1];
  const padLen = last.length;
  const next = (Number.parseInt(last, 10) || 0) + 1;
  parts[parts.length - 1] = String(next).padStart(padLen, '0');
  return parts.join('.');
}

function detectNextVersion(files) {
  const found = new Set();
  const re = /[?&]v=(\d+\.\d+(?:\.\d+)?)/g;

  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    let match;
    re.lastIndex = 0;
    while ((match = re.exec(content)) !== null) {
      found.add(match[1]);
    }
  }

  if (found.size === 0) return '1.01';
  const sorted = [...found].sort(compareVersions);
  return incrementPatchVersion(sorted[sorted.length - 1]);
}

function updateHtmlContent(content, targetVersion) {
  let refsChanged = 0;
  let refsSynced = 0;

  let updated = content.replace(/<link\b[^>]*>/gi, (tag) => {
    return tag.replace(/(\bhref=)(["'])([^"']+)\2/i, (m, prefix, quote, href) => {
      if (!isLocalAssetRef(href, '.css')) return m;
      refsSynced++;
      const nextHref = applyVersionToRef(href, targetVersion);
      if (nextHref !== href) refsChanged++;
      return `${prefix}${quote}${nextHref}${quote}`;
    });
  });

  updated = updated.replace(/<script\b[^>]*>/gi, (tag) => {
    return tag.replace(/(\bsrc=)(["'])([^"']+)\2/i, (m, prefix, quote, src) => {
      if (!isLocalAssetRef(src, '.js')) return m;
      refsSynced++;
      const nextSrc = applyVersionToRef(src, targetVersion);
      if (nextSrc !== src) refsChanged++;
      return `${prefix}${quote}${nextSrc}${quote}`;
    });
  });

  return { updated, refsChanged, refsSynced };
}

function updateCssContent(content, targetVersion) {
  let refsChanged = 0;
  let refsSynced = 0;

  const updated = content.replace(
    /(@import\s+url\(\s*)(["']?)([^"')]+)\2(\s*\))/gi,
    (m, prefix, quote, href, suffix) => {
      if (!isLocalAssetRef(href, '.css')) return m;
      refsSynced++;
      const nextHref = applyVersionToRef(href, targetVersion);
      if (nextHref !== href) refsChanged++;
      return `${prefix}${quote}${nextHref}${quote}${suffix}`;
    }
  );

  return { updated, refsChanged, refsSynced };
}

function updateJsContent(content, targetVersion) {
  let refsChanged = 0;
  let refsSynced = 0;
  let inBlockComment = false;

  const lines = content.split(/\r?\n/);
  const newline = content.includes('\r\n') ? '\r\n' : '\n';

  const replaceStatic = (m, prefix, quote, spec) => {
    if (!isLocalAssetRef(spec, '.js')) return m;
    refsSynced++;
    const nextSpec = applyVersionToRef(spec, targetVersion);
    if (nextSpec !== spec) refsChanged++;
    return `${prefix}${quote}${nextSpec}${quote}`;
  };

  const replaceDynamic = (m, prefix, quote, spec, suffix) => {
    if (!isLocalAssetRef(spec, '.js')) return m;
    refsSynced++;
    const nextSpec = applyVersionToRef(spec, targetVersion);
    if (nextSpec !== spec) refsChanged++;
    return `${prefix}${quote}${nextSpec}${quote}${suffix}`;
  };

  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();

    if (inBlockComment) {
      if (trimmed.includes('*/')) {
        inBlockComment = false;
      }
      return line;
    }

    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) {
        inBlockComment = true;
      }
      return line;
    }

    if (trimmed.startsWith('//')) {
      return line;
    }

    let nextLine = line;
    nextLine = nextLine.replace(/(\bfrom\s+)(["'])([^"']+)\2/g, replaceStatic);
    nextLine = nextLine.replace(/(\bimport\s+)(["'])([^"']+)\2/g, replaceStatic);
    nextLine = nextLine.replace(/(\bimport\s*\(\s*)(["'])([^"']+)\2(\s*\))/g, replaceDynamic);
    return nextLine;
  });

  return { updated: updatedLines.join(newline), refsChanged, refsSynced };
}

function main() {
  const files = [
    ...PUBLIC_HTML_FILES,
    ...PANEL_HTML_FILES,
    ...PANEL_CSS_FILES,
    ...walkJs(PANEL_JS_DIR)
  ].filter((file) => fs.existsSync(file));

  const rawArg = process.argv[2] ? process.argv[2].trim() : '';
  if (rawArg && !/^\d+\.\d+(?:\.\d+)?$/.test(rawArg)) {
    console.error(`✖ Versión inválida "${rawArg}". Usa formato numérico X.YY (ej. 1.01).`);
    process.exit(1);
  }

  const targetVersion = rawArg || detectNextVersion(files);
  let totalChanged = 0;
  let totalSynced = 0;
  let filesModified = 0;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const ext = path.extname(file).toLowerCase();

    let result;
    if (ext === '.html') {
      result = updateHtmlContent(content, targetVersion);
    } else if (ext === '.css') {
      result = updateCssContent(content, targetVersion);
    } else if (ext === '.js') {
      result = updateJsContent(content, targetVersion);
    } else {
      continue;
    }

    totalChanged += result.refsChanged;
    totalSynced += result.refsSynced;

    if (result.updated !== content) {
      fs.writeFileSync(file, result.updated, 'utf8');
      filesModified++;
    }
  }

  console.log(
    `✔ Versión sincronizada a v=${targetVersion}: ${totalChanged} referencias actualizadas (${totalSynced} totales) en ${filesModified} archivo(s) modificado(s).`
  );
}

main();
