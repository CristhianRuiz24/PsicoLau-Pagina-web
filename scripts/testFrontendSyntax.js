/**
 * Suite de Validación de Sintaxis ESM Frontend
 * Previene errores de parseo y sintaxis en todos los módulos JavaScript nativos del panel clínico.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PANEL_JS = path.join(ROOT, 'panel', 'js');

function walkJs(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'vendor') {
      walkJs(full, acc);
    } else if (entry.isFile() && entry.name.endsWith('.js') && !full.includes('/vendor/')) {
      acc.push(full);
    }
  }
  return acc;
}

const files = walkJs(PANEL_JS);
let errors = 0;

console.log('\n[TEST SINTAXIS FRONTEND] Validando sintaxis ESM de scripts del panel...');

for (const file of files) {
  try {
    const code = fs.readFileSync(file);
    execSync('node --input-type=module --check', {
      input: code,
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (err) {
    const relPath = path.relative(ROOT, file);
    console.error(`  ✖ Error de sintaxis en ${relPath}:`);
    const stderr = err.stderr ? err.stderr.toString().trim() : err.message;
    console.error(`    ${stderr.split('\n')[0]}`);
    errors++;
  }
}

if (errors > 0) {
  console.error(`\n✖ Se encontraron ${errors} error(es) de sintaxis en módulos del panel.`);
  process.exit(1);
} else {
  console.log(`  ✔ ${files.length} módulos ESM del panel analizados con 0 errores de sintaxis.`);
  console.log('✔ Validación de sintaxis frontend aprobada satisfactoriamente.\n');
}
