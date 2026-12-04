/**
 * scripts/checkSecretsGuard.js
 *
 * Guardia Universal de Secretos y Credenciales Clínicas (Spec 025 / RF-5)
 * Inspecciona código fuente, documentación y opcionalmente el historial completo de Git:
 * - Resend API Keys
 * - Webhook secrets (Svix / Resend)
 * - Stripe Live secrets
 * - AWS Access Key IDs
 * - Llaves privadas PEM
 * - URLs PostgreSQL con contraseñas reales (excluyendo placeholders obvios)
 *
 * Uso CLI:
 *   node scripts/checkSecretsGuard.js
 *   node scripts/checkSecretsGuard.js --history
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Whitelist explícita exclusivamente para valores ficticios de prueba comprobados.
 * NUNCA añadir credenciales reales ni tokens productivos a esta lista.
 */
const WHITELIST_FIXTURES = new Set([]);

// Placeholders obvios permitidos en documentación o ejemplos de conexión PostgreSQL
const PLACEHOLDERS_POSTGRES = new Set([
  'usuario',
  'password',
  'tu_password',
  'user',
  'pass',
  'ejemplo',
  'contraseña',
  'contrasena',
  'placeholder',
  'your_password',
  'mi_password',
  'clave',
  'tu_clave',
  'secret',
  'changeme'
]);

// Patrones construidos dinámicamente para evitar auto-detección en este archivo
const patronResend = new RegExp('\\b' + 're' + '_[A-Za-z0-9_]{20,}', 'g');
const patronWebhook = new RegExp('\\b' + 'whsec' + '_[A-Za-z0-9_+/=]{10,}', 'g');
const patronStripe = new RegExp('\\b' + 'sk_live' + '_[A-Za-z0-9]{20,}', 'g');
const patronAws = new RegExp('\\b' + 'AKIA' + '[0-9A-Z]{16}\\b', 'g');
const patronPem = new RegExp('-----BEGIN ' + '(?:[A-Z0-9]+ )?PRIVATE KEY-----', 'g');
const patronPostgres = new RegExp(
  'postgres(?:ql)?://([^:\\s"\'`<>]+):([^@\\s"\'`<>]+)@([^\\s"\'`<>]+)',
  'gi'
);

const PATRONES_DEFENSIVOS = [
  { nombre: 'Resend API Key', regex: patronResend },
  { nombre: 'Svix/Resend Webhook Secret', regex: patronWebhook },
  { nombre: 'Stripe Live Secret Key', regex: patronStripe },
  { nombre: 'AWS Access Key ID', regex: patronAws },
  { nombre: 'Llave Privada PEM', regex: patronPem },
  { nombre: 'URL PostgreSQL con Credencial', regex: patronPostgres, esPostgres: true }
];

const EXTENSIONES_AUDITABLES = new Set([
  '.js', '.mjs', '.cjs', '.md', '.json', '.yml', '.yaml', '.html', '.css', '.sh', '.txt'
]);

const ARCHIVOS_ESPECIALES_AUDITABLES = new Set(['_headers']);

const CARPETAS_IGNORADAS = new Set([
  'node_modules', '.git', 'dist', 'coverage', '.venv'
]);

/**
 * Determina si un archivo debe ser auditado por la guardia de secretos.
 */
function esArchivoAuditable(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  const base = path.basename(filePath);
  if (base.startsWith('.env')) return false;
  if (ARCHIVOS_ESPECIALES_AUDITABLES.has(base)) return true;
  const ext = path.extname(base).toLowerCase();
  return EXTENSIONES_AUDITABLES.has(ext);
}

function esPlaceholderPostgres(password) {
  if (!password) return true;
  const normalizada = password.trim().toLowerCase();
  if (PLACEHOLDERS_POSTGRES.has(normalizada)) return true;
  if (/^(\*+|x+|<[^>]+>|\$\{[^}]+\}|\[[^\]]+\])$/i.test(password.trim())) {
    return true;
  }
  return false;
}

/**
 * Escanea un texto en memoria y retorna los secretos detectados.
 */
function escanearTextoPorSecretos(contenido) {
  if (!contenido || typeof contenido !== 'string') return [];
  const hallazgos = [];

  for (const p of PATRONES_DEFENSIVOS) {
    const rx = new RegExp(p.regex.source, p.regex.flags);
    for (const match of contenido.matchAll(rx)) {
      const valor = match[0];
      if (WHITELIST_FIXTURES.has(valor)) continue;
      if (p.esPostgres && esPlaceholderPostgres(match[2])) continue;

      hallazgos.push({
        tipo: p.nombre,
        match: valor
      });
    }
  }

  return hallazgos;
}

