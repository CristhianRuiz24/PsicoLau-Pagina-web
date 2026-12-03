/**
 * backend/scripts/testCifradoNotasCitasSpec028.js
 *
 * Suite TDD (Spec 028 - Tarea T3):
 * - RF-3: Cifrado transparente AES-256-GCM de Cita.notas (cifrarCita / descifrarCita),
 *         separación estructural de Cita.categoria ([BLOQUEO], [GRUPAL], [EVALUACION], null),
 *         fallback de series sin serieId y migración Zero Data Loss (§6.11).
 * - RF-2: Auditoría LECTURA_AGENDA en LogAuditoriaClinica sin PII/PHI.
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

const app = require('../src/index');
const prisma = require('../src/config/db');
const cryptoUtils = require('../src/utils/crypto');
const agendaHelpers = require('../src/utils/agendaHelpers');
const { obtenerTokenPruebaAdmin } = require('./helpers/testAuthHelper');

describe('Spec 028 - T3: Cifrado transparente de Cita.notas (RF-3), LECTURA_AGENDA (RF-2) y Migración Zero Data Loss', () => {
  let server = null;
  let baseUrl = '';
  let token = '';
  const createdPacienteIds = [];
  const createdCitaIds = [];
  const testStartTime = new Date();

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://localhost:${server.address().port}`;
    token = await obtenerTokenPruebaAdmin({ expiresIn: '1h' });
  });

  after(async () => {
    try {
      if (createdCitaIds.length > 0) {
        await prisma.logNotificacion.deleteMany({
          where: { citaId: { in: createdCitaIds } }
        }).catch(() => {});
        await prisma.cita.deleteMany({
          where: { id: { in: createdCitaIds } }
        }).catch(() => {});
      }
      if (createdPacienteIds.length > 0) {
        await prisma.cita.deleteMany({
          where: { pacienteId: { in: createdPacienteIds } }
        }).catch(() => {});
        await prisma.paciente.deleteMany({
          where: { id: { in: createdPacienteIds } }
        }).catch(() => {});
      }
      await prisma.logAuditoriaClinica.deleteMany({
        where: {
          accion: 'LECTURA_AGENDA',
          creadoEn: { gte: testStartTime }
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
  // 1. Pruebas unitarias de crypto.js: cifrarCita y descifrarCita
  // --------------------------------------------------------------------------
  test('RF-3: cifrarCita cifra notas con AES-256-GCM, normaliza vacíos a null y evita doble cifrado', () => {
    const { cifrarCita, descifrar, esCifrado } = cryptoUtils;
    assert.equal(typeof cifrarCita, 'function', 'cifrarCita debe estar exportada en crypto.js');

    const cifrada = cifrarCita({
      pacienteId: 10,
      categoria: '[EVALUACION]',
      notas: 'Evaluación neuropsicológica con foco en atención'
    });
    assert.equal(cifrada.pacienteId, 10);
    assert.equal(cifrada.categoria, '[EVALUACION]');
    assert.equal(esCifrado(cifrada.notas), true);
    assert.equal(descifrar(cifrada.notas), 'Evaluación neuropsicológica con foco en atención');

    // No debe cifrar dos veces
    const recifrada = cifrarCita({ notas: cifrada.notas });
    assert.equal(recifrada.notas, cifrada.notas);

    // Vacíos, null y undefined -> null
    assert.equal(cifrarCita({ notas: '' }).notas, null);
    assert.equal(cifrarCita({ notas: '   ' }).notas, null);
    assert.equal(cifrarCita({ notas: null }).notas, null);
    assert.equal(cifrarCita({ notas: undefined }).notas, null);
    assert.equal(cifrarCita({ categoria: '[BLOQUEO]' }).notas, null);
  });

  test('RF-3: descifrarCita descifra notas y paciente, tolera texto plano en strict=false y rechaza en strict=true', () => {
    const { cifrarCita, cifrarPaciente, descifrarCita } = cryptoUtils;
    assert.equal(typeof descifrarCita, 'function', 'descifrarCita debe estar exportada en crypto.js');

    assert.equal(descifrarCita(null), null);
    assert.equal(descifrarCita(undefined), null);

    const pacienteCifrado = cifrarPaciente({
      nombre: 'Elena Test Cita',
      email: 'elena.cita.t3@psicolau.test',
      telefono: '+52 55 1234 5678',
      enlaceZoom: 'https://zoom.us/j/123456789'
    });

    const citaCifrada = {
      id: 99,
      categoria: null,
      ...cifrarCita({ notas: 'Motivo confidencial: duelo laboral' }),
      paciente: pacienteCifrado
    };

    const descifrada = descifrarCita(citaCifrada);
    assert.equal(descifrada.notas, 'Motivo confidencial: duelo laboral');
    assert.equal(descifrada.paciente.nombre, 'Elena Test Cita');
    assert.equal(descifrada.paciente.email, 'elena.cita.t3@psicolau.test');
    assert.equal(descifrada.paciente.telefono, '+52 55 1234 5678');
    assert.equal(descifrada.paciente.enlaceZoom, 'https://zoom.us/j/123456789');

    // Retrocompatibilidad strict: false con texto plano legado (incluso con ':')
    const citaLegada = {
      id: 100,
      notas: 'Horario: 10:30: confirmar asistencia',
      paciente: pacienteCifrado
    };
    const descLegada = descifrarCita(citaLegada);
    assert.equal(descLegada.notas, 'Horario: 10:30: confirmar asistencia');
    assert.equal(descLegada.paciente.nombre, 'Elena Test Cita');

    // Modo estricto rechaza texto plano
    assert.throws(() => {
      descifrarCita(citaLegada, { strict: true });
    });
  });

  // --------------------------------------------------------------------------
  // 2. Pruebas unitarias de agendaHelpers.js
  // --------------------------------------------------------------------------
  test('RF-3: separarCategoriaYNotas y normalizarNombresYCategorias separan etiqueta estructural y notas limpias', () => {
    const { separarCategoriaYNotas, normalizarNombresYCategorias } = agendaHelpers;
    assert.equal(typeof separarCategoriaYNotas, 'function', 'separarCategoriaYNotas debe estar exportado en agendaHelpers.js');

    assert.deepEqual(separarCategoriaYNotas('[BLOQUEO] Almuerzo clínico'), {
      categoriaEstructural: '[BLOQUEO]',
      notasLimpias: 'Almuerzo clínico'
    });
    assert.deepEqual(separarCategoriaYNotas('[BLOQUEO]'), {
      categoriaEstructural: '[BLOQUEO]',
      notasLimpias: null
    });
    assert.deepEqual(separarCategoriaYNotas('[GRUPAL] Taller Habilidades (Sesión 1/4)'), {
      categoriaEstructural: '[GRUPAL]',
      notasLimpias: 'Taller Habilidades (Sesión 1/4)'
    });
    assert.deepEqual(separarCategoriaYNotas('[evaluacion] Diagnóstico integral'), {
      categoriaEstructural: '[EVALUACION]',
      notasLimpias: 'Diagnóstico integral'
    });
    assert.deepEqual(separarCategoriaYNotas('Seguimiento semanal'), {
      categoriaEstructural: null,
      notasLimpias: 'Seguimiento semanal'
    });
    assert.deepEqual(separarCategoriaYNotas(''), {
      categoriaEstructural: null,
      notasLimpias: null
    });
    assert.deepEqual(separarCategoriaYNotas(null), {
      categoriaEstructural: null,
      notasLimpias: null
    });

    // Compatibilidad de normalizarNombresYCategorias + nuevos campos
    const normEval = normalizarNombresYCategorias({
      nombre: '[EVALUACION] Sofía López',
      notas: '[BLOQUEO] Intento de inyección de tipo',
      eraBloqueo: false,
      eraGrupal: false,
      eraEvaluacion: true
    });
    assert.equal(normEval.nombreFinal, 'Sofía López');
    assert.equal(normEval.categoriaEstructural, '[EVALUACION]');
    assert.equal(normEval.notasLimpias, 'Intento de inyección de tipo');
    assert.equal(normEval.categoriaFinal, '[EVALUACION] Intento de inyección de tipo');

    // Preservación de notasExistentes si notas y categoria vienen undefined
    const normPreservada = normalizarNombresYCategorias({
      nombre: 'Sofía López',
      eraBloqueo: false,
      eraGrupal: false,
      eraEvaluacion: true,
      categoriaExistente: '[EVALUACION]',
      notasExistentes: 'Nota existente cifrada previamente'
    });
    assert.equal(normPreservada.categoriaEstructural, '[EVALUACION]');
    assert.equal(normPreservada.notasLimpias, 'Nota existente cifrada previamente');
  });

  // --------------------------------------------------------------------------
  // 3. Pruebas de integración en agendaController.js sobre Supabase Dev
  // --------------------------------------------------------------------------
  test('RF-3 & RF-2: crear, leer, editar, actualizar estados y cancelar citas cifrando Cita.notas y auditando LECTURA_AGENDA', async () => {
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };
    const emailPaciente = `spec028.t3.${Date.now()}@local.com`;
    const secretoClinico = 'Crisis de ansiedad laboral y conflicto familiar T3';

    // A. Crear evaluación recurrente (2 sesiones) enviando notas con prefijo [EVALUACION]
    const resCrear = await fetch(`${baseUrl}/api/agenda/citas`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        nombre: 'Paciente Confidencial T3',
        email: emailPaciente,
        telefono: '+52 55 8899 0011',
        fechaHora: '2026-11-10T16:00:00.000Z',
        categoria: `[EVALUACION] ${secretoClinico}`,
        notas: `[EVALUACION] ${secretoClinico}`,
        monto: 4000,
        repeticiones: 2,
        frecuencia: 'SEMANAL'
      })
    });
    assert.equal(resCrear.status, 201);
    const dataCrear = await resCrear.json();
    assert.equal(dataCrear.success, true);
    if (dataCrear.data?.pacienteId) createdPacienteIds.push(dataCrear.data.pacienteId);
    if (dataCrear.data?.id) createdCitaIds.push(dataCrear.data.id);
    assert.equal(dataCrear.data.categoria, '[EVALUACION]');
    assert.equal(dataCrear.data.notas, secretoClinico);
    assert.equal(dataCrear.data.paciente.nombre, 'Paciente Confidencial T3');

    const citasDb = await prisma.cita.findMany({
      where: { serieId: dataCrear.data.serieId },
      orderBy: { fechaHora: 'asc' }
    });
    assert.equal(citasDb.length, 2);
    citasDb.forEach((c) => {
      if (!createdCitaIds.includes(c.id)) createdCitaIds.push(c.id);
    });

    // Verificar reposo cifrado AES-256-GCM en PostgreSQL con IV distinto por fila
    assert.equal(citasDb[0].categoria, '[EVALUACION]');
    assert.equal(citasDb[1].categoria, '[EVALUACION]');
    assert.equal(cryptoUtils.esCifrado(citasDb[0].notas), true);
    assert.equal(cryptoUtils.esCifrado(citasDb[1].notas), true);
    assert.notEqual(citasDb[0].notas, citasDb[1].notas, 'Cada cita debe usar su propio IV aleatorio');
    assert.equal(citasDb[0].notas.includes('ansiedad'), false);

    // B. Crear cita individual enviando texto libre solo en campo legado `categoria`
    const resCrearInd = await fetch(`${baseUrl}/api/agenda/citas`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        nombre: 'Paciente Confidencial T3',
        email: emailPaciente,
        fechaHora: '2026-11-24T16:00:00.000Z',
        categoria: 'Nota enviada por caller legado en categoria',
        monto: 600
      })
    });
    assert.equal(resCrearInd.status, 201);
    const dataCrearInd = await resCrearInd.json();
    createdCitaIds.push(dataCrearInd.data.id);
    assert.equal(dataCrearInd.data.categoria, null);
    assert.equal(dataCrearInd.data.notas, 'Nota enviada por caller legado en categoria');

    const citaIndDb = await prisma.cita.findUnique({ where: { id: dataCrearInd.data.id } });
    assert.equal(citaIndDb.categoria, null);
    assert.equal(cryptoUtils.esCifrado(citaIndDb.notas), true);
    assert.equal(cryptoUtils.descifrar(citaIndDb.notas), 'Nota enviada por caller legado en categoria');

    // C. GET /api/agenda/citas devuelve todo descifrado y registra LECTURA_AGENDA sin PII
    const resGet = await fetch(`${baseUrl}/api/agenda/citas`, { headers: authHeaders });
    assert.equal(resGet.status, 200);
    const dataGet = await resGet.json();
    const citaEnGet = dataGet.data.find((c) => c.id === citasDb[0].id);
    assert.ok(citaEnGet);
    assert.equal(citaEnGet.categoria, '[EVALUACION]');
    assert.equal(citaEnGet.notas, secretoClinico);
    assert.equal(citaEnGet.paciente.nombre, 'Paciente Confidencial T3');

    const logLectura = await prisma.logAuditoriaClinica.findFirst({
      where: {
        accion: 'LECTURA_AGENDA',
        creadoEn: { gte: testStartTime }
      },
      orderBy: { id: 'desc' }
    });
    assert.ok(logLectura, 'Debe registrar auditoría LECTURA_AGENDA');
    assert.equal(logLectura.recurso, 'Cita');
    const detallesLog = JSON.parse(logLectura.detalles);
    assert.equal(typeof detallesLog.totalCitas, 'number');
    assert.ok(detallesLog.totalCitas >= 3);
    assert.equal(JSON.stringify(logLectura).includes(secretoClinico), false);
    assert.equal(JSON.stringify(logLectura).includes('Paciente Confidencial T3'), false);

    // D. PUT SOLO_ESTA modificando solo color -> debe preservar notas cifradas existentes
    const resEditColor = await fetch(`${baseUrl}/api/agenda/citas/${citasDb[0].id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        nombre: 'Paciente Confidencial T3',
        color: '#6366f1',
        alcance: 'SOLO_ESTA'
      })
    });
    assert.equal(resEditColor.status, 200);
    const dataEditColor = await resEditColor.json();
    assert.equal(dataEditColor.data.categoria, '[EVALUACION]');
    assert.equal(dataEditColor.data.notas, secretoClinico);

    // E. PUT ESTA_Y_SIGUIENTES actualizando notas -> propaga cifrado y conserva [EVALUACION]
    const nuevaNotaSerie = 'Actualización confidencial propagada en serie T3';
    const resEditSerie = await fetch(`${baseUrl}/api/agenda/citas/${citasDb[0].id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        nombre: 'Paciente Confidencial T3',
        notas: nuevaNotaSerie,
        alcance: 'ESTA_Y_SIGUIENTES'
      })
    });
    assert.equal(resEditSerie.status, 200);
    const dataEditSerie = await resEditSerie.json();
    assert.equal(dataEditSerie.data.categoria, '[EVALUACION]');
    assert.equal(dataEditSerie.data.notas, nuevaNotaSerie);

    const serieActualizadaDb = await prisma.cita.findMany({
      where: { id: { in: [citasDb[0].id, citasDb[1].id] } }
    });
    for (const row of serieActualizadaDb) {
      assert.equal(row.categoria, '[EVALUACION]');
      assert.equal(cryptoUtils.esCifrado(row.notas), true);
      assert.equal(cryptoUtils.descifrar(row.notas), nuevaNotaSerie);
    }

    // F. PUT SOLO_ESTA limpiando notas -> Cita.notas debe quedar null
    const resLimpiar = await fetch(`${baseUrl}/api/agenda/citas/${citaIndDb.id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        nombre: 'Paciente Confidencial T3',
        notas: '',
        alcance: 'SOLO_ESTA'
      })
    });
    assert.equal(resLimpiar.status, 200);
    const dataLimpiar = await resLimpiar.json();
    assert.equal(dataLimpiar.data.notas, null);
    const citaIndLimpiadaDb = await prisma.cita.findUnique({ where: { id: citaIndDb.id } });
    assert.equal(citaIndLimpiadaDb.notas, null);

    // G. PATCH estado, pago, monto y cancelar devuelven cita descifrada con paciente descifrado
    const resEstado = await fetch(`${baseUrl}/api/agenda/citas/${citasDb[0].id}/estado`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ estado_cita: 'CONFIRMADA' })
    });
    assert.equal(resEstado.status, 200);
    const dataEstado = await resEstado.json();
    assert.equal(dataEstado.data.notas, nuevaNotaSerie);
    assert.equal(dataEstado.data.paciente.nombre, 'Paciente Confidencial T3');

    const resPago = await fetch(`${baseUrl}/api/agenda/citas/${citasDb[0].id}/pago`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ estado_pago: 'PAGADO' })
    });
    assert.equal(resPago.status, 200);
    const dataPago = await resPago.json();
    assert.equal(dataPago.data.notas, nuevaNotaSerie);
    assert.equal(dataPago.data.paciente.nombre, 'Paciente Confidencial T3');

    const resMonto = await fetch(`${baseUrl}/api/agenda/citas/${citasDb[0].id}/monto`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ monto: 4200 })
    });
    assert.equal(resMonto.status, 200);
    const dataMonto = await resMonto.json();
    assert.equal(dataMonto.data.notas, nuevaNotaSerie);
    assert.equal(dataMonto.data.paciente.nombre, 'Paciente Confidencial T3');

    const resCancelar = await fetch(`${baseUrl}/api/agenda/citas/${citasDb[0].id}/cancelar`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ alcance: 'SOLO_ESTA' })
    });
    assert.equal(resCancelar.status, 200);
    const dataCancelar = await resCancelar.json();
    assert.equal(dataCancelar.data.notas, nuevaNotaSerie);
    assert.equal(dataCancelar.data.paciente.nombre, 'Paciente Confidencial T3');
  });

  // --------------------------------------------------------------------------
  // 4. Fallback obtenerCitasFuturasDeSerie sin serieId sobre citas migradas
  // --------------------------------------------------------------------------
  test('RF-3: obtenerCitasFuturasDeSerie sin serieId detecta (Sesión X/N) en citas.notas cifradas', async () => {
    const pac = await prisma.paciente.create({
      data: cryptoUtils.cifrarPaciente({
        nombre: '[GRUPAL] Grupo Migrado Spec028',
        email: `grupal-mig-${Date.now()}@psicolau.com`,
        telefono: ''
      })
    });
    createdPacienteIds.push(pac.id);

    const c1 = await prisma.cita.create({
      data: cryptoUtils.cifrarCita({
        pacienteId: pac.id,
        fechaHora: new Date('2026-12-01T18:00:00.000Z'),
        categoria: '[GRUPAL]',
        notas: 'Módulo Emociones (Sesión 1/3)'
      })
    });
    const c2 = await prisma.cita.create({
      data: cryptoUtils.cifrarCita({
        pacienteId: pac.id,
        fechaHora: new Date('2026-12-08T18:00:00.000Z'),
        categoria: '[GRUPAL]',
        notas: 'Módulo Emociones (Sesión 2/3)'
      })
    });
    const c3 = await prisma.cita.create({
      data: cryptoUtils.cifrarCita({
        pacienteId: pac.id,
        fechaHora: new Date('2026-12-15T18:00:00.000Z'),
        categoria: '[GRUPAL]',
        notas: 'Módulo Emociones (Sesión 3/3)'
      })
    });
    createdCitaIds.push(c1.id, c2.id, c3.id);

    const futuras = await agendaHelpers.obtenerCitasFuturasDeSerie(c1, prisma);
    assert.deepEqual(futuras.map((f) => f.id), [c2.id, c3.id]);
  });

  // --------------------------------------------------------------------------
  // 5. Script Zero Data Loss (§6.11): migrarNotasCitasSpec028.js
  // --------------------------------------------------------------------------
  test('RF-3 & RF-5: migrarNotasCitasSpec028 soporta --dry-run (cero mutación y cero PII) y --apply transaccional idempotente', async () => {
    const {
      planificarMigracionCita,
      ejecutarMigracionNotasCitas
    } = require('./migrarNotasCitasSpec028');

    const pac = await prisma.paciente.create({
      data: cryptoUtils.cifrarPaciente({
        nombre: 'Paciente Migración T3',
        email: `mig.t3.${Date.now()}@local.com`,
        telefono: '+52 55 4433 2211'
      })
    });
    createdPacienteIds.push(pac.id);

    const notaSecreta1 = 'PHI_SECRETA_MIG_INDIVIDUAL_028';
    const notaSecreta2 = 'PHI_SECRETA_MIG_EVAL_028';
    const notaSecreta3 = 'PHI_SECRETA_MIG_BLOQUEO_028';

    const cLegadaInd = await prisma.cita.create({
      data: {
        pacienteId: pac.id,
        fechaHora: new Date('2026-12-02T10:00:00.000Z'),
        categoria: notaSecreta1,
        notas: null
      }
    });
    const cLegadaEval = await prisma.cita.create({
      data: {
        pacienteId: pac.id,
        fechaHora: new Date('2026-12-03T10:00:00.000Z'),
        categoria: `[EVALUACION] ${notaSecreta2}`,
        notas: null
      }
    });
    const cLegadaBloqueo = await prisma.cita.create({
      data: {
        pacienteId: pac.id,
        fechaHora: new Date('2026-12-04T10:00:00.000Z'),
        categoria: `[BLOQUEO] ${notaSecreta3}`,
        notas: null
      }
    });
    const cYaMigrada = await prisma.cita.create({
      data: cryptoUtils.cifrarCita({
        pacienteId: pac.id,
        fechaHora: new Date('2026-12-05T10:00:00.000Z'),
        categoria: '[GRUPAL]',
        notas: 'Ya cifrada previamente'
      })
    });
    createdCitaIds.push(cLegadaInd.id, cLegadaEval.id, cLegadaBloqueo.id, cYaMigrada.id);

    // Verificar planificador puro
    assert.equal(planificarMigracionCita(cYaMigrada), null);
    assert.ok(planificarMigracionCita(cLegadaInd));

    // Capturar logs durante dry-run para garantizar cero PII/PHI en consola
    const logsCapturados = [];
    const loggerTest = {
      log: (...args) => logsCapturados.push(args.join(' ')),
      warn: (...args) => logsCapturados.push(args.join(' ')),
      error: (...args) => logsCapturados.push(args.join(' '))
    };

    const resDry = await ejecutarMigracionNotasCitas({
      dryRun: true,
      where: { id: { in: [cLegadaInd.id, cLegadaEval.id, cLegadaBloqueo.id, cYaMigrada.id] } },
      prismaClient: prisma,
      log: loggerTest
    });

    assert.equal(resDry.dryRun, true);
    assert.equal(resDry.totalAnalizadas, 4);
    assert.equal(resDry.pendientes, 3);
    assert.equal(resDry.migradas, 0);

    const textoLogs = logsCapturados.join('\n');
    assert.equal(textoLogs.includes(notaSecreta1), false, 'Dry-run NO debe imprimir notas en consola');
    assert.equal(textoLogs.includes(notaSecreta2), false, 'Dry-run NO debe imprimir notas en consola');
    assert.equal(textoLogs.includes(notaSecreta3), false, 'Dry-run NO debe imprimir notas en consola');

    // Confirmar cero mutaciones en BD tras dry-run
    const indPre = await prisma.cita.findUnique({ where: { id: cLegadaInd.id } });
    assert.equal(indPre.categoria, notaSecreta1);
    assert.equal(indPre.notas, null);

    // Ejecutar migración transaccional (--apply) sobre el subconjunto de prueba
    const resApply = await ejecutarMigracionNotasCitas({
      dryRun: false,
      where: { id: { in: [cLegadaInd.id, cLegadaEval.id, cLegadaBloqueo.id, cYaMigrada.id] } },
      prismaClient: prisma,
      log: loggerTest
    });

    assert.equal(resApply.dryRun, false);
    assert.equal(resApply.migradas, 3);
    assert.equal(resApply.verificacionOk, true);

    const indPost = await prisma.cita.findUnique({ where: { id: cLegadaInd.id } });
    const evalPost = await prisma.cita.findUnique({ where: { id: cLegadaEval.id } });
    const bloqPost = await prisma.cita.findUnique({ where: { id: cLegadaBloqueo.id } });

    assert.equal(indPost.categoria, null);
    assert.equal(cryptoUtils.esCifrado(indPost.notas), true);
    assert.equal(cryptoUtils.descifrar(indPost.notas), notaSecreta1);

    assert.equal(evalPost.categoria, '[EVALUACION]');
    assert.equal(cryptoUtils.esCifrado(evalPost.notas), true);
    assert.equal(cryptoUtils.descifrar(evalPost.notas), notaSecreta2);

    assert.equal(bloqPost.categoria, '[BLOQUEO]');
    assert.equal(cryptoUtils.esCifrado(bloqPost.notas), true);
    assert.equal(cryptoUtils.descifrar(bloqPost.notas), notaSecreta3);

    // Idempotencia: segunda corrida reporta 0 pendientes
    const resReRun = await ejecutarMigracionNotasCitas({
      dryRun: true,
      where: { id: { in: [cLegadaInd.id, cLegadaEval.id, cLegadaBloqueo.id, cYaMigrada.id] } },
      prismaClient: prisma,
      log: loggerTest
    });
    assert.equal(resReRun.pendientes, 0);
  });
});
