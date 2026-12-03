/**
 * backend/scripts/testSeguridadClinicaSpec028.js
 *
 * Suite Integral + Adversaria de la Spec 028 (Tarea T6 — RF-1..RF-5):
 *   - RF-1: Revocación real de JWT con `Usuario.tokenVersion` (login, POST /api/auth/logout,
 *           PUT /api/auth/cambiar-password) + disparo best-effort en cliente
 *           (idleTimer.js, panel/js/agenda/index.js, panel/js/app.js).
 *   - RF-2: Bitácora clínica inmutable NOM-004 (`auditLogger.js` / `LogAuditoriaClinica`),
 *           cero PII/PHI (ASR = 0%), resiliencia ante fallo de BD y ausencia de UI visor en `/panel`.
 *   - RF-3: Cifrado transparente AES-256-GCM de `Cita.notas` (`cifrarCita`/`descifrarCita`,
 *           `{ strict: false }` con texto plano legado), `agendaController` (`notas` cifrada y
 *           `categoria` solo estructural), `migrarNotasCitasSpec028.js --dry-run` (con `{ timeout: 60000 }`),
 *           único `#nc_notas` en `modal-nueva-cita.html` y coherencia en memoria de
 *           `citaNotes.js`, `submitHandler.js`, `auditoria.js`, `citaState.js` (incluyendo `(Sesión X/N)`),
 *           `appointmentCard.js` y `app.js`.
 *   - RF-4: Políticas de recordatorios (`GET`/`PUT /api/configuracion/recordatorios`),
 *           pruebas adversarias XSS/HTML/fórmulas/tipos inválidos (HTTP 400, ASR = 0%),
 *           `emailService.js` (`construirBloquePoliticasEmail` + `escapeHtml`),
 *           `panel/js/whatsapp.js` (`enviarWhatsAppRecordatorio` en `node:vm`) y
 *           `#modalConfigRecordatorios` / `recordatoriosConfig.js` (sin cron ni `innerHTML`).
 *   - RF-5: DDL Zero Data Loss (`spec028_ddl_zero_data_loss.sql`: idempotencia, cero DROP/TRUNCATE,
 *           3 índices de auditoría y RLS) y cache-busting dinámico extraído de `scripts/testCacheBusting.js`.
 *
 * Limpieza obligatoria (§7.6):
 *   Todo registro temporal insertado en Supabase Dev se elimina en `after`/`finally`
 *   y `ConfiguracionRecordatorio` se restaura exactamente a su estado previo.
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
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = require('../src/index');
const prisma = require('../src/config/db');
const logger = require('../src/utils/logger');
const cryptoUtils = require('../src/utils/crypto');
const agendaHelpers = require('../src/utils/agendaHelpers');
const emailService = require('../src/services/emailService');
const {
  registrarAuditoria,
  sanitizarDetallesAuditoria
} = require('../src/utils/auditLogger');

const ROOT_DIR = path.resolve(__dirname, '../..');

function leerArchivo(rutaRelativa) {
  return fs.readFileSync(path.join(ROOT_DIR, rutaRelativa), 'utf8');
}

function walkFiles(dir, predicate, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'vendor') continue;
      walkFiles(fullPath, predicate, acc);
    } else if (entry.isFile() && predicate(fullPath)) {
      acc.push(fullPath);
    }
  }
  return acc;
}

async function withGlobalOverrides(overrides, fn) {
  const backup = new Map();
  for (const key of Object.keys(overrides)) {
    backup.set(key, {
      existed: Object.prototype.hasOwnProperty.call(globalThis, key),
      value: globalThis[key]
    });
    globalThis[key] = overrides[key];
  }

  try {
    return await fn();
  } finally {
    for (const [key, state] of backup.entries()) {
      if (state.existed) {
        globalThis[key] = state.value;
      } else {
        delete globalThis[key];
      }
    }
  }
}

function crearStorageMock(inicial = {}) {
  const store = new Map(Object.entries(inicial).map(([k, v]) => [k, String(v)]));
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    }
  };
}

function crearElementMock(tagName = 'div', id = '') {
  const listeners = new Map();
  const children = [];
  const clases = new Set();
  const el = {
    tagName: tagName.toUpperCase(),
    id,
    value: '',
    checked: false,
    disabled: false,
    readOnly: false,
    innerHTML: '',
    innerText: '',
    textContent: '',
    href: '',
    target: '',
    rel: '',
    placeholder: '',
    title: '',
    dataset: {},
    style: {},
    children,
    childNodes: children,
    parentNode: null,
    className: '',
    classList: {
      add(...items) {
        for (const item of items) {
          if (item) clases.add(item);
        }
        el.className = [...clases].join(' ');
      },
      remove(...items) {
        for (const item of items) {
          clases.delete(item);
        }
        el.className = [...clases].join(' ');
      },
      toggle(cls, force) {
        if (force === true) clases.add(cls);
        else if (force === false) clases.delete(cls);
        else if (clases.has(cls)) clases.delete(cls);
        else clases.add(cls);
        el.className = [...clases].join(' ');
        return clases.has(cls);
      },
      contains(cls) {
        return clases.has(cls);
      }
    },
    setAttribute(k, v) {
      el[k] = String(v);
    },
    getAttribute(k) {
      return el[k] ?? null;
    },
    appendChild(child) {
      if (child && typeof child === 'object') {
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) children.splice(idx, 1);
      if (child && typeof child === 'object') child.parentNode = null;
      return child;
    },
    contains(target) {
      return children.includes(target);
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    dispatchEvent(eventObj) {
      const ev = eventObj || { type: '' };
      const arr = listeners.get(ev.type) || [];
      return arr.map((fn) => fn(ev));
    },
    click() {
      const arr = listeners.get('click') || [];
      return arr.map((fn) => fn({ type: 'click', target: el, preventDefault() {}, stopPropagation() {} }));
    },
    focus() {},
    querySelector(selector) {
      if (selector === 'button[type="submit"]') {
        return {
          disabled: false,
          innerHTML: ''
        };
      }
      return null;
    }
  };
  return el;
}

function crearDomMock(ids = {}, readyState = 'complete') {
  const elements = new Map();
  const docListeners = new Map();
  const body = crearElementMock('body', '');

  for (const [id, spec] of Object.entries(ids)) {
    const tag = typeof spec === 'string' ? spec : (spec?.tagName || 'div');
    const el = crearElementMock(tag, id);
    if (spec && typeof spec === 'object') {
      Object.assign(el, spec);
    }
    elements.set(id, el);
  }

  return {
    readyState,
    body,
    elements,
    getElementById(id) {
      return elements.get(id) || null;
    },
    createElement(tag) {
      return crearElementMock(tag, '');
    },
    querySelectorAll() {
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = docListeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    async trigger(type, eventObj = {}) {
      const arr = docListeners.get(type) || [];
      for (const fn of arr) {
        await fn(eventObj);
      }
    }
  };
}

describe('Spec 028 — Suite Integral + Adversaria de Seguridad Clínica y Recordatorios (RF-1..RF-5)', () => {
  let server = null;
  let baseUrl = '';
  let testUser = null;
  let testPaciente = null;
  let estadoInicialConfig = null;

  const testStartTime = new Date();
  const createdPacienteIds = [];
  const createdCitaIds = [];
  const createdNotaIds = [];
  const auditIdsToClean = [];

  const testEmail = `test.spec028.integral.${Date.now()}@psicolau.test`;
  const testPasswordInicial = 'ClaveSpec028#Inicial';
  const testPasswordNueva = 'ClaveSpec028#Actualizada';

  async function obtenerTokenVigenteTestUser() {
    const u = await prisma.usuario.findUnique({
      where: { id: testUser.id },
      select: { id: true, email: true, tokenVersion: true }
    });
    return jwt.sign(
      { id: u.id, email: u.email, tokenVersion: u.tokenVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
  }

  before(async () => {
    estadoInicialConfig = await prisma.configuracionRecordatorio.findFirst({
      orderBy: { id: 'asc' }
    });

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
      data: cryptoUtils.cifrarPaciente({
        nombre: 'Paciente Integral Spec028',
        telefono: '+52 55 1234 5678',
        email: `paciente.spec028.int.${Date.now()}@local.com`
      })
    });
    createdPacienteIds.push(testPaciente.id);
  });

  after(async () => {
    try {
      if (createdNotaIds.length > 0) {
        await prisma.expediente.deleteMany({
          where: { id: { in: createdNotaIds } }
        }).catch(() => {});
      }

      if (createdCitaIds.length > 0) {
        await prisma.logNotificacion.deleteMany({
          where: { citaId: { in: createdCitaIds } }
        }).catch(() => {});
        await prisma.cita.deleteMany({
          where: { id: { in: createdCitaIds } }
        }).catch(() => {});
      }

      if (createdPacienteIds.length > 0) {
        const citasDePacientes = await prisma.cita.findMany({
          where: { pacienteId: { in: createdPacienteIds } },
          select: { id: true }
        }).catch(() => []);
        const idsExtra = citasDePacientes.map((c) => c.id);
        if (idsExtra.length > 0) {
          await prisma.logNotificacion.deleteMany({
            where: { citaId: { in: idsExtra } }
          }).catch(() => {});
        }
        await prisma.cita.deleteMany({
          where: { pacienteId: { in: createdPacienteIds } }
        }).catch(() => {});
        await prisma.expediente.deleteMany({
          where: { pacienteId: { in: createdPacienteIds } }
        }).catch(() => {});
        await prisma.paciente.deleteMany({
          where: { id: { in: createdPacienteIds } }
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
      }

      await prisma.logAuditoriaClinica.deleteMany({
        where: {
          creadoEn: { gte: testStartTime },
          usuarioId: null,
          accion: { in: ['LOGIN_FALLIDO', 'UNIT_TEST_RESILIENCE'] }
        }
      }).catch(() => {});

      if (estadoInicialConfig) {
        await prisma.configuracionRecordatorio.update({
          where: { id: estadoInicialConfig.id },
          data: {
            politicaCancelacion: estadoInicialConfig.politicaCancelacion,
            tiempoPuntualidadMinutos: estadoInicialConfig.tiempoPuntualidadMinutos,
            incluirPuntualidadEmail: estadoInicialConfig.incluirPuntualidadEmail,
            incluirPuntualidadWhatsapp: estadoInicialConfig.incluirPuntualidadWhatsapp,
            incluirPoliticaEmail: estadoInicialConfig.incluirPoliticaEmail,
            incluirPoliticaWhatsapp: estadoInicialConfig.incluirPoliticaWhatsapp
          }
        }).catch(() => {});
      } else {
        await prisma.configuracionRecordatorio.deleteMany({}).catch(() => {});
      }

      if (testUser && testUser.id) {
        await prisma.usuario.delete({
          where: { id: testUser.id }
        }).catch(() => {});
      }
    } finally {
      await prisma.$disconnect();
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
    }
  });

  // ==========================================================================
  // RF-1: Revocación real de JWT + best-effort logout en cliente
  // ==========================================================================
  describe('RF-1: Revocación real de JWT (tokenVersion) y best-effort logout en cliente', () => {
    test('login emite tokenVersion; POST /api/auth/logout y PUT /api/auth/cambiar-password revocan tokens previos (401)', async () => {
      // 1. Login inicial emite tokenVersion = 1
      const resLogin1 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testEmail, password: testPasswordInicial })
      });
      assert.equal(resLogin1.status, 200);
      const bodyLogin1 = await resLogin1.json();
      assert.equal(bodyLogin1.success, true);
      const token1 = bodyLogin1.token;
      const decoded1 = jwt.verify(token1, process.env.JWT_SECRET);
      assert.equal(decoded1.tokenVersion, 1);

      // Token legado sin tokenVersion debe rechazarse con 401
      const tokenSinVersion = jwt.sign(
        { id: testUser.id, email: testUser.email },
        process.env.JWT_SECRET,
        { expiresIn: '1h' }
      );
      const resSinVersion = await fetch(`${baseUrl}/api/pacientes`, {
        headers: { Authorization: `Bearer ${tokenSinVersion}` }
      });
      assert.equal(resSinVersion.status, 401);

      // 2. POST /api/auth/logout incrementa tokenVersion y revoca token1 inmediatamente
      const resLogout = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token1}` }
      });
      assert.equal(resLogout.status, 200);
      const userPostLogout = await prisma.usuario.findUnique({ where: { id: testUser.id } });
      assert.equal(userPostLogout.tokenVersion, 2);

      const resPacientesConToken1 = await fetch(`${baseUrl}/api/pacientes`, {
        headers: { Authorization: `Bearer ${token1}` }
      });
      assert.equal(resPacientesConToken1.status, 401);

      const resReLogout = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token1}` }
      });
      assert.equal(resReLogout.status, 401);

      // 3. Re-login -> token2 (tokenVersion=2); PUT /api/auth/cambiar-password -> token3 (tokenVersion=3)
      const resLogin2 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testEmail, password: testPasswordInicial })
      });
      assert.equal(resLogin2.status, 200);
      const { token: token2 } = await resLogin2.json();
      assert.equal(jwt.verify(token2, process.env.JWT_SECRET).tokenVersion, 2);

      const resCambio = await fetch(`${baseUrl}/api/auth/cambiar-password`, {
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
      assert.equal(resCambio.status, 200);
      const bodyCambio = await resCambio.json();
      assert.equal(bodyCambio.success, true);
      const token3 = bodyCambio.token;
      assert.equal(jwt.verify(token3, process.env.JWT_SECRET).tokenVersion, 3);

      // token2 queda rechazado con 401; token3 es aceptado con 200
      const resConToken2 = await fetch(`${baseUrl}/api/pacientes`, {
        headers: { Authorization: `Bearer ${token2}` }
      });
      assert.equal(resConToken2.status, 401);

      const resConToken3 = await fetch(`${baseUrl}/api/pacientes`, {
        headers: { Authorization: `Bearer ${token3}` }
      });
      assert.equal(resConToken3.status, 200);
    });

    test('cliente (idleTimer.js, agenda/index.js y app.js) dispara POST /auth/logout en best-effort sin bloquear cierre local', async () => {
      // A. idleTimer.js -> ejecutarCierrePorInactividad()
      const idleUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/utils/idleTimer.js')).href;
      const { ejecutarCierrePorInactividad } = await import(idleUrl);

      const storageIdle = crearStorageMock({ psicolau_token: 'jwt_idle_test' });
      const sessionIdle = crearStorageMock();
      const windowIdle = { API_URL: 'https://api.psicolau.test/api', location: { href: '/panel/agenda.html' } };
      const llamadasIdle = [];

      await withGlobalOverrides(
        {
          window: windowIdle,
          localStorage: storageIdle,
          sessionStorage: sessionIdle,
          document: crearDomMock({}),
          fetch: async (url, opts) => {
            llamadasIdle.push({ url, opts });
            throw new Error('Red caída simulada');
          }
        },
        async () => {
          assert.doesNotThrow(() => ejecutarCierrePorInactividad());
          await new Promise((r) => setTimeout(r, 10));
        }
      );

      assert.equal(llamadasIdle.length, 1);
      assert.equal(llamadasIdle[0].url, 'https://api.psicolau.test/api/auth/logout');
      assert.equal(llamadasIdle[0].opts.method, 'POST');
      assert.equal(llamadasIdle[0].opts.keepalive, true);
      assert.equal(llamadasIdle[0].opts.headers.Authorization, 'Bearer jwt_idle_test');
      assert.equal(storageIdle.getItem('psicolau_token'), null);
      assert.ok(sessionIdle.getItem('psicolau_mensaje_inactividad'));
      assert.equal(windowIdle.location.href, '/panel/index.html');

      // B. panel/js/agenda/index.js -> logout()
      const agendaIndexUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/index.js')).href;
      const { logout } = await import(agendaIndexUrl);

      const storageAgenda = crearStorageMock({ psicolau_token: 'jwt_agenda_test' });
      const windowAgenda = { API_URL: 'https://api.psicolau.test/api', location: { href: '/panel/agenda.html' } };
      const llamadasAgenda = [];

      await withGlobalOverrides(
        {
          window: windowAgenda,
          localStorage: storageAgenda,
          document: crearDomMock({}),
          fetch: async (url, opts) => {
            llamadasAgenda.push({ url, opts });
            throw new Error('Fallo de red best-effort');
          }
        },
        async () => {
          await logout();
        }
      );

      assert.equal(llamadasAgenda.length, 1);
      assert.equal(llamadasAgenda[0].url, 'https://api.psicolau.test/api/auth/logout');
      assert.equal(llamadasAgenda[0].opts.method, 'POST');
      assert.equal(llamadasAgenda[0].opts.keepalive, true);
      assert.equal(llamadasAgenda[0].opts.headers.Authorization, 'Bearer jwt_agenda_test');
      assert.equal(storageAgenda.getItem('psicolau_token'), null);
      assert.equal(windowAgenda.location.href, '/panel/index.html');

      // C. panel/js/app.js -> #logoutBtn ejecuta fallback best-effort a /auth/logout cuando window.logout no existe
      const appSrc = leerArchivo('panel/js/app.js');
      const domApp = crearDomMock({
        logoutBtn: { tagName: 'button' }
      }, 'loading');
      const storageApp = crearStorageMock({ psicolau_token: 'jwt_app_fallback' });
      const windowApp = {
        API_URL: 'https://api.psicolau.test/api',
        location: { pathname: '/panel/otro.html', href: '/panel/agenda.html' }
      };
      const llamadasApp = [];

      const contextApp = vm.createContext({
        window: windowApp,
        document: domApp,
        localStorage: storageApp,
        API_URL: 'https://api.psicolau.test/api',
        citasCache: [],
        terminoBusqueda: '',
        currentWeekOffset: 0,
        renderEasyTable: () => {},
        escapeHtml: (s) => String(s || ''),
        fetch: async (url, opts) => {
          llamadasApp.push({ url, opts });
          return { ok: true, status: 200 };
        },
        console
      });

      vm.runInContext(appSrc, contextApp, { filename: 'panel/js/app.js' });
      await domApp.trigger('DOMContentLoaded');
      const clickPromises = domApp.getElementById('logoutBtn').click();
      await Promise.all(clickPromises);

      assert.equal(llamadasApp.length, 1);
      assert.equal(llamadasApp[0].url, 'https://api.psicolau.test/api/auth/logout');
      assert.equal(llamadasApp[0].opts.method, 'POST');
      assert.equal(llamadasApp[0].opts.keepalive, true);
      assert.equal(llamadasApp[0].opts.headers.Authorization, 'Bearer jwt_app_fallback');
      assert.equal(storageApp.getItem('psicolau_token'), null);
      assert.equal(windowApp.location.href, '/panel/index.html');
    });
  });

  // ==========================================================================
  // RF-2: Bitácora NOM-004 sin PII/PHI ni UI visor en /panel
  // ==========================================================================
  describe('RF-2: Bitácora NOM-004 (auditLogger.js), no bloqueo ante fallo BD y ausencia de visor UI', () => {
    test('auditLogger.js descarta claves/valores PII/PHI (ASR = 0%) y persiste en LogAuditoriaClinica sin romper ante error de BD', async () => {
      // 1. Filtro estricto anti-PII/PHI en sanitizarDetallesAuditoria
      const resultadoSoloPii = sanitizarDetallesAuditoria({
        nombre: 'Paciente Confidencial',
        email: 'paciente@privado.com',
        telefono: '+525512345678',
        password: 'miPasswordSecreta',
        token: 'Bearer eyJhbGci...',
        notas: 'Crisis emocional profunda',
        estadoActual: 'Ansiedad severa',
        insightPaciente: 'Insight íntimo',
        eventoPrincipal: 'Trauma laboral',
        intervenciones: 'TCC',
        formulacionClinica: 'Hipótesis clínica',
        tareasAsignadas: 'Diario',
        pendientesProximaSesion: 'Evaluar',
        resumenBreve: 'Resumen clínico privado',
        motivo: 'correo@inyectado.com',
        alcance: '<script>alert(1)</script>'
      });
      assert.equal(resultadoSoloPii, null, 'Debe descartar completamente PII/PHI y valores con @ o HTML');

      // 2. Inserción real en LogAuditoriaClinica (limpiada en after)
      const logCreado = await registrarAuditoria({
        usuarioId: testUser.id,
        accion: 'LECTURA_EXPEDIENTE',
        recurso: 'Paciente',
        recursoId: testPaciente.id,
        req: {
          ip: '127.0.0.1',
          headers: { 'user-agent': 'Spec028IntegralTest/1.0' }
        },
        detalles: {
          totalNotas: 3,
          nombre: 'Nombre Que Jamás Debe Persistirse',
          resumenBreve: 'Contenido clínico confidencial'
        }
      });
      assert.ok(logCreado && logCreado.id);
      auditIdsToClean.push(logCreado.id);
      assert.equal(logCreado.detalles, '{"totalNotas":3}');
      assert.equal(JSON.stringify(logCreado).includes('Nombre Que Jamás'), false);
      assert.equal(JSON.stringify(logCreado).includes('Contenido clínico'), false);

      // 3. No rompe controlador (expedienteController) si falla prisma.logAuditoriaClinica.create
      const tokenVigente = await obtenerTokenVigenteTestUser();
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenVigente}`
      };

      const resCrearNota = await fetch(`${baseUrl}/api/pacientes/${testPaciente.id}/expediente`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fechaSesion: '2026-11-18T17:00:00.000Z',
          estadoActual: 'SECRETO_CLINICO_SPEC028_RF2',
          resumenBreve: 'SECRETO_RESUMEN_SPEC028_RF2'
        })
      });
      assert.equal(resCrearNota.status, 201);
      const notaBody = await resCrearNota.json();
      createdNotaIds.push(notaBody.data.id);

      const originalCreate = prisma.logAuditoriaClinica.create;
      const originalWarn = logger.warn;
      const warnings = [];
      try {
        logger.warn = (...args) => warnings.push(args.join(' '));
        prisma.logAuditoriaClinica.create = async () => {
          throw new Error('Fallo simulado de BD en bitácora');
        };

        const resExp = await fetch(`${baseUrl}/api/pacientes/${testPaciente.id}/expediente`, {
          headers: { Authorization: `Bearer ${tokenVigente}` }
        });
        assert.equal(resExp.status, 200, 'Error en LogAuditoriaClinica nunca debe romper el controlador clínico');
        assert.ok(warnings.length >= 1, 'Debe registrar logger.warn silencioso ante error de auditoría');
      } finally {
        prisma.logAuditoriaClinica.create = originalCreate;
        logger.warn = originalWarn;
      }

      // Verificar que los logs reales generados para testUser no contienen PII/PHI
      const logsTestUser = await prisma.logAuditoriaClinica.findMany({
        where: { usuarioId: testUser.id }
      });
      assert.ok(logsTestUser.length >= 3);
      for (const l of logsTestUser) {
        const serial = JSON.stringify(l);
        assert.equal(serial.includes('SECRETO_CLINICO_SPEC028_RF2'), false);
        assert.equal(serial.includes('SECRETO_RESUMEN_SPEC028_RF2'), false);
        assert.equal(serial.includes('Paciente Integral Spec028'), false);
        assert.equal(serial.includes(testEmail), false);
      }
    });

    test('confirma que NO existe visor ni interfaz de bitácora clínica NOM-004 en /panel ni ruta GET en backend', () => {
      const archivosPanel = walkFiles(
        path.join(ROOT_DIR, 'panel'),
        (f) => f.endsWith('.html') || f.endsWith('.js')
      );
      assert.ok(archivosPanel.length > 0);

      for (const file of archivosPanel) {
        const rel = path.relative(ROOT_DIR, file);
        const contenido = fs.readFileSync(file, 'utf8');
        assert.equal(
          /LogAuditoriaClinica|visor.{0,20}bit[aá]cora|bit[aá]cora\s+cl[ií]nica|\/api\/auditoria/i.test(contenido),
          false,
          `No debe existir UI ni consumo de visor de bitácora clínica en ${rel}`
        );
      }

      // Verificar explícitamente que modal-auditoria-pagos.html sigue siendo exclusivamente de pagos
      const modalPagos = leerArchivo('panel/partials/modals/modal-auditoria-pagos.html');
      assert.match(modalPagos, /Auditoría de Pagos/i);
      assert.equal(/LogAuditoriaClinica|bit[aá]cora/i.test(modalPagos), false);

      // Verificar que las rutas del backend no exponen GET sobre LogAuditoriaClinica
      const rutasBackend = walkFiles(path.join(ROOT_DIR, 'backend/src/routes'), (f) => f.endsWith('.js'));
      for (const rutaFile of rutasBackend) {
        const src = fs.readFileSync(rutaFile, 'utf8');
        assert.equal(
          /logAuditoriaClinica|\/auditoria/i.test(src),
          false,
          `Las rutas públicas/admin no deben exponer visor de bitácora (${path.relative(ROOT_DIR, rutaFile)})`
        );
      }
    });
  });

  // ==========================================================================
  // RF-3: Cifrado AES-256-GCM de Cita.notas + compatibilidad frontend
  // ==========================================================================
  describe('RF-3: Cifrado Cita.notas, script Zero Data Loss y coherencia frontend en memoria', () => {
    test('cifrarCita / descifrarCita (AES-256-GCM) y agendaController cifran notas y mantienen categoria estructural', async () => {
      // 1. Unitario cifrarCita / descifrarCita
      const cifrada = cryptoUtils.cifrarCita({
        categoria: '[EVALUACION]',
        notas: 'Evaluación neuropsicológica confidencial'
      });
      assert.equal(cryptoUtils.esCifrado(cifrada.notas), true);
      assert.equal(cryptoUtils.cifrarCita({ notas: cifrada.notas }).notas, cifrada.notas);

      const legadaTextoPlano = {
        id: 777,
        categoria: '[GRUPAL]',
        notas: 'Texto plano legado con dos puntos 10:30: confirmar',
        paciente: cryptoUtils.cifrarPaciente({ nombre: 'Paciente Legado', email: 'leg@local.com', telefono: '' })
      };
      const descLax = cryptoUtils.descifrarCita(legadaTextoPlano, { strict: false });
      assert.equal(descLax.notas, 'Texto plano legado con dos puntos 10:30: confirmar');
      assert.equal(descLax.paciente.nombre, 'Paciente Legado');
      assert.throws(() => cryptoUtils.descifrarCita(legadaTextoPlano, { strict: true }));

      // 2. Integración en agendaController (DB crudo cifrado + respuesta descifrada + categoria estructural)
      const tokenVigente = await obtenerTokenVigenteTestUser();
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenVigente}`
      };

      const notaPrivada = 'Observación clínica confidencial Spec028 RF-3';
      const emailCita = `spec028.rf3.${Date.now()}@local.com`;

      const resPost = await fetch(`${baseUrl}/api/agenda/citas`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          nombre: 'Sofía Prueba Spec028',
          email: emailCita,
          telefono: '+52 55 4455 6677',
          fechaHora: '2026-11-22T18:00:00.000Z',
          categoria: '[EVALUACION]',
          notas: `[EVALUACION] ${notaPrivada}`,
          monto: 4000
        })
      });
      assert.equal(resPost.status, 201);
      const bodyPost = await resPost.json();
      createdCitaIds.push(bodyPost.data.id);
      if (bodyPost.data?.pacienteId) createdPacienteIds.push(bodyPost.data.pacienteId);

      assert.equal(bodyPost.data.categoria, '[EVALUACION]');
      assert.equal(bodyPost.data.notas, notaPrivada);

      // Inspección cruda en PostgreSQL: Cita.notas cifrada AES-256-GCM y categoria puramente estructural
      const citaCrudaDb = await prisma.cita.findUnique({ where: { id: bodyPost.data.id } });
      assert.equal(citaCrudaDb.categoria, '[EVALUACION]');
      assert.equal(cryptoUtils.esCifrado(citaCrudaDb.notas), true);
      assert.equal(citaCrudaDb.notas.includes('confidencial'), false);
      assert.equal(cryptoUtils.descifrar(citaCrudaDb.notas), notaPrivada);

      // Cita individual sin etiqueta estructural -> categoria null en DB
      const resPostInd = await fetch(`${baseUrl}/api/agenda/citas`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          nombre: 'Sofía Prueba Spec028',
          email: emailCita,
          fechaHora: '2026-11-29T18:00:00.000Z',
          categoria: null,
          notas: 'Seguimiento semanal individual',
          monto: 600
        })
      });
      assert.equal(resPostInd.status, 201);
      const bodyPostInd = await resPostInd.json();
      createdCitaIds.push(bodyPostInd.data.id);

      const citaIndDb = await prisma.cita.findUnique({ where: { id: bodyPostInd.data.id } });
      assert.equal(citaIndDb.categoria, null);
      assert.equal(cryptoUtils.esCifrado(citaIndDb.notas), true);
      assert.equal(cryptoUtils.descifrar(citaIndDb.notas), 'Seguimiento semanal individual');

      // GET /api/agenda/citas devuelve ambas descifradas
      const resGet = await fetch(`${baseUrl}/api/agenda/citas`, { headers });
      assert.equal(resGet.status, 200);
      const bodyGet = await resGet.json();
      const hallada = bodyGet.data.find((c) => c.id === bodyPost.data.id);
      assert.ok(hallada);
      assert.equal(hallada.notas, notaPrivada);
      assert.equal(hallada.categoria, '[EVALUACION]');
    });

    test('migrarNotasCitasSpec028.js --dry-run ejecuta limpio, usa timeout 60000 y modal-nueva-cita.html mantiene un único #nc_notas', () => {
      const migScriptPath = path.join(ROOT_DIR, 'backend/scripts/migrarNotasCitasSpec028.js');
      const migSrc = fs.readFileSync(migScriptPath, 'utf8');
      assert.match(migSrc, /\$transaction\([\s\S]*\{\s*timeout:\s*60000\s*\}/);

      const resDryRun = spawnSync(process.execPath, [migScriptPath, '--dry-run'], {
        cwd: ROOT_DIR,
        encoding: 'utf8'
      });
      assert.equal(resDryRun.status, 0, `--dry-run falló:\n${resDryRun.stdout}\n${resDryRun.stderr}`);
      assert.match(resDryRun.stdout, /DRY-RUN/);
      assert.match(resDryRun.stdout, /Cero escrituras ejecutadas en base de datos/);

      const modalNuevaCita = leerArchivo('panel/partials/modals/modal-nueva-cita.html');
      const matchesNcNotas = modalNuevaCita.match(/id=["']nc_notas["']/g) || [];
      assert.equal(matchesNcNotas.length, 1, 'modal-nueva-cita.html debe mantener exactamente un único #nc_notas');
      assert.equal(/notas[-_]?privadas|nc_notas_privadas/i.test(modalNuevaCita), false);
    });

    test('módulos frontend (citaNotes.js, submitHandler.js, auditoria.js, citaState.js, appointmentCard.js, app.js) operan coherentemente en memoria', async () => {
      // 1. citaNotes.js
      const citaNotesUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/utils/citaNotes.js')).href;
      const { obtenerNotasVisiblesCita } = await import(citaNotesUrl);

      assert.equal(obtenerNotasVisiblesCita({ categoria: '[EVALUACION]', notas: 'Nota cifrada descifrada' }), 'Nota cifrada descifrada');
      assert.equal(obtenerNotasVisiblesCita({ categoria: '[GRUPAL]', notas: '' }), '');
      assert.equal(obtenerNotasVisiblesCita({ categoria: '[BLOQUEO] Comida clínica', notas: null }), 'Comida clínica');
      assert.equal(obtenerNotasVisiblesCita({ categoria: 'Nota legada sin prefijo', notas: undefined }), 'Nota legada sin prefijo');
      assert.equal(obtenerNotasVisiblesCita(null), '');

      // 2. submitHandler.js -> procesarSubmitCita envía categoria estructural + notas limpias
      const submitUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/form/submitHandler.js')).href;
      const { procesarSubmitCita } = await import(submitUrl);

      const domSubmit = crearDomMock({
        nc_id: { tagName: 'input', value: '' },
        nc_fecha: { tagName: 'input', value: '2026-12-05' },
        nc_hora: { tagName: 'select', value: '17:00' },
        nc_nombre: { tagName: 'input', value: '[EVALUACION] Andrea Morales' },
        nc_notas: { tagName: 'textarea', value: '[EVALUACION] Evaluar memoria de trabajo' },
        nc_prefijo: { tagName: 'select', value: '+52' },
        nc_telefono: { tagName: 'input', value: '5511223344' },
        nc_enlace_zoom: { tagName: 'input', value: 'zoom.us/j/987654' },
        nc_email: { tagName: 'input', value: 'andrea@ejemplo.com' },
        nc_monto: { tagName: 'input', value: '4000' },
        nc_color: { tagName: 'input', value: '#6366f1' },
        nc_repetir: { tagName: 'input', checked: false },
        busquedaInput: { tagName: 'input', value: '' }
      });

      const fetchCapturado = [];
      const windowSubmit = {
        API_URL: 'https://api.psicolau.test/api',
        tipoRegistroActual: 'EVALUACION',
        citasCache: [],
        getTarifaBaseConsulta: () => 500,
        cerrarModal: () => {},
        guardarColorPersonalizado: () => {},
        initAgenda: async () => {}
      };
      const formTarget = crearElementMock('form', 'formNuevaCita');

      await withGlobalOverrides(
        {
          window: windowSubmit,
          document: domSubmit,
          localStorage: crearStorageMock({ psicolau_token: 'tok_submit' }),
          API_URL: 'https://api.psicolau.test/api',
          alert: () => {},
          fetch: async (url, opts) => {
            fetchCapturado.push({ url, opts, body: JSON.parse(opts.body) });
            return { ok: true, json: async () => ({ success: true, data: { id: 1 } }) };
          }
        },
        async () => {
          await procesarSubmitCita({ target: formTarget, preventDefault() {} });
        }
      );

      assert.equal(fetchCapturado.length, 1);
      assert.equal(fetchCapturado[0].body.categoria, '[EVALUACION]');
      assert.equal(fetchCapturado[0].body.notas, 'Evaluar memoria de trabajo');
      assert.equal(fetchCapturado[0].body.nombre, 'Andrea Morales');

      // 3. auditoria.js -> renderAuditoriaPagos muestra cita.notas y fallback legado + escapa XSS
      const auditoriaUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/pagos/render/auditoria.js')).href;
      const { renderAuditoriaPagos } = await import(auditoriaUrl);

      const domAudit = crearDomMock({
        auditListaContainer: { tagName: 'div', innerHTML: '' },
        auditSubtitulo: { tagName: 'div', innerHTML: '' }
      });
      const windowAudit = {
        filtroAuditoriaActual: 'TODAS',
        citasCache: [
          {
            id: 501,
            fechaHora: '2026-12-06T17:00:00.000Z',
            estado_cita: 'PENDIENTE',
            estado_pago: 'PENDIENTE',
            categoria: '[EVALUACION]',
            notas: 'Nota cifrada moderna <img src=x onerror=alert(1)>',
            paciente: { nombre: 'Paciente Moderno', telefono: '+52 55 0000 1111' }
          },
          {
            id: 502,
            fechaHora: '2026-12-07T17:00:00.000Z',
            estado_cita: 'PENDIENTE',
            estado_pago: 'PENDIENTE',
            categoria: '[EVALUACION] Nota legada sin columna notas',
            notas: null,
            paciente: { nombre: 'Paciente Legado', telefono: '+52 55 0000 2222' }
          }
        ]
      };

      await withGlobalOverrides(
        {
          window: windowAudit,
          document: domAudit
        },
        async () => {
          renderAuditoriaPagos();
        }
      );

      const htmlAudit = domAudit.getElementById('auditListaContainer').innerHTML;
      assert.ok(htmlAudit.includes('Nota cifrada moderna &lt;img src=x onerror=alert(1)&gt;'));
      assert.equal(htmlAudit.includes('<img src=x'), false);
      assert.ok(htmlAudit.includes('Nota legada sin columna notas'));
      assert.equal(htmlAudit.includes('[EVALUACION]'), false);

      // 4. citaState.js -> detectarCitasFuturasEnMemoria (Sesión X/N), editarCita y revisarCitaCancelada
      const citaStateUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/actions/citaState.js')).href;
      const {
        detectarCitasFuturasEnMemoria,
        editarCita,
        revisarCitaCancelada
      } = await import(citaStateUrl);

      const citasSerieMemoria = [
        {
          id: 801,
          pacienteId: 77,
          serieId: null,
          fechaHora: '2026-12-01T18:00:00.000Z',
          estado_cita: 'PENDIENTE',
          categoria: '[GRUPAL]',
          notas: 'Módulo Regulación Emocional (Sesión 1/3)',
          color: '#8b5cf6',
          monto: 900,
          paciente: { id: 77, nombre: '[GRUPAL] Taller Resiliencia', telefono: '', email: 'grupal@psicolau.com' }
        },
        {
          id: 802,
          pacienteId: 77,
          serieId: null,
          fechaHora: '2026-12-08T18:00:00.000Z',
          estado_cita: 'PENDIENTE',
          categoria: '[GRUPAL]',
          notas: 'Módulo Regulación Emocional (Sesión 2/3)',
          color: '#8b5cf6',
          monto: 900,
          paciente: { id: 77, nombre: '[GRUPAL] Taller Resiliencia', telefono: '', email: 'grupal@psicolau.com' }
        },
        {
          id: 803,
          pacienteId: 77,
          serieId: null,
          fechaHora: '2026-12-15T18:00:00.000Z',
          estado_cita: 'CANCELADA',
          categoria: '[GRUPAL]',
          notas: 'Módulo Regulación Emocional (Sesión 3/3)',
          color: '#8b5cf6',
          monto: 900,
          paciente: { id: 77, nombre: '[GRUPAL] Taller Resiliencia', telefono: '', email: 'grupal@psicolau.com' }
        },
        {
          id: 804,
          pacienteId: 77,
          serieId: null,
          fechaHora: '2026-12-22T18:00:00.000Z',
          estado_cita: 'PENDIENTE',
          categoria: '[GRUPAL] Módulo Regulación Emocional (Sesión 3/3)',
          notas: null,
          color: '#8b5cf6',
          monto: 900,
          paciente: { id: 77, nombre: '[GRUPAL] Taller Resiliencia', telefono: '', email: 'grupal@psicolau.com' }
        }
      ];

      const domCitaState = crearDomMock({
        modalNuevaCita: 'div',
        modalTitulo: 'h3',
        modalSubtitulo: 'div',
        modalFooterActions: 'div',
        seccionTabsTipo: 'div',
        seccionRecurrencia: 'div',
        seccionEstadoCita: 'div',
        seccionColorBloque: 'div',
        camposContactoIndividual: 'div',
        campoZoomContainer: 'div',
        seccionMontoSesion: 'div',
        calculadoraGrupal: 'div',
        swatchesContainer: 'div',
        editExtraActions: 'div',
        tabTipoCita: 'button',
        tabTipoEvaluacion: 'button',
        tabTipoGrupal: 'button',
        tabTipoBloqueo: 'button',
        lblNombre: 'label',
        lblZoom: 'label',
        badgePacienteDetectado: 'span',
        nc_id: 'input',
        nc_nombre: 'input',
        nc_email: 'input',
        nc_prefijo: 'select',
        nc_telefono: 'input',
        nc_enlace_zoom: 'input',
        nc_monto: 'input',
        nc_notas: 'textarea',
        nc_color: 'input',
        nc_fecha: 'input',
        nc_hora: 'select',
        nc_estado_cita: 'input',
        nc_repeticiones: 'select',
        nc_cuota_persona: 'input',
        nc_num_participantes: 'input',
        formNuevaCita: { tagName: 'form', reset() {} }
      });

      const windowCitaState = {
        citasCache: citasSerieMemoria,
        getTarifaBaseConsulta: () => 500
      };

      await withGlobalOverrides(
        {
          window: windowCitaState,
          document: domCitaState,
          localStorage: crearStorageMock(),
          setTimeout: () => 0
        },
        async () => {
          // Detección (Sesión X/N) en cita.notas + legado categoria excluyendo canceladas
          const futuras = detectarCitasFuturasEnMemoria(citasSerieMemoria[0]);
          assert.deepEqual(futuras.map((c) => c.id), [802, 804]);

          // editarCita precarga #nc_notas limpia sin "(Sesión X/N)"
          await editarCita(801);
          assert.equal(domCitaState.getElementById('nc_notas').value, 'Módulo Regulación Emocional');
          assert.match(domCitaState.getElementById('modalSubtitulo').innerHTML, /Sesión 1 de 3/);

          // revisarCitaCancelada precarga #nc_notas desde cita.notas
          await revisarCitaCancelada(803);
          assert.equal(domCitaState.getElementById('nc_notas').value, 'Módulo Regulación Emocional (Sesión 3/3)');
        }
      );

      // 5. appointmentCard.js + app.js coherencia de lectura y escape
      const cardUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/render/appointmentCard.js')).href;
      const { renderAppointmentCard } = await import(cardUrl);

      await withGlobalOverrides(
        {
          window: {
            escapeHtml: (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          }
        },
        async () => {
          const cardHtml = renderAppointmentCard(citasSerieMemoria[0], 'regulación');
          assert.ok(cardHtml.includes('Módulo Regulación Emocional (Sesión 1/3)'));
          assert.ok(cardHtml.includes('is-highlighted'));

          const cardLegadaHtml = renderAppointmentCard(citasSerieMemoria[3]);
          assert.ok(cardLegadaHtml.includes('Módulo Regulación Emocional (Sesión 3/3)'));
        }
      );

      const appSrc = leerArchivo('panel/js/app.js');
      const domBuscador = crearDomMock({
        btnLimpiarBusqueda: 'button',
        panelResultadosBusqueda: 'div'
      });
      const contextBuscador = vm.createContext({
        window: {
          location: { pathname: '/panel/otro.html', href: '' },
          obtenerNotasVisiblesCita,
          directorioPacientesCache: []
        },
        document: domBuscador,
        localStorage: crearStorageMock(),
        API_URL: 'https://api.psicolau.test/api',
        citasCache: citasSerieMemoria,
        terminoBusqueda: '',
        currentWeekOffset: 0,
        renderEasyTable: () => {},
        escapeHtml: (s) => String(s || '').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
        console
      });
      vm.runInContext(appSrc, contextBuscador, { filename: 'panel/js/app.js' });
      contextBuscador.window.filtrarCitasEnTabla('regulación');
      const resHtmlBuscador = domBuscador.getElementById('panelResultadosBusqueda').innerHTML;
      assert.ok(resHtmlBuscador.includes('Módulo Regulación Emocional'));
    });
  });

  // ==========================================================================
  // RF-4: Políticas de Recordatorios WhatsApp/Email y Pruebas Adversarias
  // ==========================================================================
  describe('RF-4: Políticas de Recordatorios, WhatsApp/Email y Pruebas Adversarias (ASR = 0%)', () => {
    test('GET/PUT /api/configuracion/recordatorios persisten cambios y rechazan ataques XSS/HTML/fórmulas/tipos inválidos (400, ASR = 0%)', async () => {
      const tokenVigente = await obtenerTokenVigenteTestUser();
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenVigente}`
      };

      const resGetInit = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
        headers: { Authorization: `Bearer ${tokenVigente}` }
      });
      assert.equal(resGetInit.status, 200);
      const bodyInit = await resGetInit.json();
      assert.equal(bodyInit.success, true);

      const configSegura = {
        tiempoPuntualidadMinutos: 10,
        politicaCancelacion: 'Te pedimos avisar con al menos 24 horas de anticipación para reprogramar.',
        incluirPuntualidadEmail: true,
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaEmail: true,
        incluirPoliticaWhatsapp: false
      };

      const resPutOk = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(configSegura)
      });
      assert.equal(resPutOk.status, 200);
      const bodyPutOk = await resPutOk.json();
      assert.equal(bodyPutOk.data.tiempoPuntualidadMinutos, 10);
      assert.equal(bodyPutOk.data.politicaCancelacion, configSegura.politicaCancelacion);
      assert.equal(bodyPutOk.data.incluirPoliticaWhatsapp, false);

      // Payloads adversarios -> 400 sin alterar DB
      const payloadsAdversarios = [
        { ...configSegura, politicaCancelacion: '<script>alert(1)</script>' },
        { ...configSegura, politicaCancelacion: '<img src=x onerror=alert(1)>' },
        { ...configSegura, politicaCancelacion: 'onerror=prompt(1)' },
        { ...configSegura, politicaCancelacion: 'onload=alert(1)' },
        { ...configSegura, politicaCancelacion: '=CMD|"/C calc"!A0' },
        { ...configSegura, politicaCancelacion: '=SUM(A1)' },
        { ...configSegura, politicaCancelacion: 'A'.repeat(601) },
        { ...configSegura, tiempoPuntualidadMinutos: [] },
        { ...configSegura, tiempoPuntualidadMinutos: [5] },
        { ...configSegura, tiempoPuntualidadMinutos: 99 },
        { ...configSegura, incluirPuntualidadEmail: 'true' }
      ];

      for (const ataque of payloadsAdversarios) {
        const resAtaque = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify(ataque)
        });
        assert.equal(resAtaque.status, 400, `Debe bloquear payload adversario: ${JSON.stringify(ataque)}`);
      }

      const resCheck = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
        headers: { Authorization: `Bearer ${tokenVigente}` }
      });
      const bodyCheck = await resCheck.json();
      assert.equal(bodyCheck.data.tiempoPuntualidadMinutos, 10);
      assert.equal(bodyCheck.data.politicaCancelacion, configSegura.politicaCancelacion);
    });

    test('construirBloquePoliticasEmail y enviarConfirmacionPaciente escapan HTML (ASR = 0%) y whatsapp.js sincroniza toggles en node:vm', async () => {
      // 1. emailService.js
      const { construirBloquePoliticasEmail, enviarConfirmacionPaciente } = emailService;
      const htmlEscapado = construirBloquePoliticasEmail({
        tiempoPuntualidadMinutos: 15,
        politicaCancelacion: '<script>alert(1)</script> <img src=x onerror=alert(1)>',
        incluirPuntualidadEmail: true,
        incluirPoliticaEmail: true
      });
      assert.equal(htmlEscapado.includes('<script>'), false);
      assert.equal(htmlEscapado.includes('<img'), false);
      assert.ok(htmlEscapado.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
      assert.ok(htmlEscapado.includes('15 minutos'));

      const correoConfirmacion = await enviarConfirmacionPaciente(
        'paciente@local.com',
        'Elena <script>alert(1)</script>',
        new Date('2026-12-10T17:00:00.000Z'),
        {
          tiempoPuntualidadMinutos: 10,
          politicaCancelacion: 'Reagendar con 24h & aviso.',
          incluirPuntualidadEmail: true,
          incluirPoliticaEmail: true
        }
      );
      assert.equal(correoConfirmacion.success, true);
      assert.equal(correoConfirmacion.html.includes('<script>alert(1)</script>'), false);
      assert.ok(correoConfirmacion.html.includes('10 minutos'));
      assert.ok(correoConfirmacion.html.includes('Reagendar con 24h &amp; aviso.'));

      // 2. whatsapp.js en node:vm
      const whatsappSrc = leerArchivo('panel/js/whatsapp.js');
      const { obtenerNotasVisiblesCita } = await import(
        pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/utils/citaNotes.js')).href
      );

      function ejecutarRecordatorioWhatsappVm(cita, configRecordatorios) {
        const enlacesAbiertos = [];
        const domWa = {
          body: crearElementMock('body', ''),
          createElement(tag) {
            const link = crearElementMock(tag, '');
            link.click = () => {
              enlacesAbiertos.push(link.href);
            };
            return link;
          },
          getElementById: () => null
        };
        const windowWa = {
          configuracionRecordatorios: configRecordatorios,
          obtenerNotasVisiblesCita,
          getTarifaBaseConsulta: () => 500
        };
        const context = vm.createContext({
          window: windowWa,
          document: domWa,
          localStorage: crearStorageMock({ psicolau_token: 'tok_wa' }),
          API_URL: 'https://api.psicolau.test/api',
          citasCache: [cita],
          getDatosPago: () => ({}),
          prompt: () => '',
          alert: () => {},
          fetch: async () => ({ ok: true }),
          setTimeout: () => 0,
          encodeURIComponent,
          Number,
          Boolean,
          Date,
          String,
          console
        });
        vm.runInContext(whatsappSrc, context, { filename: 'panel/js/whatsapp.js' });
        windowWa.enviarWhatsAppRecordatorio(cita.id);
        assert.equal(enlacesAbiertos.length, 1);
        const urlObj = new URL(enlacesAbiertos[0]);
        return decodeURIComponent(urlObj.searchParams.get('text') || '');
      }

      const citaInd = {
        id: 901,
        fechaHora: '2026-12-12T17:00:00.000Z',
        categoria: null,
        notas: 'Primera sesión',
        paciente: {
          nombre: 'Lucía Gómez',
          telefono: '+52 55 1111 2222',
          enlaceZoom: 'https://zoom.us/j/123456'
        }
      };

      // A. Puntualidad + política activas
      const msgAmbos = ejecutarRecordatorioWhatsappVm(citaInd, {
        tiempoPuntualidadMinutos: 15,
        politicaCancelacion: 'Avisar 24 horas antes.',
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaWhatsapp: true
      });
      assert.ok(msgAmbos.includes('tolerancia máxima de 15 minutos'));
      assert.ok(msgAmbos.includes('Avisar 24 horas antes.'));

      // B. Solo puntualidad activa (política desactivada)
      const msgSoloPunt = ejecutarRecordatorioWhatsappVm(citaInd, {
        tiempoPuntualidadMinutos: 10,
        politicaCancelacion: 'No debe aparecer en WhatsApp',
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaWhatsapp: false
      });
      assert.ok(msgSoloPunt.includes('tolerancia máxima de 10 minutos'));
      assert.equal(msgSoloPunt.includes('Política de reagenda'), false);
      assert.equal(msgSoloPunt.includes('No debe aparecer'), false);

      // C. Solo política activa (puntualidad desactivada)
      const msgSoloPol = ejecutarRecordatorioWhatsappVm(citaInd, {
        tiempoPuntualidadMinutos: 10,
        politicaCancelacion: 'Política vigente solo WhatsApp.',
        incluirPuntualidadWhatsapp: false,
        incluirPoliticaWhatsapp: true
      });
      assert.equal(msgSoloPol.includes('Puntualidad:'), false);
      assert.ok(msgSoloPol.includes('Política vigente solo WhatsApp.'));

      // D. Toggles activos pero minutos=0 y política vacía -> omite bloques limpiamente
      const msgVacios = ejecutarRecordatorioWhatsappVm(citaInd, {
        tiempoPuntualidadMinutos: 0,
        politicaCancelacion: '   ',
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaWhatsapp: true
      });
      assert.equal(msgVacios.includes('Puntualidad:'), false);
      assert.equal(msgVacios.includes('Política de reagenda'), false);

      // E. Cita grupal leyendo temaSesion desde cita.notas
      const citaGrupal = {
        id: 902,
        fechaHora: '2026-12-13T18:00:00.000Z',
        categoria: '[GRUPAL]',
        notas: 'Regulación emocional',
        paciente: {
          nombre: '[GRUPAL] Círculo Clínico',
          telefono: '+52 55 3333 4444',
          enlaceZoom: 'https://zoom.us/j/654321'
        }
      };
      const msgGrupal = ejecutarRecordatorioWhatsappVm(citaGrupal, {
        tiempoPuntualidadMinutos: 5,
        politicaCancelacion: 'Avisar con 24h.',
        incluirPuntualidadWhatsapp: true,
        incluirPoliticaWhatsapp: true
      });
      assert.ok(msgGrupal.includes('Tema / Módulo:* Regulación emocional'));
      assert.ok(msgGrupal.includes('tolerancia máxima de 5 minutos'));
      assert.ok(msgGrupal.includes('Avisar con 24h.'));
    });

    test('#modalConfigRecordatorios y recordatoriosConfig.js carecen de controles cron y de innerHTML', () => {
      const modalHtml = leerArchivo('panel/partials/modals/modal-config-recordatorios.html');
      const configJs = leerArchivo('panel/js/agenda/ui/recordatoriosConfig.js');

      assert.match(modalHtml, /id=["']modalConfigRecordatorios["']/);
      assert.match(modalHtml, /#FDFBF9/i);
      assert.match(modalHtml, /#EC5E86/i);
      assert.match(modalHtml, /#1E94A8/i);

      for (const contenido of [modalHtml, configJs]) {
        assert.equal(
          /\bcron\b|recordatorio_enviado_at|env[ií]o\s+autom[aá]tico|programar\s+env[ií]o|setInterval/i.test(contenido),
          false,
          'No deben existir controles cron ni envíos automáticos en el modal/módulo de recordatorios'
        );
        assert.equal(
          /\.innerHTML\s*=/.test(contenido),
          false,
          'El modal/módulo de recordatorios no debe usar innerHTML (solo textContent)'
        );
      }
      assert.match(configJs, /\.textContent\s*=/);
    });
  });

  // ==========================================================================
  // RF-5: DDL Zero Data Loss (§6.11) + Cache-Busting Dinámico
  // ==========================================================================
  describe('RF-5: DDL Zero Data Loss (§6.11) y Cache-Busting Dinámico', () => {
    test('spec028_ddl_zero_data_loss.sql es idempotente (IF NOT EXISTS), sin DROP/TRUNCATE, con 3 índices y RLS', () => {
      const ddlPath = path.join(ROOT_DIR, 'backend/prisma/migrations_manual/spec028_ddl_zero_data_loss.sql');
      assert.equal(fs.existsSync(ddlPath), true, 'Debe existir backend/prisma/migrations_manual/spec028_ddl_zero_data_loss.sql');

      const sql = fs.readFileSync(ddlPath, 'utf8');

      // Sin sentencias destructivas
      assert.equal(/\bDROP\b/i.test(sql), false, 'El DDL Zero Data Loss no debe contener DROP');
      assert.equal(/\bTRUNCATE\b/i.test(sql), false, 'El DDL Zero Data Loss no debe contener TRUNCATE');

      // Idempotencia estructural
      assert.match(sql, /ALTER\s+TABLE\s+"Usuario"\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+"tokenVersion"/i);
      assert.match(sql, /ALTER\s+TABLE\s+"Cita"\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+"notas"/i);
      assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"LogAuditoriaClinica"/i);
      assert.match(sql, /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"ConfiguracionRecordatorio"/i);

      // 3 índices obligatorios en LogAuditoriaClinica
      assert.match(sql, /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+"LogAuditoriaClinica_recurso_recursoId_idx"/i);
      assert.match(sql, /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+"LogAuditoriaClinica_creadoEn_idx"/i);
      assert.match(sql, /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+"LogAuditoriaClinica_usuarioId_idx"/i);

      // RLS habilitado
      assert.match(sql, /ALTER\s+TABLE\s+"LogAuditoriaClinica"\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
      assert.match(sql, /ALTER\s+TABLE\s+"ConfiguracionRecordatorio"\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
    });

    test('extrae dinámicamente la versión de scripts/testCacheBusting.js y confirma coincidencia exacta en panel/agenda.html, modal-datos-pago y recordatoriosConfig.js', () => {
      const cacheBustScript = path.join(ROOT_DIR, 'scripts/testCacheBusting.js');
      const res = spawnSync(process.execPath, [cacheBustScript], {
        cwd: ROOT_DIR,
        encoding: 'utf8'
      });

      assert.equal(
        res.status,
        0,
        `scripts/testCacheBusting.js falló (código ${res.status}):\n${res.stdout}\n${res.stderr}`
      );
      const matchVersion = res.stdout.match(/Versión única:\s*(\d+\.\d+(?:\.\d+)?)\b/);
      assert.ok(matchVersion, `No se pudo extraer Versión única de testCacheBusting.js:\n${res.stdout}`);

      const versionActual = matchVersion[1];
      const versionRegexEsc = versionActual.replace(/\./g, '\\.');

      // Coincidencia exacta en panel/agenda.html
      const agendaHtml = leerArchivo('panel/agenda.html');
      const refsAgendaHtml = [
        `/panel/css/panel.css?v=${versionActual}`,
        `/panel/js/config.js?v=${versionActual}`,
        `/panel/js/audio.js?v=${versionActual}`,
        `/panel/js/whatsapp.js?v=${versionActual}`,
        `/panel/js/pagos/index.js?v=${versionActual}`,
        `/panel/js/agenda/index.js?v=${versionActual}`,
        `/panel/js/app.js?v=${versionActual}`
      ];
      for (const ref of refsAgendaHtml) {
        assert.ok(
          agendaHtml.includes(ref),
          `panel/agenda.html debe incluir la referencia versionada exacta "${ref}"`
        );
      }

      // Coincidencia exacta en panel/js/agenda/index.js y recordatoriosConfig.js
      const agendaIndexJs = leerArchivo('panel/js/agenda/index.js');
      assert.match(
        agendaIndexJs,
        new RegExp(`\\.\\/ui\\/recordatoriosConfig\\.js\\?v=${versionRegexEsc}`)
      );

      const recordatoriosConfigJs = leerArchivo('panel/js/agenda/ui/recordatoriosConfig.js');
      assert.match(
        recordatoriosConfigJs,
        new RegExp(`modalLoader\\.js\\?v=${versionRegexEsc}`)
      );
      assert.match(
        recordatoriosConfigJs,
        new RegExp(`toastManager\\.js\\?v=${versionRegexEsc}`)
      );
      assert.match(
        recordatoriosConfigJs,
        new RegExp(`idleTimer\\.js\\?v=${versionRegexEsc}`)
      );

      // Coincidencia exacta en cargador de modal-datos-pago (panel/js/pagos/actions/modal.js) + partial existe
      const pagosModalJs = leerArchivo('panel/js/pagos/actions/modal.js');
      assert.match(pagosModalJs, /modal-datos-pago\.html/);
      assert.match(
        pagosModalJs,
        new RegExp(`modalLoader\\.js\\?v=${versionRegexEsc}`)
      );
      assert.match(
        pagosModalJs,
        new RegExp(`auditoria\\.js\\?v=${versionRegexEsc}`)
      );
      assert.equal(
        fs.existsSync(path.join(ROOT_DIR, 'panel/partials/modals/modal-datos-pago.html')),
        true,
        'Debe existir panel/partials/modals/modal-datos-pago.html'
      );
    });
  });
});