function listarArchivosRecursivos(dir) {
  if (!fs.existsSync(dir)) return [];
  let archivos = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (CARPETAS_IGNORADAS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      archivos = archivos.concat(listarArchivosRecursivos(fullPath));
    } else if (entry.isFile() && esArchivoAuditable(entry.name)) {
      archivos.push(fullPath);
    }
  }
  return archivos;
}

/**
 * Escanea recursivamente todos los archivos auditables del repositorio.
 */
function escanearRepositorioCompleto(dirBase = ROOT_DIR) {
  const carpetas = ['specs', 'scripts', 'backend', 'panel', 'js', 'overview', 'docs', '.github'];
  let archivos = [];

  for (const c of carpetas) {
    archivos = archivos.concat(listarArchivosRecursivos(path.join(dirBase, c)));
  }

  // Archivos de texto y configuración en la raíz
  const entriesRaiz = fs.readdirSync(dirBase, { withFileTypes: true });
  for (const e of entriesRaiz) {
    if (e.isFile() && esArchivoAuditable(e.name)) {
      archivos.push(path.join(dirBase, e.name));
    }
  }

  const resultados = [];
  for (const archivo of archivos) {
    const contenido = fs.readFileSync(archivo, 'utf8');
    const detecciones = escanearTextoPorSecretos(contenido);
    if (detecciones.length > 0) {
      resultados.push({
        archivo: path.relative(dirBase, archivo),
        detecciones
      });
    }
  }

  return {
    totalArchivos: archivos.length,
    fugas: resultados
  };
}

/**
 * Escanea el historial completo de Git (git log -p --all) en busca de secretos.
 */
function escanearHistorialGit(raiz = ROOT_DIR) {
  const res = spawnSync('git', ['log', '-p', '--all'], {
    cwd: raiz,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024
  });

  if (res.error) {
    throw new Error(`Error al ejecutar git log -p --all: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`git log -p --all finalizó con código ${res.status}: ${(res.stderr || '').trim()}`);
  }

  const fugas = escanearTextoPorSecretos(res.stdout || '');
  return {
    fugas
  };
}

if (require.main === module) {
  const revisarHistorial = process.argv.includes('--history');
  const inicio = process.hrtime.bigint();
  const reporte = escanearRepositorioCompleto(ROOT_DIR);

  let reporteHistorial = null;
  if (revisarHistorial) {
    reporteHistorial = escanearHistorialGit(ROOT_DIR);
  }

  const fin = process.hrtime.bigint();
  const duracionMs = Number(fin - inicio) / 1e6;

  console.log('\n🔒 [SECURITY GUARD] Auditoría universal de secretos y credenciales:');
  console.log(`   Archivos auditados: ${reporte.totalArchivos} en ${duracionMs.toFixed(2)} ms`);
  if (revisarHistorial) {
    console.log('   Modo --history activo: inspección completa de git log -p --all');
  }

  let hayFugas = false;
  if (reporte.fugas.length > 0) {
    hayFugas = true;
    console.error('\n❌ [ALERTA DE SEGURIDAD] Se detectaron credenciales o secretos en texto plano:');
    for (const f of reporte.fugas) {
      console.error(`   - ${f.archivo}:`);
      for (const d of f.detecciones) {
        console.error(`       [${d.tipo}] ${d.match.slice(0, 10)}...`);
      }
    }
  }

  if (reporteHistorial && reporteHistorial.fugas.length > 0) {
    hayFugas = true;
    console.error('\n❌ [ALERTA DE SEGURIDAD] Se detectaron credenciales o secretos en el historial de Git:');
    for (const d of reporteHistorial.fugas) {
      console.error(`       [${d.tipo}] ${d.match.slice(0, 10)}...`);
    }
  }

  if (hayFugas) {
    console.error('\nOperación abortada por guardia de seguridad.\n');
    process.exit(1);
  }

  console.log('   ✔ 0 patrones de secretos detectados en todo el repositorio.\n');
}

module.exports = {
  escanearTextoPorSecretos,
  escanearRepositorioCompleto,
  escanearHistorialGit,
  esArchivoAuditable,
  WHITELIST_FIXTURES
};
