/**
 * backend/scripts/testAuditoriaYRevocacionJwtSpec028.js
 *
 * Suite TDD (Spec 028 - Tarea T2):
 * - RF-1: Revocación real de JWT mediante Usuario.tokenVersion + POST /api/auth/logout + PUT /api/auth/cambiar-password.
 * - RF-2: Bitácora clínica inmutable NOM-004 (auditLogger.js / LogAuditoriaClinica) asíncrona,
 *         no bloqueante y estrictamente libre de PII/PHI.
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
const http = require('http');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = require('../src/index');
const prisma = require('../src/config/db');
const logger = require('../src/utils/logger');
const { cifrar } = require('../src/utils/crypto');
const {
  registrarAuditoria,
  sanitizarDetallesAuditoria
} = require('../src/utils/auditLogger');

describe('Spec 028 - T2: Revocación real de JWT (RF-1) y Bitácora NOM-004 sin PII/PHI (RF-2)', () => {
  let server = null;
  let baseUrl = '';
  let testUser = null;
  let testPaciente = null;
  const createdNotaIds = [];
  const auditIdsToClean = [];
  const testStartTime = new Date();

  const testEmail = `test.spec028.t2.${Date.now()}@psicolau.test`;
  const testPasswordInicial = 'ClaveInicialSpec028!';
  const testPasswordNueva = 'ClaveActualizadaSpec028!';

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;

    const passwordHash = await bcrypt.hash(testPasswordInicial, 10);
    testUser = await prisma.usuario.create({
      data: {
        email: testEmail,
        password_hash: passwordHash
      }
    });

    testPaciente = await prisma.paciente.create({
      data: {
        nombre: cifrar('Paciente Confidencial Spec028'),
        telefono: cifrar('+52 55 9876 5432'),
        email: cifrar(`paciente.spec028.${Date.now()}@privado.test`)
      }
    });
  });

  after(async () => {
    try {
      if (createdNotaIds.length > 0) {
        await prisma.expediente.deleteMany({
          where: { id: { in: createdNotaIds } }
        }).catch(() => {});
      }
      if (testPaciente && testPaciente.id) {
        await prisma.expediente.deleteMany({
          where: { pacienteId: testPaciente.id }
        }).catch(() => {});
        await prisma.paciente.delete({
          where: { id: testPaciente.id }
        }).catch(() => {});
      }
      if (auditIdsToClean.length > 0) {
        await prisma.logAuditoriaClinica.deleteMany({
          where: { id: { in: auditIdsToClean } }
        }).catch(() => {});
      }
      if (testUser && testUser.id) {
        await prisma.logAuditoriaClinica.deleteMany({
          where: { usuarioId: testUser.id }
        }).catch(() => {});
        await prisma.usuario.delete({
          where: { id: testUser.id }
        }).catch(() => {});
      }
      await prisma.logAuditoriaClinica.deleteMany({
        where: {
          creadoEn: { gte: testStartTime },
          accion: { in: ['LOGIN_FALLIDO', 'UNIT_TEST_RESILIENCE'] },
          usuarioId: null
        }
      }).catch(() => {});
    } finally {
      await prisma.$disconnect();
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
    }
  });

  // --------------------------------------------------------------------------
  // 1. Pruebas unitarias de auditLogger.js
  // --------------------------------------------------------------------------
  test('RF-2: sanitizarDetallesAuditoria aplica lista blanca estricta, descarta PII/PHI y acota JSON <= 500 chars', () => {
    assert.equal(sanitizarDetallesAuditoria(null), null);
    assert.equal(sanitizarDetallesAuditoria(undefined), null);
    assert.equal(sanitizarDetallesAuditoria('texto plano'), null);
    assert.equal(sanitizarDetallesAuditoria([]), null);

    // Solo claves sensibles -> debe devolver null
    const soloSensibles = sanitizarDetallesAuditoria({
      nombre: 'Ana Paciente',
      email: 'paciente@correo.com',
      telefono: '5512345678',
      password: 'secret',
      token: 'jwt-123',
      notas: 'Observación privada',
      estadoActual: 'Ansiedad severa',
      insightPaciente: 'Insight íntimo',
      eventoPrincipal: 'Evento traumático',
      intervenciones: 'TCC',
      formulacionClinica: 'Formulación',
      tareasAsignadas: 'Tarea',
      pendientesProximaSesion: 'Pendiente',
      resumenBreve: 'Resumen confidencial'
    });
    assert.equal(soloSensibles, null);

    // Mezcla de claves seguras y sensibles -> conserva solo seguras
    const mezcla = sanitizarDetallesAuditoria({
      total: 4,
      totalNotas: 2,
      alcance: 'ESTA_Y_SIGUIENTES',
      camposActualizados: ['estadoActual', 'resumenBreve', 'evil<script>', 'correo@evil.com'],
      motivo: 'password_invalido',
      tiempoPuntualidadMinutos: 10,
      incluirPuntualidadEmail: true,
      incluirPuntualidadWhatsapp: false,
      incluirPoliticaEmail: true,
      incluirPoliticaWhatsapp: true,
      nombre: 'No debe aparecer',
      email: 'no@debe.aparecer',
      resumenBreve: 'Texto clínico que jamás debe guardarse'
    });

    assert.ok(typeof mezcla === 'string');
    assert.ok(mezcla.length <= 500);
    const parsed = JSON.parse(mezcla);
    assert.equal(parsed.total, 4);
    assert.equal(parsed.totalNotas, 2);
    assert.equal(parsed.alcance, 'ESTA_Y_SIGUIENTES');
    assert.deepEqual(parsed.camposActualizados, ['estadoActual', 'resumenBreve']);
    assert.equal(parsed.motivo, 'password_invalido');
    assert.equal(parsed.tiempoPuntualidadMinutos, 10);
    assert.equal(parsed.incluirPuntualidadEmail, true);
    assert.equal(parsed.incluirPuntualidadWhatsapp, false);
    assert.equal(parsed.incluirPoliticaEmail, true);
    assert.equal(parsed.incluirPoliticaWhatsapp, true);
    assert.equal('nombre' in parsed, false);
    assert.equal('email' in parsed, false);
    assert.equal('resumenBreve' in parsed, false);
    assert.equal(mezcla.includes('No debe aparecer'), false);
    assert.equal(mezcla.includes('Texto clínico'), false);

    // Límite estricto de 500 chars con payload largo
    const largo = sanitizarDetallesAuditoria({
      motivo: 'motivo_largo_'.repeat(80),
      camposActualizados: Array.from({ length: 30 }, (_, i) => `campoValido_${i}_${'x'.repeat(30)}`)
    });
    assert.ok(typeof largo === 'string');
    assert.ok(largo.length <= 500, `Longitud excedida: ${largo.length}`);
    assert.doesNotThrow(() => JSON.parse(largo), 'El JSON acotado debe seguir siendo JSON válido');
  });

  test('RF-2: registrarAuditoria trunca ip/userAgent y no rompe si falla prisma.logAuditoriaClinica.create', async () => {
    const originalCreate = prisma.logAuditoriaClinica.create;
    const originalWarn = logger.warn;
    const warnings = [];
    let capturedData = null;

    try {
      logger.warn = (...args) => warnings.push(args.join(' '));
      prisma.logAuditoriaClinica.create = async ({ data }) => {
        capturedData = data;
        return { id: 999999, ...data };
      };

      const fakeReq = {
        ip: '2001:0db8:85a3:0000:0000:8a2e:0370:7334:' + 'x'.repeat(50),
        headers: { 'user-agent': 'Mozilla/5.0 ' + 'A'.repeat(300) }
      };

      await registrarAuditoria({
        usuarioId: testUser.id,
        accion: 'UNIT_TEST_TRUNC',
        recurso: 'Usuario',
        recursoId: testUser.id,
        req: fakeReq,
        detalles: { total: 1, email: 'secreto@test.com' }
      });

      assert.ok(capturedData);
      assert.ok(capturedData.ip.length <= 64);
      assert.ok(capturedData.userAgent.length <= 250);
      assert.equal(capturedData.detalles, '{"total":1}');

      // Simular fallo de persistencia -> no debe lanzar ni propagar error
      prisma.logAuditoriaClinica.create = async () => {
        throw new Error('Simulated audit DB write failure');
      };

      const resFallo = await registrarAuditoria({
        usuarioId: null,
        accion: 'UNIT_TEST_RESILIENCE',
        recurso: 'Usuario',
        req: fakeReq
      });

      assert.equal(resFallo, null);
      assert.ok(warnings.length >= 1, 'Debe registrar logger.warn cuando falla la escritura de auditoría');
    } finally {
      prisma.logAuditoriaClinica.create = originalCreate;
      logger.warn = originalWarn;
    }
  });

  // --------------------------------------------------------------------------
  // 2. Pruebas de middleware authMiddleware.js (tokenVersion y fallos BD)
  // --------------------------------------------------------------------------
  test('RF-1: authMiddleware rechaza JWT sin tokenVersion, usuario inexistente y propaga errores de BD a HTTP 503', async () => {
    // JWT legado sin tokenVersion
    const tokenSinVersion = jwt.sign(
      { id: testUser.id, email: testUser.email },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const resSinVersion = await fetch(`${baseUrl}/api/pacientes`, {
      headers: { Authorization: `Bearer ${tokenSinVersion}` }
    });
    assert.strictEqual(resSinVersion.status, 401);

    // JWT con usuario inexistente
    const tokenUsuarioInexistente = jwt.sign(
      { id: 99999999, email: 'fantasma@psicolau.test', tokenVersion: 1 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const resUsuarioInexistente = await fetch(`${baseUrl}/api/pacientes`, {
      headers: { Authorization: `Bearer ${tokenUsuarioInexistente}` }
    });
    assert.strictEqual(resUsuarioInexistente.status, 401);

    // Error inesperado de BD en verificarToken -> debe pasar a errorHandler (HTTP 503) sin bypass
    const tokenValido = jwt.sign(
      { id: testUser.id, email: testUser.email, tokenVersion: testUser.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const originalFindUnique = prisma.usuario.findUnique;
    try {
      prisma.usuario.findUnique = async () => {
        const err = new Error("P1001: Can't reach database server");
        err.code = 'P1001';
        throw err;
      };
      const resDbError = await fetch(`${baseUrl}/api/pacientes`, {
        headers: { Authorization: `Bearer ${tokenValido}` }
      });
      assert.strictEqual(resDbError.status, 503);
    } finally {
      prisma.usuario.findUnique = originalFindUnique;
    }
  });

  // --------------------------------------------------------------------------
  // 3. Flujo completo Login -> Logout -> Revocación 401 -> Cambio Password -> Auditoría
  // --------------------------------------------------------------------------
  test('RF-1 & RF-2: login, login fallido, logout y cambiar-password revocan tokens previos y auditan sin PII', async () => {
    // A. Login fallido: usuario no encontrado
    const resNoUser = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `inexistente.${Date.now()}@psicolau.test`,
        password: 'CualquierPassword123'
      })
    });
    assert.strictEqual(resNoUser.status, 401);

    const logNoUser = await prisma.logAuditoriaClinica.findFirst({
      where: {
        accion: 'LOGIN_FALLIDO',
        creadoEn: { gte: testStartTime },
        usuarioId: null
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logNoUser, 'Debe existir log LOGIN_FALLIDO para usuario_no_encontrado');
    auditIdsToClean.push(logNoUser.id);
    assert.equal(logNoUser.recurso, 'Usuario');
    assert.ok(logNoUser.detalles && logNoUser.detalles.includes('usuario_no_encontrado'));
    assert.equal(logNoUser.detalles.includes('inexistente.'), false);
    assert.equal(logNoUser.detalles.includes('CualquierPassword123'), false);

    // B. Login fallido: password inválido
    const resBadPass = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: 'PasswordIncorrecto999'
      })
    });
    assert.strictEqual(resBadPass.status, 401);

    const logBadPass = await prisma.logAuditoriaClinica.findFirst({
      where: {
        accion: 'LOGIN_FALLIDO',
        usuarioId: testUser.id
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logBadPass, 'Debe existir log LOGIN_FALLIDO para password_invalido');
    auditIdsToClean.push(logBadPass.id);
    assert.ok(logBadPass.detalles && logBadPass.detalles.includes('password_invalido'));
    assert.equal(logBadPass.detalles.includes(testEmail), false);
    assert.equal(logBadPass.detalles.includes('PasswordIncorrecto999'), false);

    // C. Login exitoso
    const resLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'PsicoLauTestAgent/1.0' },
      body: JSON.stringify({
        email: testEmail,
        password: testPasswordInicial
      })
    });
    assert.strictEqual(resLogin.status, 200);
    const dataLogin = await resLogin.json();
    assert.strictEqual(dataLogin.success, true);
    const token1 = dataLogin.token;
    const decoded1 = jwt.verify(token1, process.env.JWT_SECRET);
    assert.strictEqual(decoded1.tokenVersion, 1);

    const logLoginOk = await prisma.logAuditoriaClinica.findFirst({
      where: {
        accion: 'LOGIN_EXITOSO',
        usuarioId: testUser.id
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logLoginOk, 'Debe registrar LOGIN_EXITOSO');
    auditIdsToClean.push(logLoginOk.id);
    assert.equal(logLoginOk.recurso, 'Usuario');
    assert.equal(logLoginOk.recursoId, testUser.id);
    assert.equal(logLoginOk.userAgent, 'PsicoLauTestAgent/1.0');

    // D. POST /api/auth/logout sin token -> 401
    const resLogoutNoAuth = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' });
    assert.strictEqual(resLogoutNoAuth.status, 401);

    // E. POST /api/auth/logout con token1 -> 200 y revocación inmediata
    const resLogout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` }
    });
    assert.strictEqual(resLogout.status, 200);
    const dataLogout = await resLogout.json();
    assert.deepStrictEqual(dataLogout, {
      success: true,
      message: 'Sesión cerrada y tokens revocados correctamente'
    });

    const userPostLogout = await prisma.usuario.findUnique({ where: { id: testUser.id } });
    assert.strictEqual(userPostLogout.tokenVersion, 2);

    const logLogout = await prisma.logAuditoriaClinica.findFirst({
      where: {
        accion: 'LOGOUT',
        usuarioId: testUser.id
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logLogout, 'Debe registrar LOGOUT');
    auditIdsToClean.push(logLogout.id);

    // token1 debe quedar inmediatamente revocado (HTTP 401)
    const resConTokenRevocado = await fetch(`${baseUrl}/api/pacientes`, {
      headers: { Authorization: `Bearer ${token1}` }
    });
    assert.strictEqual(resConTokenRevocado.status, 401);

    const resReLogout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` }
    });
    assert.strictEqual(resReLogout.status, 401);

    // F. Re-login -> token2 (tokenVersion = 2), luego cambiar-password -> token3 (tokenVersion = 3)
    const resLogin2 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: testPasswordInicial })
    });
    const { token: token2 } = await resLogin2.json();
    assert.strictEqual(jwt.verify(token2, process.env.JWT_SECRET).tokenVersion, 2);

    const resChange = await fetch(`${baseUrl}/api/auth/cambiar-password`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token2}`
      },
      body: JSON.stringify({
        passwordActual: testPasswordInicial,
        passwordNueva: testPasswordNueva,
        confirmarPassword: testPasswordNueva
      })
    });
    assert.strictEqual(resChange.status, 200);
    const dataChange = await resChange.json();
    assert.strictEqual(dataChange.success, true);
    const token3 = dataChange.token;
    assert.strictEqual(jwt.verify(token3, process.env.JWT_SECRET).tokenVersion, 3);

    const logCambioPass = await prisma.logAuditoriaClinica.findFirst({
      where: {
        accion: 'CAMBIO_PASSWORD',
        usuarioId: testUser.id
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logCambioPass, 'Debe registrar CAMBIO_PASSWORD');
    auditIdsToClean.push(logCambioPass.id);
    assert.equal(logCambioPass.detalles || '', '');

    // token2 queda revocado con 401; token3 sigue vigente con 200
    const resToken2PostCambio = await fetch(`${baseUrl}/api/pacientes`, {
      headers: { Authorization: `Bearer ${token2}` }
    });
    assert.strictEqual(resToken2PostCambio.status, 401);

    const resToken3PostCambio = await fetch(`${baseUrl}/api/pacientes`, {
      headers: { Authorization: `Bearer ${token3}` }
    });
    assert.strictEqual(resToken3PostCambio.status, 200);
  });

  // --------------------------------------------------------------------------
  // 4. Auditoría NOM-004 en expedienteController.js sin PII/PHI ni bloqueo
  // --------------------------------------------------------------------------
  test('RF-2: expedienteController registra LECTURA, CREACION, MODIFICACION y ELIMINACION sin PII/PHI ni bloqueo ante error', async () => {
    const userActual = await prisma.usuario.findUnique({ where: { id: testUser.id } });
    const tokenVigente = jwt.sign(
      { id: userActual.id, email: userActual.email, tokenVersion: userActual.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenVigente}`
    };

    const textoClinicoPrivado = 'SECRETO_CLINICO_ANSIEDAD_SEVERE_XYZ';

    // 1. CREACION_NOTA
    const resCrear = await fetch(`${baseUrl}/api/pacientes/${testPaciente.id}/expediente`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fechaSesion: '2026-10-15T17:00:00.000Z',
        estadoActual: textoClinicoPrivado,
        resumenBreve: 'Resumen privado confidencial ABC'
      })
    });
    assert.strictEqual(resCrear.status, 201);
    const dataCrear = await resCrear.json();
    const notaId = dataCrear.data.id;
    createdNotaIds.push(notaId);

    const logCrear = await prisma.logAuditoriaClinica.findFirst({
      where: {
        usuarioId: testUser.id,
        accion: 'CREACION_NOTA',
        recurso: 'Expediente',
        recursoId: notaId
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logCrear, 'Debe registrar CREACION_NOTA');
    auditIdsToClean.push(logCrear.id);
    assert.equal(JSON.stringify(logCrear).includes(textoClinicoPrivado), false);
    assert.equal(JSON.stringify(logCrear).includes('Paciente Confidencial'), false);

    // 2. LECTURA_EXPEDIENTE
    const resLeer = await fetch(`${baseUrl}/api/pacientes/${testPaciente.id}/expediente`, {
      headers
    });
    assert.strictEqual(resLeer.status, 200);

    const logLeer = await prisma.logAuditoriaClinica.findFirst({
      where: {
        usuarioId: testUser.id,
        accion: 'LECTURA_EXPEDIENTE',
        recurso: 'Paciente',
        recursoId: testPaciente.id
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logLeer, 'Debe registrar LECTURA_EXPEDIENTE');
    auditIdsToClean.push(logLeer.id);
    assert.deepStrictEqual(JSON.parse(logLeer.detalles), { totalNotas: 1 });
    assert.equal(JSON.stringify(logLeer).includes('Paciente Confidencial'), false);

    // 3. MODIFICACION_NOTA
    const resEditar = await fetch(`${baseUrl}/api/expediente/${notaId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        fechaSesion: '2026-10-15T17:00:00.000Z',
        estadoActual: 'SECRETO_EDITADO_999',
        intervenciones: 'SECRETO_INTERVENCION_999'
      })
    });
    assert.strictEqual(resEditar.status, 200);

    const logEditar = await prisma.logAuditoriaClinica.findFirst({
      where: {
        usuarioId: testUser.id,
        accion: 'MODIFICACION_NOTA',
        recurso: 'Expediente',
        recursoId: notaId
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logEditar, 'Debe registrar MODIFICACION_NOTA');
    auditIdsToClean.push(logEditar.id);
    const detallesEditar = JSON.parse(logEditar.detalles);
    assert.ok(Array.isArray(detallesEditar.camposActualizados));
    assert.ok(detallesEditar.camposActualizados.includes('estadoActual'));
    assert.ok(detallesEditar.camposActualizados.includes('intervenciones'));
    assert.equal(JSON.stringify(logEditar).includes('SECRETO_EDITADO_999'), false);
    assert.equal(JSON.stringify(logEditar).includes('SECRETO_INTERVENCION_999'), false);

    // 4. Lectura de expediente no debe fallar si falla la escritura de auditoría
    const originalCreate = prisma.logAuditoriaClinica.create;
    const originalWarn = logger.warn;
    try {
      logger.warn = () => {};
      prisma.logAuditoriaClinica.create = async () => {
        throw new Error('Audit DB outage simulation');
      };
      const resSinBloqueo = await fetch(`${baseUrl}/api/pacientes/${testPaciente.id}/expediente`, {
        headers
      });
      assert.strictEqual(resSinBloqueo.status, 200, 'Fallo al auditar nunca debe devolver 500');
    } finally {
      prisma.logAuditoriaClinica.create = originalCreate;
      logger.warn = originalWarn;
    }

    // 5. ELIMINACION_NOTA
    const resEliminar = await fetch(`${baseUrl}/api/expediente/${notaId}`, {
      method: 'DELETE',
      headers
    });
    assert.strictEqual(resEliminar.status, 200);

    const logEliminar = await prisma.logAuditoriaClinica.findFirst({
      where: {
        usuarioId: testUser.id,
        accion: 'ELIMINACION_NOTA',
        recurso: 'Expediente',
        recursoId: notaId
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logEliminar, 'Debe registrar ELIMINACION_NOTA');
    auditIdsToClean.push(logEliminar.id);
  });
});
