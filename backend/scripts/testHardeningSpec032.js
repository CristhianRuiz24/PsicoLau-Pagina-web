/**
 * backend/scripts/testHardeningSpec032.js
 *
 * Suite Integral + Adversaria de la Spec 032 (Tarea T5 — RF-1..RF-6, CA-01..CA-08):
 *   - RF-1 (CA-01): Ausencia total de `nodemailer`, `zod` en `^4.x` (`>= 4.6.6`, actualizado desde `^3.x` en Spec 033) y cero referencias en código.
 *   - RF-2 (CA-02): Consentimiento expreso LFPDPPP (`privacyCheck: z.literal(true)`) en
 *                   `POST /api/citas/public` con pruebas adversarias (ASR = 0%) y persistencia nula.
 *   - RF-3 (CA-03): Reproducibilidad CI en `.gitignore` (`package.json` y `scripts/*.js` rastreables,
 *                   manteniendo ignorados `scripts/iniciar.bat` y `scripts/iniciar.ps1`).
 *   - RF-4 (CA-04, CA-05): Homologación de `debeOmitirRateLimit(req)` en los 6 limitadores y
 *                          auditoría NOM-004 (`ELIMINACION_PACIENTE`) en `DELETE /api/pacientes/:id`
 *                          libre de PII/PHI y no bloqueante ante fallos de BD.
 *   - RF-5 (CA-06, CA-07): Descifrado previo en `buscarOCrearPacienteParaCita` (0 `update`
 *                          redundantes) y resolución de `?alcance=ESTA_Y_SIGUIENTES` con `body: {}`
 *                          en `DELETE /api/agenda/citas/:id`.
 *
 * Limpieza obligatoria (§7.6):
 *   Todo registro temporal insertado en Supabase Dev se elimina en bloques `finally` por prueba
 *   y en `after` global.
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  process.env.JWT_SECRET = 'test_secret_key_psicolau_long_enough_12345';
}
if (!process.env.ENCRYPTION_KEY || process.env.ENCRYPTION_KEY.length !== 64) {
  process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
}

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const { spawnSync } = require('node:child_process');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = require('../src/index');
const prisma = require('../src/config/db');
const logger = require('../src/utils/logger');
const { cifrarPaciente, generarBlindIndex } = require('../src/utils/crypto');
const { debeOmitirRateLimit } = require('../src/utils/rateLimitHelpers');
const { buscarOCrearPacienteParaCita } = require('../src/utils/agendaHelpers');

const ROOT_DIR = path.resolve(__dirname, '../..');
const BACKEND_DIR = path.resolve(__dirname, '..');

function walkJsFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'vendor') continue;
      walkJsFiles(fullPath, acc);
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      acc.push(fullPath);
    }
  }
  return acc;
}

describe('Spec 032 — Hardening Backend, Dependencias, Auditoría NOM-004 y CI (RF-1..RF-6)', () => {
  let server = null;
  let baseUrl = '';
  let testUser = null;

  const createdPacienteIds = [];
  const createdCitaIds = [];
  const auditIdsToClean = [];
  const testEmail = `test.spec032.${Date.now()}@psicolau.test`;
  const testPassword = 'ClaveSpec032#Segura';

  function firmarTokenTestUser() {
    return jwt.sign(
      { id: testUser.id, email: testUser.email, tokenVersion: testUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
  }

  async function limpiarPacienteYCitas(pacienteId) {
    if (!pacienteId) return;
    const citas = await prisma.cita.findMany({
      where: { pacienteId },
      select: { id: true }
    }).catch(() => []);
    const citaIds = citas.map((c) => c.id);
    if (citaIds.length > 0) {
      await prisma.logNotificacion.deleteMany({ where: { citaId: { in: citaIds } } }).catch(() => {});
      await prisma.cita.deleteMany({ where: { id: { in: citaIds } } }).catch(() => {});
    }
    await prisma.expediente.deleteMany({ where: { pacienteId } }).catch(() => {});
    await prisma.paciente.deleteMany({ where: { id: pacienteId } }).catch(() => {});
  }

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;

    const passwordHash = await bcrypt.hash(testPassword, 10);
    testUser = await prisma.usuario.create({
      data: {
        email: testEmail,
        password_hash: passwordHash
      }
    });
  });

  after(async () => {
    try {
      if (createdCitaIds.length > 0) {
        await prisma.logNotificacion.deleteMany({ where: { citaId: { in: createdCitaIds } } }).catch(() => {});
        await prisma.cita.deleteMany({ where: { id: { in: createdCitaIds } } }).catch(() => {});
      }

      for (const pacId of createdPacienteIds) {
        await limpiarPacienteYCitas(pacId);
      }

      if (auditIdsToClean.length > 0) {
        await prisma.logAuditoriaClinica.deleteMany({ where: { id: { in: auditIdsToClean } } }).catch(() => {});
      }

      if (testUser && testUser.id) {
        await prisma.logAuditoriaClinica.deleteMany({ where: { usuarioId: testUser.id } }).catch(() => {});
        await prisma.usuario.deleteMany({ where: { id: testUser.id } }).catch(() => {});
      }
    } finally {
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await prisma.$disconnect().catch(() => {});
    }
  });

  test('RF-1 (CA-01): nodemailer eliminado de manifests/lockfile, zod en ^4.x (>= 4.6.6, Spec 033) y 0 usos en backend/src/', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(BACKEND_DIR, 'package.json'), 'utf8'));
    assert.equal(pkg.dependencies?.nodemailer, undefined, 'nodemailer no debe existir en dependencies');
    assert.equal(pkg.devDependencies?.nodemailer, undefined, 'nodemailer no debe existir en devDependencies');
    assert.match(pkg.dependencies?.zod || '', /^\^4\./, 'zod debe haberse actualizado a rama ^4.x (Spec 033)');

    const lock = JSON.parse(fs.readFileSync(path.join(BACKEND_DIR, 'package-lock.json'), 'utf8'));
    const paquetesNodemailer = Object.keys(lock.packages || {}).filter((k) => k.includes('nodemailer'));
    assert.deepEqual(paquetesNodemailer, [], 'package-lock.json no debe contener nodemailer');
    const zodVersion = lock.packages?.['node_modules/zod']?.version || '';
    assert.match(zodVersion, /^4\./, 'package-lock.json debe resolver zod en 4.x');
    const [zodMajor, zodMinor, zodPatch] = zodVersion.split('.').map(Number);
    assert.equal(
      zodMajor > 4 || (zodMajor === 4 && (zodMinor > 6 || (zodMinor === 6 && zodPatch >= 6))),
      true,
      `zod debe ser >= 4.6.6 para mitigar GHSA-mrhx-c7xc-m3w5 (actual: ${zodVersion})`
    );

    const archivosSrc = walkJsFiles(path.join(BACKEND_DIR, 'src'));
    assert.ok(archivosSrc.length > 0);
    for (const filePath of archivosSrc) {
      const contenido = fs.readFileSync(filePath, 'utf8');
      assert.equal(
        /nodemailer/i.test(contenido),
        false,
        `No deben existir referencias a nodemailer en ${path.relative(ROOT_DIR, filePath)}`
      );
    }
  });

  test('RF-2 (CA-02): POST /api/citas/public rechaza privacyCheck inválido (ASR = 0%) sin persistir y acepta true (201)', async () => {
    const casosInvalidos = [
      { etiqueta: 'ausente', aplicar: (p) => { delete p.privacyCheck; } },
      { etiqueta: 'false', aplicar: (p) => { p.privacyCheck = false; } },
      { etiqueta: '"true" string', aplicar: (p) => { p.privacyCheck = 'true'; } },
      { etiqueta: '1 numérico', aplicar: (p) => { p.privacyCheck = 1; } },
      { etiqueta: 'null', aplicar: (p) => { p.privacyCheck = null; } }
    ];

    for (let i = 0; i < casosInvalidos.length; i++) {
      const caso = casosInvalidos[i];
      const emailCaso = `spec032.nocheck.${Date.now()}.${i}@local.com`;
      const payload = {
        nombre: 'Paciente Prueba Consentimiento',
        telefono: '+52 55 1234 5678',
        email: emailCaso,
        fechaHora: new Date(Date.now() + 86400000).toISOString(),
        categoria: 'Terapia Individual',
        privacyCheck: true
      };
      caso.aplicar(payload);

      const res = await fetch(`${baseUrl}/api/citas/public`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      assert.equal(res.status, 400, `Caso inválido (${caso.etiqueta}) debe responder HTTP 400`);
      assert.equal(data.success, false);
      assert.ok(
        JSON.stringify(data).includes('Aviso de Privacidad'),
        `Respuesta 400 (${caso.etiqueta}) debe indicar requisito de Aviso de Privacidad`
      );

      const persistido = await prisma.paciente.findFirst({
        where: { emailHash: generarBlindIndex(emailCaso) }
      });
      assert.equal(persistido, null, `Caso inválido (${caso.etiqueta}) no debe persistir paciente en BD`);
    }

    // Caso válido con privacyCheck: true -> 201 y limpieza determinista en finally
    const emailValido = `spec032.checkok.${Date.now()}@local.com`;
    let pacienteId = null;
    try {
      const resOk = await fetch(`${baseUrl}/api/citas/public`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: 'Paciente Consentimiento Válido',
          telefono: '+52 55 1234 5678',
          email: emailValido,
          fechaHora: new Date(Date.now() + 86400000).toISOString(),
          categoria: 'Terapia Individual',
          privacyCheck: true
        })
      });
      const dataOk = await resOk.json();
      assert.equal(resOk.status, 201);
      assert.equal(dataOk.success, true);

      const pacienteCreado = await prisma.paciente.findFirst({
        where: { emailHash: generarBlindIndex(emailValido) }
      });
      assert.ok(pacienteCreado, 'El paciente con privacyCheck: true debe crearse en BD');
      pacienteId = pacienteCreado.id;
    } finally {
      if (pacienteId) {
        await limpiarPacienteYCitas(pacienteId);
      }
    }
  });

  test('RF-3 (CA-03): .gitignore rastrea package.json y scripts/*.js pero ignora scripts/iniciar.bat e iniciar.ps1', () => {
    const gitignore = fs.readFileSync(path.join(ROOT_DIR, '.gitignore'), 'utf8');
    const lineasActivas = gitignore
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));

    assert.equal(lineasActivas.includes('/scripts/'), false, '.gitignore no debe ignorar /scripts/');
    assert.equal(lineasActivas.includes('package.json'), false, '.gitignore no debe ignorar package.json');
    assert.equal(lineasActivas.includes('scripts/iniciar.bat'), true, '.gitignore debe ignorar scripts/iniciar.bat');
    assert.equal(lineasActivas.includes('scripts/iniciar.ps1'), true, '.gitignore debe ignorar scripts/iniciar.ps1');

    const rastreables = [
      'package.json',
      'scripts/bumpVersion.js',
      'scripts/checkSecretsGuard.js',
      'scripts/dev.js',
      'scripts/testCacheBusting.js',
      'scripts/testFrontendSyntax.js',
      'scripts/testModuleImports.js',
      'scripts/hooks/quickCheck.js'
    ];
    for (const rel of rastreables) {
      assert.equal(fs.existsSync(path.join(ROOT_DIR, rel)), true, `Debe existir ${rel}`);
      const chk = spawnSync('git', ['check-ignore', rel], { cwd: ROOT_DIR, encoding: 'utf8' });
      assert.equal(chk.status, 1, `${rel} no debe estar ignorado por Git (stdout: ${chk.stdout})`);
    }

    const ignorados = ['scripts/iniciar.bat', 'scripts/iniciar.ps1'];
    for (const rel of ignorados) {
      const chk = spawnSync('git', ['check-ignore', rel], { cwd: ROOT_DIR, encoding: 'utf8' });
      assert.equal(chk.status, 0, `${rel} debe seguir ignorado por Git`);
      assert.equal(chk.stdout.trim(), rel);
    }
  });

  test('RF-4 (CA-04): Los 6 rate limiters homologan debeOmitirRateLimit(req) y production devuelve false', () => {
    const rutasEsperadas = [
      { file: 'backend/src/routes/agenda.js', expectedSkips: 2 },
      { file: 'backend/src/routes/pacientes.js', expectedSkips: 1 },
      { file: 'backend/src/routes/expedientes.js', expectedSkips: 1 },
      { file: 'backend/src/routes/auth.js', expectedSkips: 2 }
    ];

    for (const { file, expectedSkips } of rutasEsperadas) {
      const src = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
      assert.match(src, /require\(['"]\.\.\/utils\/rateLimitHelpers['"]\)/, `${file} debe importar rateLimitHelpers`);
      const matches = src.match(/skip:\s*\(req\)\s*=>\s*debeOmitirRateLimit\(req\)/g) || [];
      assert.equal(matches.length, expectedSkips, `${file} debe configurar ${expectedSkips} skip(s) con debeOmitirRateLimit`);
      assert.equal(/process\.env\.NODE_ENV\s*===\s*['"]test['"]/.test(src), false, `${file} no debe hardcodear NODE_ENV === 'test'`);
    }

    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      assert.equal(debeOmitirRateLimit({ ip: '127.0.0.1' }), false);
      assert.equal(debeOmitirRateLimit({ ip: '::1' }), false);
      assert.equal(debeOmitirRateLimit({ ip: '198.51.100.42' }), false);

      process.env.NODE_ENV = 'development';
      assert.equal(debeOmitirRateLimit({ ip: '127.0.0.1' }), true);
      assert.equal(debeOmitirRateLimit({ ip: '::1' }), true);
      assert.equal(debeOmitirRateLimit({ ip: '198.51.100.42' }), false);

      process.env.NODE_ENV = 'test';
      assert.equal(debeOmitirRateLimit({ ip: '198.51.100.42' }), true);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  test('RF-4 (CA-05): DELETE /api/pacientes/:id audita ELIMINACION_PACIENTE sin PII/PHI y sin bloquear ante error de log', async () => {
    const token = firmarTokenTestUser();
    const nombrePII = 'Paciente Auditoría Secreta 032';
    const emailPII = `auditoria.elim.${Date.now()}@local.com`;
    const telefonoPII = '+52 55 8899 7766';

    let pac1Id = null;
    let pac2Id = null;
    try {
      const pac1 = await prisma.paciente.create({
        data: cifrarPaciente({ nombre: nombrePII, email: emailPII, telefono: telefonoPII })
      });
      pac1Id = pac1.id;

      await prisma.cita.create({
        data: {
          pacienteId: pac1.id,
          fechaHora: new Date(Date.now() + 86400000),
          categoria: 'Individual',
          estado_cita: 'CANCELADA'
        }
      });

      const resDel = await fetch(`${baseUrl}/api/pacientes/${pac1.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const dataDel = await resDel.json();
      assert.equal(resDel.status, 200);
      assert.equal(dataDel.success, true);

      const pacRestante = await prisma.paciente.findUnique({ where: { id: pac1.id } });
      assert.equal(pacRestante, null, 'Paciente eliminado no debe existir en BD');

      const logAudit = await prisma.logAuditoriaClinica.findFirst({
        where: {
          usuarioId: testUser.id,
          accion: 'ELIMINACION_PACIENTE',
          recurso: 'Paciente',
          recursoId: pac1.id
        },
        orderBy: { id: 'desc' }
      });
      assert.ok(logAudit, 'Debe registrar evento ELIMINACION_PACIENTE en LogAuditoriaClinica');
      auditIdsToClean.push(logAudit.id);

      assert.deepEqual(JSON.parse(logAudit.detalles), { totalCitas: 1 });
      const logSerializado = JSON.stringify(logAudit);
      assert.equal(logSerializado.includes(nombrePII), false, 'Auditoría no debe filtrar nombre PII');
      assert.equal(logSerializado.includes(emailPII), false, 'Auditoría no debe filtrar email PII');
      assert.equal(logSerializado.includes(telefonoPII), false, 'Auditoría no debe filtrar teléfono PII');

      // Resiliencia: fallo en logAuditoriaClinica.create no debe romper respuesta HTTP 200
      const pac2 = await prisma.paciente.create({
        data: cifrarPaciente({
          nombre: 'Paciente Resiliencia Log 032',
          email: `resiliencia.elim.${Date.now()}@local.com`,
          telefono: '+52 55 1122 3344'
        })
      });
      pac2Id = pac2.id;

      const origCreate = prisma.logAuditoriaClinica.create;
      const origWarn = logger.warn;
      try {
        logger.warn = () => {};
        prisma.logAuditoriaClinica.create = async () => {
          throw new Error('Fallo simulado de bitácora NOM-004');
        };

        const resNoBlock = await fetch(`${baseUrl}/api/pacientes/${pac2.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });
        const dataNoBlock = await resNoBlock.json();
        assert.equal(resNoBlock.status, 200, 'Fallo de auditoría no debe provocar HTTP 500');
        assert.equal(dataNoBlock.success, true);
      } finally {
        prisma.logAuditoriaClinica.create = origCreate;
        logger.warn = origWarn;
      }
    } finally {
      await limpiarPacienteYCitas(pac1Id);
      await limpiarPacienteYCitas(pac2Id);
    }
  });

  test('RF-5 (CA-06): buscarOCrearPacienteParaCita descifra antes de comparar y evita prisma.paciente.update redundante', async () => {
    const emailUnico = `spec032.noupdate.${Date.now()}@local.com`;
    const telefonoUnico = '+52 55 4455 6677';
    const nombreUnico = 'Paciente Sin Update Redundante';

    let pacienteId = null;
    const origUpdate = prisma.paciente.update;
    let updateCalls = 0;

    try {
      const creado = await prisma.paciente.create({
        data: cifrarPaciente({
          nombre: nombreUnico,
          email: emailUnico,
          telefono: telefonoUnico,
          tarifaDefecto: 500
        })
      });
      pacienteId = creado.id;

      prisma.paciente.update = async (...args) => {
        updateCalls += 1;
        return origUpdate.apply(prisma.paciente, args);
      };

      const resultado = await buscarOCrearPacienteParaCita(prisma, {
        nombreLimpio: nombreUnico,
        emailLimpio: emailUnico,
        telefonoLimpio: telefonoUnico,
        enlaceZoomLimpio: '',
        montoValido: null,
        esBloqueo: false,
        esGrupal: false
      });

      assert.equal(updateCalls, 0, 'No debe invocar prisma.paciente.update cuando telefono y email descifrados coinciden');
      assert.equal(resultado.id, creado.id);
      assert.equal(resultado.nombre, nombreUnico);
      assert.equal(resultado.email, emailUnico);
      assert.equal(resultado.telefono, telefonoUnico);

      // Si el teléfono cambia realmente, sí debe actualizar exactamente 1 vez
      const resultadoActualizado = await buscarOCrearPacienteParaCita(prisma, {
        nombreLimpio: nombreUnico,
        emailLimpio: emailUnico,
        telefonoLimpio: '+52 55 9999 0000',
        enlaceZoomLimpio: '',
        montoValido: null,
        esBloqueo: false,
        esGrupal: false
      });
      assert.equal(updateCalls, 1, 'Debe invocar prisma.paciente.update exactamente 1 vez cuando cambia el teléfono');
      assert.equal(resultadoActualizado.telefono, '+52 55 9999 0000');
    } finally {
      prisma.paciente.update = origUpdate;
      await limpiarPacienteYCitas(pacienteId);
    }
  });

  test('RF-5 (CA-07): DELETE /api/agenda/citas/:id?alcance=ESTA_Y_SIGUIENTES con body {} elimina toda la serie futura', async () => {
    const token = firmarTokenTestUser();
    const serieId = `serie-spec032-${Date.now()}`;
    let pacienteId = null;

    try {
      const pac = await prisma.paciente.create({
        data: cifrarPaciente({
          nombre: 'Paciente Serie Spec032',
          email: `serie.spec032.${Date.now()}@local.com`,
          telefono: '+52 55 3344 5566'
        })
      });
      pacienteId = pac.id;

      const baseMs = Date.now() + 86400000;
      const cita1 = await prisma.cita.create({
        data: { pacienteId: pac.id, fechaHora: new Date(baseMs), serieId, categoria: 'Individual' }
      });
      const cita2 = await prisma.cita.create({
        data: { pacienteId: pac.id, fechaHora: new Date(baseMs + 7 * 86400000), serieId, categoria: 'Individual' }
      });
      const cita3 = await prisma.cita.create({
        data: { pacienteId: pac.id, fechaHora: new Date(baseMs + 14 * 86400000), serieId, categoria: 'Individual' }
      });
      createdCitaIds.push(cita1.id, cita2.id, cita3.id);

      const res = await fetch(`${baseUrl}/api/agenda/citas/${cita1.id}?alcance=ESTA_Y_SIGUIENTES`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({})
      });
      const data = await res.json();

      assert.equal(res.status, 200);
      assert.equal(data.success, true);
      assert.equal(data.totalEliminadas, 3, 'Debe eliminar las 3 citas de la serie incluso con body {}');

      const restantes = await prisma.cita.count({
        where: { id: { in: [cita1.id, cita2.id, cita3.id] } }
      });
      assert.equal(restantes, 0, 'Ninguna cita de la serie debe permanecer en BD');
    } finally {
      await limpiarPacienteYCitas(pacienteId);
    }
  });
});
