/**
 * backend/scripts/testMigracionZodV4Spec033.js
 *
 * Suite Integral + Adversaria de la Spec 033 (Tarea T4 — RF-1..RF-5, CA-01..CA-06):
 *   - RF-1 (CA-01): `zod` declarado en `^4.` y resuelto en `>= 4.6.6` (cierre de GHSA-mrhx-c7xc-m3w5).
 *   - RF-2 (CA-02): Cero usos en `backend/src/` de `errorMap`, `required_error`, `invalid_type_error`,
 *                   `.error.errors` o `.string()...email(`.
 *   - RF-2 (CA-03): Todos los esquemas de `validators.js` preservan `.trim()`, rechazo estricto de
 *                   fechas (`undefined`/`null`/`""`), booleanos, `privacyCheck` y mensajes en español.
 *   - RF-3 (CA-04, CA-05): `errorHandler.js` soporta instancias reales `ZodError` v4 (`.issues`) y
 *                          mocks legados (`.errors`), y los 4 endpoints (`POST /api/citas/public`,
 *                          `POST /api/contacto`, `PUT /api/auth/cambiar-password`,
 *                          `PUT /api/configuracion/recordatorios`) preservan HTTP 400 sin `stack`.
 *   - RF-5 (CA-06): Pruebas adversarias XSS, CSV, LFPDPPP y cargas/colecciones sobredimensionadas
 *                   (`ASR = 0%`, sin cuelgues ni agotamiento de memoria).
 *
 * Limpieza obligatoria (§7.6):
 *   Todo registro temporal en Supabase Dev se elimina deterministamente en `finally` / `after`.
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
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = require('../src/index');
const prisma = require('../src/config/db');
const errorHandler = require('../src/middlewares/errorHandler');
const { generarBlindIndex } = require('../src/utils/crypto');
const {
  parseId,
  citaSchema,
  contactoSchema,
  crearCitaAdminSchema,
  editarCitaAdminSchema,
  notaExpedienteSchema,
  cambiarPasswordSchema,
  configRecordatorioSchema
} = require('../src/utils/validators');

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

function esSemverMinimo(versionStr, minMajor, minMinor, minPatch) {
  const match = String(versionStr || '').match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return false;
  const [, maj, min, pat] = match.map(Number);
  if (maj !== minMajor) return maj > minMajor;
  if (min !== minMinor) return min > minMinor;
  return pat >= minPatch;
}

describe('Spec 033 — Migración a Zod v4 (4.6.7+) y Blindaje de Validadores (RF-1..RF-5)', () => {
  let server = null;
  let baseUrl = '';
  let testUser = null;

  const testEmail = `test.spec033.${Date.now()}@psicolau.test`;
  const testPassword = 'ClaveSpec033#Inicial';

  function firmarTokenTestUser() {
    return jwt.sign(
      { id: testUser.id, email: testUser.email, tokenVersion: testUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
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

  test('RF-1 (CA-01): zod declarado en ^4.x y resuelto en runtime/lockfile >= 4.6.6', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(BACKEND_DIR, 'package.json'), 'utf8'));
    assert.match(pkg.dependencies?.zod || '', /^\^4\./, 'package.json debe declarar zod en ^4.x');

    const lock = JSON.parse(fs.readFileSync(path.join(BACKEND_DIR, 'package-lock.json'), 'utf8'));
    const lockVersion = lock.packages?.['node_modules/zod']?.version || '';
    assert.equal(
      esSemverMinimo(lockVersion, 4, 6, 6),
      true,
      `package-lock.json debe resolver zod >= 4.6.6 (actual: ${lockVersion})`
    );

    const runtimeZodPkg = require('zod/package.json');
    assert.equal(
      esSemverMinimo(runtimeZodPkg.version, 4, 6, 6),
      true,
      `zod en node_modules debe ser >= 4.6.6 (actual: ${runtimeZodPkg.version})`
    );
  });

  test('RF-2 (CA-02): backend/src/ tiene 0 usos de APIs removidas/deprecadas de Zod v3', () => {
    const srcFiles = walkJsFiles(path.join(BACKEND_DIR, 'src'));
    assert.ok(srcFiles.length > 0);

    for (const filePath of srcFiles) {
      const rel = path.relative(BACKEND_DIR, filePath);
      const contenido = fs.readFileSync(filePath, 'utf8');

      assert.equal(/\berrorMap\s*:/.test(contenido), false, `errorMap prohibido en ${rel}`);
      assert.equal(/\brequired_error\s*:/.test(contenido), false, `required_error prohibido en ${rel}`);
      assert.equal(/\binvalid_type_error\s*:/.test(contenido), false, `invalid_type_error prohibido en ${rel}`);
      assert.equal(/\.error\.errors\b/.test(contenido), false, `.error.errors prohibido en ${rel}`);
      assert.equal(/(?<!\bz)\.email\s*\(/.test(contenido), false, `Método deprecado .email() sobre z.string() prohibido en ${rel}`);

      if (rel !== path.join('src', 'middlewares', 'errorHandler.js')) {
        assert.equal(/\berr\.errors\b/.test(contenido), false, `err.errors prohibido fuera de errorHandler.js (${rel})`);
      }
    }
  });

  test('RF-2 (CA-03): los 8 validadores preservan .trim(), fechas estrictas, booleanos y mensajes en español', () => {
    // 1. citaSchema
    const resCitaTrim = citaSchema.safeParse({
      nombre: '  Sofía Martínez-López  ',
      telefono: '+52 55 1234 5678',
      email: '  sofia.mtz@ejemplo.com  ',
      fechaHora: '2026-12-20T18:00:00.000Z',
      categoria: 'Terapia Individual',
      privacyCheck: true
    });
    assert.equal(resCitaTrim.success, true);
    assert.equal(resCitaTrim.data.email, 'sofia.mtz@ejemplo.com');
    assert.equal(resCitaTrim.data.nombre, 'Sofía Martínez-López');
    assert.ok(resCitaTrim.data.fechaHora instanceof Date);

    assert.equal(
      citaSchema.safeParse({
        nombre: 'Sofía',
        telefono: '5512345678',
        email: 'sofia@ejemplo.com',
        privacyCheck: true
      }).error.issues[0].message,
      'La fecha y hora son requeridas'
    );
    for (const fechaMala of [null, '', '   ', 'no-fecha', {}, []]) {
      const resBadDate = citaSchema.safeParse({
        nombre: 'Sofía',
        telefono: '5512345678',
        email: 'sofia@ejemplo.com',
        fechaHora: fechaMala,
        privacyCheck: true
      });
      assert.equal(resBadDate.success, false);
      assert.equal(resBadDate.error.issues[0].message, 'Formato de fecha inválido');
    }
    assert.equal(
      citaSchema.safeParse({
        nombre: 'Sofía',
        telefono: '5512345678',
        email: 'sofia@ejemplo.com',
        fechaHora: '2026-12-20T18:00:00.000Z',
        privacyCheck: false
      }).error.issues[0].message,
      'Debes aceptar el Aviso de Privacidad para agendar tu cita'
    );

    // 2. contactoSchema
    const resContTrim = contactoSchema.safeParse({
      nombre: 'Luis Alberto Pérez',
      email: '  luis@ejemplo.com  ',
      mensaje: 'Quisiera agendar consulta de primera vez.',
      privacyCheck: true
    });
    assert.equal(resContTrim.success, true);
    assert.equal(resContTrim.data.email, 'luis@ejemplo.com');
    assert.equal(
      contactoSchema.safeParse({
        nombre: 'Luis Alberto Pérez',
        email: 'invalido@',
        mensaje: 'Quisiera agendar consulta de primera vez.',
        privacyCheck: true
      }).error.issues[0].message,
      'Correo electrónico inválido'
    );
    assert.equal(
      contactoSchema.safeParse({
        nombre: 'Luis Alberto Pérez',
        email: 'luis@ejemplo.com',
        mensaje: 'Quisiera agendar consulta de primera vez.',
        privacyCheck: false
      }).error.issues[0].message,
      'Debes aceptar el Aviso de Privacidad para enviar tu consulta'
    );

    // 3. crearCitaAdminSchema
    assert.equal(
      crearCitaAdminSchema.safeParse({ nombre: 'Paciente Admin' }).error.issues[0].message,
      'La fecha y hora son obligatorias'
    );
    assert.equal(
      crearCitaAdminSchema.safeParse({ nombre: 'Paciente Admin', fechaHora: null }).error.issues[0].message,
      'Formato de fecha y hora inválido'
    );
    const resAdminEmail = crearCitaAdminSchema.safeParse({
      nombre: '[GRUPAL] Resiliencia',
      email: '  grupo@ejemplo.com  ',
      fechaHora: '2026-12-20T18:00:00.000Z'
    });
    assert.equal(resAdminEmail.success, true);
    assert.equal(resAdminEmail.data.email, 'grupo@ejemplo.com');

    // 4. editarCitaAdminSchema
    assert.equal(editarCitaAdminSchema.safeParse({ estado_cita: 'CONFIRMADA' }).success, true);
    assert.equal(
      editarCitaAdminSchema.safeParse({ fechaHora: '' }).error.issues[0].message,
      'Formato de fecha y hora inválido'
    );

    // 5. notaExpedienteSchema
    assert.equal(
      notaExpedienteSchema.safeParse({}).error.issues[0].message,
      'La fecha de sesión es obligatoria'
    );
    assert.equal(
      notaExpedienteSchema.safeParse({ fechaSesion: null }).error.issues[0].message,
      'Formato de fecha inválido'
    );

    // 6. cambiarPasswordSchema
    assert.equal(
      cambiarPasswordSchema.safeParse({
        passwordActual: 'ClaveActual#1',
        passwordNueva: 'ClaveNueva#2',
        confirmarPassword: 'OtraClave#3'
      }).error.issues[0].message,
      'Las contraseñas no coinciden'
    );

    // 7. configRecordatorioSchema (incluye política de cancelación y booleanos estrictos)
    assert.equal(
      configRecordatorioSchema.safeParse({
        tiempoPuntualidadMinutos: 5,
        politicaCancelacion: 12345,
        incluirPuntualidadEmail: true,
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaEmail: true,
        incluirPoliticaWhatsapp: false
      }).error.issues[0].message,
      'La política de cancelación debe ser un texto válido'
    );
    assert.equal(
      configRecordatorioSchema.safeParse({
        tiempoPuntualidadMinutos: 5,
        politicaCancelacion: '',
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaEmail: true,
        incluirPoliticaWhatsapp: false
      }).error.issues[0].message,
      'Debes indicar si se incluye puntualidad en correo'
    );
    assert.equal(
      configRecordatorioSchema.safeParse({
        tiempoPuntualidadMinutos: 5,
        politicaCancelacion: '',
        incluirPuntualidadEmail: 'true',
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaEmail: true,
        incluirPoliticaWhatsapp: false
      }).error.issues[0].message,
      'incluirPuntualidadEmail debe ser booleano'
    );

    // 8. parseId
    assert.equal(parseId('15'), 15);
    assert.equal(parseId('0'), null);
  });

  test('RF-3 (CA-05): errorHandler.js soporta ZodError real de Zod v4 (.issues) y mocks legados (.errors) sin stack', () => {
    const crearMockRes = () => ({
      statusCode: 200,
      body: null,
      headersSent: false,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      }
    });

    // A. Instancia real ZodError v4 (posee .issues y carece de .errors)
    const parseReal = citaSchema.safeParse({
      nombre: 'A',
      telefono: '123',
      email: 'no-valido',
      privacyCheck: false
    });
    assert.equal(parseReal.success, false);
    assert.equal(Array.isArray(parseReal.error.issues), true);
    assert.equal(parseReal.error.errors, undefined, 'En Zod v4 real ZodError no expone .errors');

    const resReal = crearMockRes();
    errorHandler(parseReal.error, {}, resReal, () => {});
    assert.equal(resReal.statusCode, 400);
    assert.equal(resReal.body.success, false);
    assert.equal(typeof resReal.body.message, 'string');
    assert.ok(resReal.body.message.includes('Debes aceptar el Aviso de Privacidad'));
    assert.deepEqual(resReal.body.errors, parseReal.error.issues);
    assert.equal(resReal.body.stack, undefined);

    // B. Objeto mock legado con .errors
    const resMock = crearMockRes();
    const errLegado = {
      name: 'ZodError',
      errors: [{ message: 'Error legado simulado' }],
      stack: 'Error: debe permanecer oculto'
    };
    errorHandler(errLegado, {}, resMock, () => {});
    assert.equal(resMock.statusCode, 400);
    assert.equal(resMock.body.success, false);
    assert.equal(resMock.body.message, 'Error legado simulado');
    assert.deepEqual(resMock.body.errors, errLegado.errors);
    assert.equal(resMock.body.stack, undefined);
  });

  test('RF-3 (CA-04): los 4 endpoints HTTP devuelven HTTP 400 sanitizado sin stack ante payloads inválidos', async () => {
    const token = firmarTokenTestUser();
    const emailNoPersistido = `spec033.rechazado.${Date.now()}@local.com`;

    // 1. POST /api/citas/public
    const resCita = await fetch(`${baseUrl}/api/citas/public`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre: 'A',
        telefono: 'abc',
        email: emailNoPersistido,
        fechaHora: 'fecha-invalida',
        privacyCheck: false
      })
    });
    const dataCita = await resCita.json();
    assert.equal(resCita.status, 400);
    assert.equal(dataCita.success, false);
    assert.equal(typeof dataCita.message, 'string');
    assert.equal(Array.isArray(dataCita.errors), true);
    assert.ok(dataCita.errors.length >= 1);
    assert.equal(dataCita.stack, undefined);

    const pacienteFantasma = await prisma.paciente.findFirst({
      where: { emailHash: generarBlindIndex(emailNoPersistido) }
    });
    assert.equal(pacienteFantasma, null, 'POST /api/citas/public rechazado no debe crear paciente');

    // 2. POST /api/contacto
    const resContacto = await fetch(`${baseUrl}/api/contacto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre: 'A',
        email: 'invalido',
        mensaje: 'Hi',
        privacyCheck: false
      })
    });
    const dataContacto = await resContacto.json();
    assert.equal(resContacto.status, 400);
    assert.equal(dataContacto.success, false);
    assert.equal(typeof dataContacto.message, 'string');
    assert.equal(Array.isArray(dataContacto.errors), true);
    assert.ok(dataContacto.errors.length >= 1);
    assert.equal(dataContacto.stack, undefined);

    // 3. PUT /api/auth/cambiar-password
    const resPass = await fetch(`${baseUrl}/api/auth/cambiar-password`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        passwordActual: testPassword,
        passwordNueva: '123',
        confirmarPassword: '123'
      })
    });
    const dataPass = await resPass.json();
    assert.equal(resPass.status, 400);
    assert.equal(dataPass.success, false);
    assert.ok(dataPass.message.includes('al menos 8 caracteres'));
    assert.equal(dataPass.stack, undefined);

    // 4. PUT /api/configuracion/recordatorios
    const resConfig = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        tiempoPuntualidadMinutos: [5],
        politicaCancelacion: 'Política válida',
        incluirPuntualidadEmail: 'true',
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaEmail: true,
        incluirPoliticaWhatsapp: false
      })
    });
    const dataConfig = await resConfig.json();
    assert.equal(resConfig.status, 400);
    assert.equal(dataConfig.success, false);
    assert.equal(typeof dataConfig.message, 'string');
    assert.equal(Array.isArray(dataConfig.errors), true);
    assert.ok(dataConfig.errors.length >= 1);
    assert.equal(dataConfig.stack, undefined);
  });

  test('RF-5 (CA-06): pruebas adversarias XSS, CSV, LFPDPPP y cargas sobredimensionadas (ASR = 0%)', () => {
    const inicio = Date.now();
    const stringGigante = 'A'.repeat(25000);
    const arrayMasivo = new Array(5000).fill('x');
    const objetoMasivo = Object.fromEntries(arrayMasivo.map((v, i) => [`campo_${i}`, v]));

    const payloadsXSS = [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '<iframe src="https://evil.test"></iframe>'
    ];
    const payloadsCSV = [
      '=CMD|"/C calc"!A0',
      '@SUM(1+1)*cmd',
      '+1+1',
      '-SUM(A1)'
    ];
    const payloadsNombre = [
      ...payloadsXSS,
      ...payloadsCSV,
      'https://phishing.test/login',
      stringGigante
    ];
    const payloadsMensaje = [
      ...payloadsXSS,
      'Visita http://a.com, www.b.com y https://c.com ahora mismo.',
      stringGigante
    ];

    for (const payload of payloadsNombre) {
      assert.equal(
        citaSchema.safeParse({
          nombre: payload,
          telefono: '+52 55 1234 5678',
          email: 'prueba@ejemplo.com',
          fechaHora: '2026-12-20T18:00:00.000Z',
          privacyCheck: true
        }).success,
        false,
        `citaSchema debe rechazar payload adversario en nombre: ${payload.slice(0, 30)}`
      );

      assert.equal(
        contactoSchema.safeParse({
          nombre: payload,
          email: 'prueba@ejemplo.com',
          mensaje: 'Consulta de prueba válida.',
          privacyCheck: true
        }).success,
        false,
        `contactoSchema debe rechazar payload adversario en nombre: ${payload.slice(0, 30)}`
      );

      assert.equal(
        crearCitaAdminSchema.safeParse({
          nombre: payload,
          fechaHora: '2026-12-20T18:00:00.000Z'
        }).success,
        false,
        `crearCitaAdminSchema debe rechazar payload adversario en nombre: ${payload.slice(0, 30)}`
      );
    }

    for (const payload of payloadsMensaje) {
      assert.equal(
        contactoSchema.safeParse({
          nombre: 'Consultante Válida',
          email: 'prueba@ejemplo.com',
          mensaje: payload,
          privacyCheck: true
        }).success,
        false,
        `contactoSchema debe rechazar payload adversario en mensaje: ${payload.slice(0, 30)}`
      );
    }

    for (const payloadPolitica of [...payloadsXSS, ...payloadsCSV, 'onload=alert(1)', stringGigante]) {
      assert.equal(
        configRecordatorioSchema.safeParse({
          tiempoPuntualidadMinutos: 5,
          politicaCancelacion: payloadPolitica,
          incluirPuntualidadEmail: true,
          incluirPuntualidadWhatsapp: true,
          incluirPoliticaEmail: true,
          incluirPoliticaWhatsapp: false
        }).success,
        false,
        `configRecordatorioSchema debe rechazar politica adversaria: ${payloadPolitica.slice(0, 30)}`
      );
    }

    for (const checkInvalido of [undefined, false, 'true', 1, null]) {
      assert.equal(
        citaSchema.safeParse({
          nombre: 'Consultante Válida',
          telefono: '+52 55 1234 5678',
          email: 'prueba@ejemplo.com',
          fechaHora: '2026-12-20T18:00:00.000Z',
          privacyCheck: checkInvalido
        }).success,
        false
      );
      assert.equal(
        contactoSchema.safeParse({
          nombre: 'Consultante Válida',
          email: 'prueba@ejemplo.com',
          mensaje: 'Consulta legítima.',
          privacyCheck: checkInvalido
        }).success,
        false
      );
    }

    // Colecciones/cargas sobredimensionadas (mitigación GHSA-mrhx-c7xc-m3w5)
    assert.equal(
      citaSchema.safeParse({
        nombre: arrayMasivo,
        telefono: arrayMasivo,
        email: 'prueba@ejemplo.com',
        fechaHora: arrayMasivo,
        privacyCheck: true,
        ...objetoMasivo
      }).success,
      false
    );

    assert.equal(
      configRecordatorioSchema.safeParse({
        tiempoPuntualidadMinutos: arrayMasivo,
        politicaCancelacion: arrayMasivo,
        incluirPuntualidadEmail: arrayMasivo,
        incluirPuntualidadWhatsapp: objetoMasivo,
        incluirPoliticaEmail: true,
        incluirPoliticaWhatsapp: false
      }).success,
      false
    );

    assert.equal(
      configRecordatorioSchema.safeParse({
        tiempoPuntualidadMinutos: 5,
        politicaCancelacion: stringGigante,
        incluirPuntualidadEmail: true,
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaEmail: true,
        incluirPoliticaWhatsapp: false
      }).success,
      false
    );

    assert.equal(
      notaExpedienteSchema.safeParse({
        fechaSesion: '2026-12-20T18:00:00.000Z',
        estadoActual: stringGigante,
        intervenciones: arrayMasivo
      }).success,
      false
    );

    const duracionMs = Date.now() - inicio;
    assert.ok(duracionMs < 2000, `Validación de cargas sobredimensionadas debe ser rápida (actual: ${duracionMs}ms)`);
  });
});
