/**
 * backend/scripts/testRecordatoriosConfigSpec028.js
 *
 * Suite TDD (Spec 028 - Tarea T4):
 * - RF-4: Esquema Zod `configRecordatorioSchema` (validación estricta y payloads adversarios ASR = 0%),
 *         servicio `recordatorioConfigService.js` (defaults y resiliencia ante errores P1xxx),
 *         endpoints autenticados `GET`/`PUT /api/configuracion/recordatorios`,
 *         y sincronización en `emailService.js` (`construirBloquePoliticasEmail` + `enviarConfirmacionPaciente` con `escapeHtml`).
 * - RF-2: Auditoría `ACTUALIZACION_RECORDATORIOS` en `LogAuditoriaClinica` sin texto libre ni PII/PHI.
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
const app = require('../src/index');
const prisma = require('../src/config/db');
const validators = require('../src/utils/validators');
const recordatorioConfigService = require('../src/services/recordatorioConfigService');
const emailService = require('../src/services/emailService');
const { obtenerTokenPruebaAdmin } = require('./helpers/testAuthHelper');

describe('Spec 028 - T4: Políticas de Recordatorios (RF-4), Auditoría (RF-2) y Correo Dinámico', () => {
  let server = null;
  let baseUrl = '';
  let token = '';
  let estadoInicialConfig = null;
  const testStartTime = new Date();

  const CONFIG_VALIDA_BASE = {
    tiempoPuntualidadMinutos: 10,
    politicaCancelacion: 'Por respeto a tu espacio terapéutico, agradecemos avisar cambios con 24 horas de anticipación.',
    incluirPuntualidadEmail: true,
    incluirPuntualidadWhatsapp: true,
    incluirPoliticaEmail: true,
    incluirPoliticaWhatsapp: false
  };

  before(async () => {
    estadoInicialConfig = await prisma.configuracionRecordatorio.findFirst({
      orderBy: { id: 'asc' }
    });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
    token = await obtenerTokenPruebaAdmin({ expiresIn: '1h' });
  });

  after(async () => {
    try {
      await prisma.logAuditoriaClinica.deleteMany({
        where: {
          accion: 'ACTUALIZACION_RECORDATORIOS',
          creadoEn: { gte: testStartTime }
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
    } finally {
      await prisma.$disconnect();
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
    }
  });

  // --------------------------------------------------------------------------
  // 1. Pruebas unitarias Zod: configRecordatorioSchema
  // --------------------------------------------------------------------------
  test('RF-4: configRecordatorioSchema valida minutos permitidos, política segura y 4 booleanos estrictos', () => {
    const { configRecordatorioSchema } = validators;
    assert.ok(configRecordatorioSchema, 'configRecordatorioSchema debe estar exportado en validators.js');

    for (const minutos of [0, 5, 10, 15, '0', '5', '10', '15']) {
      const parsed = configRecordatorioSchema.safeParse({
        ...CONFIG_VALIDA_BASE,
        tiempoPuntualidadMinutos: minutos
      });
      assert.equal(parsed.success, true, `Debe aceptar tiempoPuntualidadMinutos=${String(minutos)}`);
      assert.equal(parsed.data.tiempoPuntualidadMinutos, Number(minutos));
    }

    // Política vacía o con espacios debe normalizarse a ''
    const conVacia = configRecordatorioSchema.safeParse({
      ...CONFIG_VALIDA_BASE,
      politicaCancelacion: '   '
    });
    assert.equal(conVacia.success, true);
    assert.equal(conVacia.data.politicaCancelacion, '');

    // Política nula u omitida se normaliza a ''
    const conNull = configRecordatorioSchema.safeParse({
      ...CONFIG_VALIDA_BASE,
      politicaCancelacion: null
    });
    assert.equal(conNull.success, true);
    assert.equal(conNull.data.politicaCancelacion, '');
  });

  test('RF-4 (Adversario ASR = 0%): configRecordatorioSchema rechaza XSS, tags HTML, fórmulas CSV, longitud > 600 y tipos inválidos', () => {
    const { configRecordatorioSchema } = validators;
    assert.ok(configRecordatorioSchema, 'configRecordatorioSchema debe estar exportado en validators.js');

    const payloadsAdversariosPolitica = [
      '<script>alert(1)</script>',
      'Política con <img src=x onerror=alert(1)>',
      '<svg onload=alert(1)>',
      'onload=alert(1)',
      'onerror=prompt(document.cookie)',
      '<iframe src="https://evil.test"></iframe>',
      'Texto con {llaves} peligrosas',
      'Texto con < o > aislado',
      '=CMD|"/C calc"!A0',
      '+SUM(1,2)',
      '-1+1',
      '@IMPORTXML("https://evil.test")',
      'A'.repeat(601)
    ];

    for (const payload of payloadsAdversariosPolitica) {
      const res = configRecordatorioSchema.safeParse({
        ...CONFIG_VALIDA_BASE,
        politicaCancelacion: payload
      });
      assert.equal(res.success, false, `Debe rechazar politicaCancelacion adversaria: ${payload}`);
    }

    // Tiempos inválidos
    for (const invalido of [1, 3, 7, 20, 99, -5, 5.5, 'abc', '', null, undefined, true, false]) {
      const res = configRecordatorioSchema.safeParse({
        ...CONFIG_VALIDA_BASE,
        tiempoPuntualidadMinutos: invalido
      });
      assert.equal(res.success, false, `Debe rechazar tiempoPuntualidadMinutos=${String(invalido)}`);
    }

    // Booleanos estrictos (rechazar strings, números, null)
    for (const campo of [
      'incluirPuntualidadEmail',
      'incluirPuntualidadWhatsapp',
      'incluirPoliticaEmail',
      'incluirPoliticaWhatsapp'
    ]) {
      for (const badVal of ['true', 'false', 1, 0, null, undefined]) {
        const res = configRecordatorioSchema.safeParse({
          ...CONFIG_VALIDA_BASE,
          [campo]: badVal
        });
        assert.equal(res.success, false, `Debe rechazar ${campo}=${String(badVal)} no booleano`);
      }
    }
  });

  // --------------------------------------------------------------------------
  // 2. Servicio recordatorioConfigService.js
  // --------------------------------------------------------------------------
  test('RF-4: recordatorioConfigService exporta defaults seguros y hace fallback ante error de conexión P1xxx', async () => {
    const {
      DEFAULT_CONFIG_RECORDATORIO,
      obtenerConfigRecordatorio
    } = recordatorioConfigService;

    assert.ok(DEFAULT_CONFIG_RECORDATORIO, 'Debe exportar DEFAULT_CONFIG_RECORDATORIO');
    assert.equal(DEFAULT_CONFIG_RECORDATORIO.id, null);
    assert.equal(DEFAULT_CONFIG_RECORDATORIO.tiempoPuntualidadMinutos, 5);
    assert.equal(
      DEFAULT_CONFIG_RECORDATORIO.politicaCancelacion,
      'Si necesitas reagendar, te solicitamos notificar con al menos 24 horas de anticipación.'
    );
    assert.equal(DEFAULT_CONFIG_RECORDATORIO.incluirPuntualidadEmail, true);
    assert.equal(DEFAULT_CONFIG_RECORDATORIO.incluirPuntualidadWhatsapp, true);
    assert.equal(DEFAULT_CONFIG_RECORDATORIO.incluirPoliticaEmail, true);
    assert.equal(DEFAULT_CONFIG_RECORDATORIO.incluirPoliticaWhatsapp, true);

    const mockPrismaCaido = {
      configuracionRecordatorio: {
        findFirst: async () => {
          const err = new Error("Can't reach database server");
          err.code = 'P1001';
          throw err;
        }
      }
    };

    const fallback = await obtenerConfigRecordatorio(mockPrismaCaido);
    assert.equal(fallback.id, null);
    assert.equal(fallback.tiempoPuntualidadMinutos, 5);
    assert.equal(fallback.politicaCancelacion, DEFAULT_CONFIG_RECORDATORIO.politicaCancelacion);
    assert.equal(fallback.incluirPuntualidadEmail, true);

    // Crear singleton si la tabla está vacía y actualizar si ya existe (mocks)
    let filaMemoria = null;
    const mockDbCrud = {
      configuracionRecordatorio: {
        findFirst: async () => filaMemoria,
        create: async ({ data }) => {
          filaMemoria = { id: 1, ...data, actualizadoEn: new Date() };
          return filaMemoria;
        },
        update: async ({ where, data }) => {
          assert.equal(where.id, 1);
          filaMemoria = { ...filaMemoria, ...data, actualizadoEn: new Date() };
          return filaMemoria;
        }
      }
    };

    const creadaInicial = await obtenerConfigRecordatorio(mockDbCrud);
    assert.equal(creadaInicial.id, 1);
    assert.equal(creadaInicial.tiempoPuntualidadMinutos, 5);

    const { actualizarConfigRecordatorio } = recordatorioConfigService;
    const actualizadaMock = await actualizarConfigRecordatorio(
      { ...CONFIG_VALIDA_BASE, tiempoPuntualidadMinutos: 15 },
      mockDbCrud
    );
    assert.equal(actualizadaMock.id, 1);
    assert.equal(actualizadaMock.tiempoPuntualidadMinutos, 15);
  });

  // --------------------------------------------------------------------------
  // 3. Endpoints HTTP GET/PUT /api/configuracion/recordatorios y Auditoría
  // --------------------------------------------------------------------------
  test('RF-4: GET y PUT /api/configuracion/recordatorios exigen autenticación JWT (401 sin token o revocado)', async () => {
    const resGet = await fetch(`${baseUrl}/api/configuracion/recordatorios`);
    assert.equal(resGet.status, 401);

    const resPut = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(CONFIG_VALIDA_BASE)
    });
    assert.equal(resPut.status, 401);

    const tokenRevocado = jwt.sign(
      { id: 1, email: 'revocado@psicolau.test', tokenVersion: 0 },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const resRevocado = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
      headers: { Authorization: `Bearer ${tokenRevocado}` }
    });
    assert.equal(resRevocado.status, 401);
  });

  test('RF-4 y RF-2: GET/PUT /api/configuracion/recordatorios persisten cambios, bloquean ataques (400) y auditan sin texto libre', async () => {
    // 1. GET inicial (crea singleton si no existe o devuelve existente)
    const resGetInicial = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(resGetInicial.status, 200);
    const bodyGetInicial = await resGetInicial.json();
    assert.equal(bodyGetInicial.success, true);
    assert.ok(bodyGetInicial.data);
    assert.ok([0, 5, 10, 15].includes(bodyGetInicial.data.tiempoPuntualidadMinutos));

    // 2. PUT válido
    const payloadUpdate = {
      tiempoPuntualidadMinutos: 15,
      politicaCancelacion: 'Aviso previo mínimo de 24 horas para reprogramación sin costo.',
      incluirPuntualidadEmail: true,
      incluirPuntualidadWhatsapp: false,
      incluirPoliticaEmail: true,
      incluirPoliticaWhatsapp: true
    };

    const resPut = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payloadUpdate)
    });
    assert.equal(resPut.status, 200);
    const bodyPut = await resPut.json();
    assert.equal(bodyPut.success, true);
    assert.equal(bodyPut.data.tiempoPuntualidadMinutos, 15);
    assert.equal(bodyPut.data.politicaCancelacion, payloadUpdate.politicaCancelacion);
    assert.equal(bodyPut.data.incluirPuntualidadEmail, true);
    assert.equal(bodyPut.data.incluirPuntualidadWhatsapp, false);
    assert.equal(bodyPut.data.incluirPoliticaEmail, true);
    assert.equal(bodyPut.data.incluirPoliticaWhatsapp, true);
    assert.ok(Number.isInteger(bodyPut.data.id) && bodyPut.data.id > 0);

    // 3. Verificar en GET posterior
    const resGetDespues = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(resGetDespues.status, 200);
    const bodyGetDespues = await resGetDespues.json();
    assert.equal(bodyGetDespues.data.tiempoPuntualidadMinutos, 15);
    assert.equal(bodyGetDespues.data.politicaCancelacion, payloadUpdate.politicaCancelacion);
    assert.equal(bodyGetDespues.data.incluirPuntualidadWhatsapp, false);

    // 4. Verificar bitácora NOM-004 (RF-2) sin texto libre de politicaCancelacion
    const auditLog = await prisma.logAuditoriaClinica.findFirst({
      where: {
        accion: 'ACTUALIZACION_RECORDATORIOS',
        recurso: 'ConfiguracionRecordatorio',
        recursoId: bodyPut.data.id,
        creadoEn: { gte: testStartTime }
      },
      orderBy: { creadoEn: 'desc' }
    });
    assert.ok(auditLog, 'Debe registrarse ACTUALIZACION_RECORDATORIOS en LogAuditoriaClinica');
    assert.ok(auditLog.detalles, 'La auditoría debe incluir detalles metadatos');
    assert.equal(
      auditLog.detalles.includes('reprogramación sin costo'),
      false,
      'LogAuditoriaClinica no debe almacenar texto libre de politicaCancelacion'
    );
    const detallesParsed = JSON.parse(auditLog.detalles);
    assert.deepEqual(detallesParsed, {
      tiempoPuntualidadMinutos: 15,
      incluirPuntualidadEmail: true,
      incluirPuntualidadWhatsapp: false,
      incluirPoliticaEmail: true,
      incluirPoliticaWhatsapp: true
    });

    // 5. Payloads adversarios vía HTTP PUT -> 400 sin alterar BD
    const ataquesHttp = [
      { ...payloadUpdate, politicaCancelacion: '<script>alert(1)</script>' },
      { ...payloadUpdate, politicaCancelacion: 'onload=alert(1)' },
      { ...payloadUpdate, politicaCancelacion: '=CMD|"/C calc"!A0' },
      { ...payloadUpdate, tiempoPuntualidadMinutos: 99 }
    ];

    for (const ataque of ataquesHttp) {
      const resAtaque = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(ataque)
      });
      assert.equal(resAtaque.status, 400, 'El endpoint PUT debe rechazar payloads adversarios con HTTP 400');
      const bodyAtaque = await resAtaque.json();
      assert.equal(bodyAtaque.success, false);
    }

    // Confirmar integridad intacta tras ataques
    const resCheckIntact = await fetch(`${baseUrl}/api/configuracion/recordatorios`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const bodyIntact = await resCheckIntact.json();
    assert.equal(bodyIntact.data.politicaCancelacion, payloadUpdate.politicaCancelacion);
    assert.equal(bodyIntact.data.tiempoPuntualidadMinutos, 15);
  });

  // --------------------------------------------------------------------------
  // 4. Sincronización y escape HTML en emailService.js
  // --------------------------------------------------------------------------
  test('RF-4: construirBloquePoliticasEmail respeta flags, valores vacíos y escapa HTML (ASR = 0%)', () => {
    const { construirBloquePoliticasEmail } = emailService;
    assert.equal(typeof construirBloquePoliticasEmail, 'function', 'construirBloquePoliticasEmail debe exportarse');

    // Ambos activos
    const bloqueCompleto = construirBloquePoliticasEmail({
      tiempoPuntualidadMinutos: 10,
      politicaCancelacion: 'Avisar con 24 horas.',
      incluirPuntualidadEmail: true,
      incluirPoliticaEmail: true
    });
    assert.ok(bloqueCompleto.includes('10 minutos'));
    assert.ok(bloqueCompleto.includes('Avisar con 24 horas.'));
    assert.ok(bloqueCompleto.includes('#FDFBF9'));
    assert.ok(bloqueCompleto.includes('#1E94A8'));
    assert.ok(bloqueCompleto.includes('#EC5E86'));

    // Ambos desactivados -> ''
    assert.equal(
      construirBloquePoliticasEmail({
        tiempoPuntualidadMinutos: 10,
        politicaCancelacion: 'Avisar con 24 horas.',
        incluirPuntualidadEmail: false,
        incluirPoliticaEmail: false
      }),
      ''
    );

    // Minutos en 0 y política vacía -> ''
    assert.equal(
      construirBloquePoliticasEmail({
        tiempoPuntualidadMinutos: 0,
        politicaCancelacion: '   ',
        incluirPuntualidadEmail: true,
        incluirPoliticaEmail: true
      }),
      ''
    );

    // Solo puntualidad activa (política desactivada o vacía)
    const soloPuntualidad = construirBloquePoliticasEmail({
      tiempoPuntualidadMinutos: 5,
      politicaCancelacion: 'Texto oculto',
      incluirPuntualidadEmail: true,
      incluirPoliticaEmail: false
    });
    assert.ok(soloPuntualidad.includes('5 minutos'));
    assert.equal(soloPuntualidad.includes('Texto oculto'), false);

    // Defensa en profundidad escapeHtml ante HTML/XSS en configOverride
    const bloqueEscapado = construirBloquePoliticasEmail({
      tiempoPuntualidadMinutos: 5,
      politicaCancelacion: '<script>alert("xss")</script> & "reagenda"',
      incluirPuntualidadEmail: true,
      incluirPoliticaEmail: true
    });
    assert.equal(bloqueEscapado.includes('<script>'), false);
    assert.ok(bloqueEscapado.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &quot;reagenda&quot;'));
  });

  test('RF-4: enviarConfirmacionPaciente inyecta políticas dinámicas desde BD o configOverride y conserva saludo/WhatsApp', async () => {
    const { enviarConfirmacionPaciente } = emailService;

    // 1. Desde BD actual (15 min + política guardada en test anterior)
    const resDesdeBd = await enviarConfirmacionPaciente(
      'paciente.correo@test.com',
      'Sofía Martínez',
      new Date('2026-12-20T17:00:00.000Z')
    );
    assert.equal(resDesdeBd.success, true);
    assert.equal(resDesdeBd.simulated, true);
    assert.ok(resDesdeBd.html.includes('Hola <strong>Sofía Martínez</strong>'));
    assert.ok(resDesdeBd.html.includes('https://wa.me/525539268393'));
    assert.ok(resDesdeBd.html.includes('15 minutos'));
    assert.ok(resDesdeBd.html.includes('Aviso previo mínimo de 24 horas para reprogramación sin costo.'));

    // 2. Con configOverride malicioso (verifica escapeHtml integrado) y flags apagados
    const resOverrideEscapado = await enviarConfirmacionPaciente(
      'paciente.correo@test.com',
      'Sofía Martínez',
      new Date('2026-12-20T17:00:00.000Z'),
      {
        tiempoPuntualidadMinutos: 10,
        politicaCancelacion: '<img src=x onerror=alert(1)>',
        incluirPuntualidadEmail: true,
        incluirPoliticaEmail: true
      }
    );
    assert.equal(resOverrideEscapado.html.includes('<img src=x'), false);
    assert.ok(resOverrideEscapado.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(resOverrideEscapado.html.includes('10 minutos'));

    const resSinBloque = await enviarConfirmacionPaciente(
      'paciente.correo@test.com',
      'Sofía Martínez',
      new Date('2026-12-20T17:00:00.000Z'),
      {
        tiempoPuntualidadMinutos: 0,
        politicaCancelacion: '',
        incluirPuntualidadEmail: true,
        incluirPoliticaEmail: true
      }
    );
    assert.equal(resSinBloque.html.includes('Lineamientos de tu Sesión'), false);
    assert.ok(resSinBloque.html.includes('Hola <strong>Sofía Martínez</strong>'));
  });
});
