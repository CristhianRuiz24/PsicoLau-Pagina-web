/**
 * Suite de Verificación de Enlaces e Importaciones de Módulos ESM
 * Previene enlaces rotos y rutas relativas desfasadas en los módulos de panel/js/.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PANEL_JS = path.join(ROOT, 'panel', 'js');

function walkJsFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'vendor') {
        walkJsFiles(fullPath, acc);
      }
    } else if (entry.isFile() && entry.name.endsWith('.js') && !fullPath.includes('/vendor/')) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function stripComments(code) {
  let stripped = code.replace(/\/\*[\s\S]*?\*\//g, (match) => {
    return '\n'.repeat((match.match(/\n/g) || []).length);
  });
  stripped = stripped.replace(/\/\/[^\r\n]*/g, '');
  return stripped;
}

function extractModuleSpecifiers(content) {
  const specifiers = [];
  const cleanCode = stripComments(content);

  const patterns = [
    { regex: /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, type: 'dynamic-import' },
    { regex: /\bimport\s+['"]([^'"]+)['"]/g, type: 'side-effect-import' },
    { regex: /\bimport\s+(?:(?!\b(?:import|export)\b)[\s\S])*?\s+from\s+['"]([^'"]+)['"]/g, type: 'static-import' },
    { regex: /\bexport\s+(?:(?!\b(?:import|export)\b)[\s\S])*?\s+from\s+['"]([^'"]+)['"]/g, type: 're-export' }
  ];

  for (const { regex, type } of patterns) {
    let match;
    while ((match = regex.exec(cleanCode)) !== null) {
      const rawSpecifier = match[1];
      const matchIndex = match.index;
      const specifierOffset = match[0].lastIndexOf(rawSpecifier);
      const targetIndex = specifierOffset !== -1 ? matchIndex + specifierOffset : matchIndex;
      const lineNumber = cleanCode.slice(0, targetIndex).split('\n').length;

      specifiers.push({
        rawSpecifier,
        lineNumber,
        type
      });
    }
  }

  return specifiers;
}

console.log('\n[TEST IMPORTS ESM] Auditando existencia física de importaciones relativas en panel/js/...');

const files = walkJsFiles(PANEL_JS);
let totalSpecifiers = 0;
let errors = 0;

for (const filePath of files) {
  const content = fs.readFileSync(filePath, 'utf8');
  const specifiers = extractModuleSpecifiers(content);

  for (const item of specifiers) {
    const raw = item.rawSpecifier.trim();

    if (!raw.startsWith('.')) {
      continue;
    }

    totalSpecifiers++;

    const cleanSpecifier = raw.split('?')[0].split('#')[0];
    const absoluteTarget = path.resolve(path.dirname(filePath), cleanSpecifier);

    let exists = false;
    let isFile = false;

    try {
      if (fs.existsSync(absoluteTarget)) {
        exists = true;
        isFile = fs.statSync(absoluteTarget).isFile();
      }
    } catch {
      exists = false;
    }

    if (!exists || !isFile) {
      const relFile = path.relative(ROOT, filePath);
      console.error(`  ✖ Enlace roto en ${relFile}:${item.lineNumber}`);
      console.error(`    Declaración: ${raw}`);
      console.error(`    Ruta física no encontrada: ${absoluteTarget}`);
      errors++;
    }
  }
}

if (errors > 0) {
  console.error(`\n✖ Fallo de auditoría: Se encontraron ${errors} enlace(s) rotos en módulos de panel/js/.`);
  process.exit(1);
} else {
  console.log(`  ✔ ${files.length} módulos ESM examinados.`);
  console.log(`  ✔ ${totalSpecifiers} declaraciones de importación/exportación relativa validadas con 100% de coincidencia física.`);
  console.log('✔ Auditoría de importaciones ESM aprobada satisfactoriamente (0 enlaces rotos).\n');
  process.exit(0);
}
