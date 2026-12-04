/**
 * backend/scripts/testValidators.js
 *
 * Suite unitaria 100% en memoria (sin conexión a BD) para los esquemas Zod
 * y helper parseId en backend/src/utils/validators.js (Spec 025 / RF-7 y Spec 028 / RF-4).
 * Certifica ASR = 0% frente a cargas adversarias (XSS, inyección CSV, LFPDPPP, etc.).
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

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

const PAYLOADS_XSS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<iframe src="https://evil.test"></iframe>'
];

const PAYLOADS_CSV = [
  '=CMD|"/C calc"!A0',
  '@SUM(1+1)*cmd',
  '+1+1',
  '-SUM(A1)'
];

describe('Suite Unitaria En Memoria de Validadores Zod (Spec 025 - RF-7)', () => {
  describe('1. citaSchema (agendamiento público)', () => {
    const baseCita = {
      nombre: 'María José Peña-Nieto',
      telefono: '+52 55 1234 5678',
      email: 'maria.jose@ejemplo.com',
      fechaHora: '2026-12-10T17:00:00.000Z',
      categoria: 'Terapia Individual',
      privacyCheck: true
    };

    test('acepta cita pública válida con tildes, ñ y guiones', () => {
      const res = citaSchema.safeParse(baseCita);
      assert.equal(res.success, true);
      assert.ok(res.data.fechaHora instanceof Date);
    });

    test('rechaza ausencia, false o coerción de privacyCheck (LFPDPPP §6.12, ASR = 0%)', () => {
      const sinCheck = { ...baseCita };
      delete sinCheck.privacyCheck;
      assert.equal(citaSchema.safeParse(sinCheck).success, false);
      const resFalse = citaSchema.safeParse({ ...baseCita, privacyCheck: false });
      assert.equal(resFalse.success, false);
      assert.ok(resFalse.error.errors.some(e => e.message.includes('Aviso de Privacidad')));
      assert.equal(citaSchema.safeParse({ ...baseCita, privacyCheck: 'true' }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, privacyCheck: 1 }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, privacyCheck: null }).success, false);
    });

    test('rechaza XSS en nombre y categoría (ASR = 0%)', () => {
      for (const payload of PAYLOADS_XSS) {
        const resNombre = citaSchema.safeParse({ ...baseCita, nombre: payload });
        assert.equal(resNombre.success, false, `Debe bloquear XSS en nombre: ${payload}`);

        const resCat = citaSchema.safeParse({ ...baseCita, categoria: payload });
        assert.equal(resCat.success, false, `Debe bloquear XSS en categoría: ${payload}`);
      }
    });

    test('rechaza inyección CSV (=, @, +, -) y URLs en nombre (ASR = 0%)', () => {
      for (const payload of [...PAYLOADS_CSV, 'https://phishing.test/login', 'www.spam.com']) {
        const res = citaSchema.safeParse({ ...baseCita, nombre: payload });
        assert.equal(res.success, false, `Debe bloquear payload en nombre: ${payload}`);
      }
    });

    test('rechaza emails, teléfonos inválidos y exceso de longitud', () => {
      assert.equal(citaSchema.safeParse({ ...baseCita, email: 'correo-sin-arroba' }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, telefono: '55-ABCDEFG' }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, telefono: '12345' }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, telefono: '1'.repeat(21) }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, nombre: 'A'.repeat(101) }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, categoria: 'C'.repeat(101) }).success, false);
      assert.equal(citaSchema.safeParse({ ...baseCita, fechaHora: 'fecha-invalida' }).success, false);
    });
  });

  describe('2. contactoSchema (formulario web público y LFPDPPP)', () => {
    const baseContacto = {
      nombre: 'Carlos Hernández Ruiz',
      email: 'carlos.hdz@ejemplo.com',
      telefono: '5512345678',
      categoria: 'Consulta General',
      mensaje: 'Hola, quisiera agendar una primera sesión en línea.',
      privacyCheck: true
    };

    test('acepta contacto válido con privacyCheck: true y teléfono opcional vacío', () => {
      assert.equal(contactoSchema.safeParse(baseContacto).success, true);
      assert.equal(
        contactoSchema.safeParse({ ...baseContacto, telefono: '', categoria: '' }).success,
        true
      );
    });

    test('rechaza ausencia, false o coerción de privacyCheck (LFPDPPP §6.12)', () => {
      const sinCheck = { ...baseContacto };
      delete sinCheck.privacyCheck;
      assert.equal(contactoSchema.safeParse(sinCheck).success, false);
      assert.equal(contactoSchema.safeParse({ ...baseContacto, privacyCheck: false }).success, false);
      assert.equal(contactoSchema.safeParse({ ...baseContacto, privacyCheck: 'true' }).success, false);
      assert.equal(contactoSchema.safeParse({ ...baseContacto, privacyCheck: 1 }).success, false);
    });

    test('rechaza XSS, inyección CSV y spam de más de 2 URLs en mensaje (ASR = 0%)', () => {
      for (const payload of PAYLOADS_XSS) {
        assert.equal(
          contactoSchema.safeParse({ ...baseContacto, nombre: payload }).success,
          false,
          `Debe bloquear XSS en nombre: ${payload}`
        );
        assert.equal(
          contactoSchema.safeParse({ ...baseContacto, mensaje: `Hola ${payload} prueba` }).success,
          false,
          `Debe bloquear XSS en mensaje: ${payload}`
        );
      }

      for (const payload of PAYLOADS_CSV) {
        assert.equal(
          contactoSchema.safeParse({ ...baseContacto, nombre: payload }).success,
          false,
          `Debe bloquear CSV en nombre: ${payload}`
        );
      }

      const spamMsg = 'Visita http://a.com, www.b.com y https://c.com ahora mismo.';
      assert.equal(contactoSchema.safeParse({ ...baseContacto, mensaje: spamMsg }).success, false);
    });

    test('rechaza longitudes fuera de rango y email/teléfono inválidos', () => {
      assert.equal(contactoSchema.safeParse({ ...baseContacto, mensaje: 'Hola' }).success, false);
      assert.equal(contactoSchema.safeParse({ ...baseContacto, mensaje: 'M'.repeat(3001) }).success, false);
      assert.equal(contactoSchema.safeParse({ ...baseContacto, email: 'invalido@' }).success, false);
      assert.equal(contactoSchema.safeParse({ ...baseContacto, telefono: 'abc123456' }).success, false);
    });
  });

  describe('3. crearCitaAdminSchema (agenda administrativa)', () => {
    const baseAdminCita = {
      nombre: '[GRUPAL] Círculo de Resiliencia',
      fechaHora: '2026-12-15T18:00:00.000Z',
      color: '#1E94A8',
      repeticiones: 4,
      frecuencia: 'SEMANAL',
      monto: 500
    };

    test('acepta citas administrativas con prefijos permitidos y valores por defecto', () => {
      const resGrupal = crearCitaAdminSchema.safeParse(baseAdminCita);
      assert.equal(resGrupal.success, true);

      const resMinimal = crearCitaAdminSchema.safeParse({
        nombre: '[BLOQUEO] Supervisión clínica',
        fechaHora: '2026-12-16T12:00:00.000Z'
      });
      assert.equal(resMinimal.success, true);
      assert.equal(resMinimal.data.color, '#3EB8CC');
      assert.equal(resMinimal.data.repeticiones, 1);
      assert.equal(resMinimal.data.frecuencia, 'SEMANAL');
    });

    test('rechaza XSS, URLs e inyección CSV en nombre admin (ASR = 0%)', () => {
      for (const payload of [...PAYLOADS_XSS, ...PAYLOADS_CSV, '-cmd', 'https://evil.test']) {
        const res = crearCitaAdminSchema.safeParse({ ...baseAdminCita, nombre: payload });
        assert.equal(res.success, false, `Debe rechazar nombre admin malicioso: ${payload}`);
      }
    });

    test('rechaza color inválido, repeticiones fuera de rango, monto negativo y exceso de longitud', () => {
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, color: 'rojo' }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, color: '#12345' }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, repeticiones: 0 }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, repeticiones: 25 }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, frecuencia: 'MENSUAL' }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, monto: -1 }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, nombre: 'N'.repeat(151) }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, notas: 'X'.repeat(1001) }).success, false);
      assert.equal(crearCitaAdminSchema.safeParse({ ...baseAdminCita, enlaceZoom: 'Z'.repeat(501) }).success, false);
    });
  });

  describe('4. editarCitaAdminSchema (actualización parcial y estados)', () => {
    test('acepta actualizaciones parciales válidas y alcance de serie', () => {
      const res = editarCitaAdminSchema.safeParse({
        estado_cita: 'CONFIRMADA',
        estado_pago: 'PAGADO',
        alcance: 'ESTA_Y_SIGUIENTES',
        color: '#EC5E86',
        monto: 650
      });
      assert.equal(res.success, true);
      assert.equal(res.data.alcance, 'ESTA_Y_SIGUIENTES');
    });

    test('rechaza enums inválidos, XSS, CSV y montos negativos (ASR = 0%)', () => {
      assert.equal(editarCitaAdminSchema.safeParse({ estado_cita: 'BORRADA' }).success, false);
      assert.equal(editarCitaAdminSchema.safeParse({ estado_pago: 'EXENTO' }).success, false);
      assert.equal(editarCitaAdminSchema.safeParse({ alcance: 'TODAS' }).success, false);
      assert.equal(editarCitaAdminSchema.safeParse({ monto: -50 }).success, false);
      assert.equal(editarCitaAdminSchema.safeParse({ color: 'javascript:alert(1)' }).success, false);

      for (const payload of [...PAYLOADS_XSS, ...PAYLOADS_CSV]) {
        assert.equal(editarCitaAdminSchema.safeParse({ nombre: payload }).success, false);
      }
    });
  });

  describe('5. notaExpedienteSchema (8 campos clínicos cifrables)', () => {
    test('acepta nota clínica completa y nota mínima con campos nulos', () => {
      const resCompleta = notaExpedienteSchema.safeParse({
        fechaSesion: '2026-12-02T16:00:00.000Z',
        estadoActual: 'Paciente estable y colaborativa',
        insightPaciente: 'Reconoce detonantes laborales',
        eventoPrincipal: 'Cierre de proyecto',
        intervenciones: 'Reestructuración cognitiva',
        formulacionClinica: 'Evolución favorable',
        tareasAsignadas: 'Registro de pensamientos',
        pendientesProximaSesion: 'Revisar límites',
        resumenBreve: 'Sesión productiva'
      });
      assert.equal(resCompleta.success, true);

      const resMinima = notaExpedienteSchema.safeParse({
        fechaSesion: '2026-12-02',
        estadoActual: null,
        resumenBreve: null
      });
      assert.equal(resMinima.success, true);
    });

    test('rechaza fecha ausente/inválida y exceso de longitud clínica', () => {
      assert.equal(notaExpedienteSchema.safeParse({ estadoActual: 'Sin fecha' }).success, false);
      assert.equal(notaExpedienteSchema.safeParse({ fechaSesion: 'no-fecha' }).success, false);
      assert.equal(
        notaExpedienteSchema.safeParse({
          fechaSesion: '2026-12-02',
          estadoActual: 'A'.repeat(10001)
        }).success,
        false
      );
      assert.equal(
        notaExpedienteSchema.safeParse({
          fechaSesion: '2026-12-02',
          resumenBreve: 'R'.repeat(5001)
        }).success,
        false
      );
    });
  });

  describe('6. cambiarPasswordSchema (rotación de credenciales)', () => {
    test('acepta cambio válido con >= 8 caracteres y confirmación coincidente', () => {
      const res = cambiarPasswordSchema.safeParse({
        passwordActual: 'ClaveAnterior#2025',
        passwordNueva: 'ClaveNuevaSegura#2026',
        confirmarPassword: 'ClaveNuevaSegura#2026'
      });
      assert.equal(res.success, true);
    });

    test('rechaza contraseñas débiles, sin coincidencia, vacías o iguales a la actual', () => {
      assert.equal(
        cambiarPasswordSchema.safeParse({
          passwordActual: '',
          passwordNueva: 'ClaveNueva#2026',
          confirmarPassword: 'ClaveNueva#2026'
        }).success,
        false
      );

      assert.equal(
        cambiarPasswordSchema.safeParse({
          passwordActual: 'ClaveAnterior#2025',
          passwordNueva: '1234567',
          confirmarPassword: '1234567'
        }).success,
        false
      );

      assert.equal(
        cambiarPasswordSchema.safeParse({
          passwordActual: 'ClaveAnterior#2025',
          passwordNueva: 'ClaveNueva#2026',
          confirmarPassword: 'OtraClave#2026'
        }).success,
        false
      );

      assert.equal(
        cambiarPasswordSchema.safeParse({
          passwordActual: 'MismaClave#2026',
          passwordNueva: 'MismaClave#2026',
          confirmarPassword: 'MismaClave#2026'
        }).success,
        false
      );
    });
  });

  describe('7. parseId (identificadores numéricos positivos)', () => {
    test('parsea enteros positivos y rechaza valores inválidos', () => {
      assert.equal(parseId('42'), 42);
      assert.equal(parseId(7), 7);
      assert.equal(parseId('0'), null);
      assert.equal(parseId('-3'), null);
      assert.equal(parseId('abc'), null);
      assert.equal(parseId(undefined), null);
    });
  });

  describe('8. configRecordatorioSchema (políticas de recordatorios Spec 028 - RF-4)', () => {
    const baseConfig = {
      tiempoPuntualidadMinutos: 5,
      politicaCancelacion: 'Si necesitas reagendar, te solicitamos notificar con al menos 24 horas de anticipación.',
      incluirPuntualidadEmail: true,
      incluirPuntualidadWhatsapp: true,
      incluirPoliticaEmail: true,
      incluirPoliticaWhatsapp: false
    };

    test('acepta valores permitidos (0|5|10|15), política vacía o válida hasta 600 chars y booleanos estrictos', () => {
      for (const minutos of [0, 5, 10, 15, '0', '5', '10', '15']) {
        const res = configRecordatorioSchema.safeParse({
          ...baseConfig,
          tiempoPuntualidadMinutos: minutos
        });
        assert.equal(res.success, true, `Debe aceptar tiempoPuntualidadMinutos=${String(minutos)}`);
        assert.equal(res.data.tiempoPuntualidadMinutos, Number(minutos));
      }

      const resVacia = configRecordatorioSchema.safeParse({
        ...baseConfig,
        politicaCancelacion: ''
      });
      assert.equal(resVacia.success, true);
      assert.equal(resVacia.data.politicaCancelacion, '');

      const resEspacios = configRecordatorioSchema.safeParse({
        ...baseConfig,
        politicaCancelacion: '   '
      });
      assert.equal(resEspacios.success, true);
      assert.equal(resEspacios.data.politicaCancelacion, '');

      const resMax = configRecordatorioSchema.safeParse({
        ...baseConfig,
        politicaCancelacion: 'A'.repeat(600)
      });
      assert.equal(resMax.success, true);
      assert.equal(resMax.data.politicaCancelacion.length, 600);
    });

    test('rechaza tipos no numéricos/string en tiempoPuntualidadMinutos (ej. [], [5], {}, true, null) y valores fuera de lista blanca', () => {
      const invalidos = [7, 1, 20, 99, -5, 5.5, NaN, Infinity, '', '   ', 'abc', [], [0], [5], {}, { valueOf: () => 5 }, true, false, null, undefined];
      for (const val of invalidos) {
        const res = configRecordatorioSchema.safeParse({
          ...baseConfig,
          tiempoPuntualidadMinutos: val
        });
        assert.equal(res.success, false, `Debe rechazar tiempoPuntualidadMinutos=${JSON.stringify(val)}`);
      }
    });

    test('rechaza payloads XSS, event handlers, fórmulas CSV, longitud > 600 y booleanos no estrictos (ASR = 0%)', () => {
      const payloadsAdversarios = [
        ...PAYLOADS_XSS,
        ...PAYLOADS_CSV,
        '=SUM(A1)',
        'onload=alert(1)',
        'onerror=prompt(1)',
        'Política con < o > aislado',
        'Texto con {llaves}',
        'A'.repeat(601)
      ];

      for (const payload of payloadsAdversarios) {
        const res = configRecordatorioSchema.safeParse({
          ...baseConfig,
          politicaCancelacion: payload
        });
        assert.equal(res.success, false, `Debe rechazar politicaCancelacion adversaria: ${payload}`);
      }

      for (const campo of [
        'incluirPuntualidadEmail',
        'incluirPuntualidadWhatsapp',
        'incluirPoliticaEmail',
        'incluirPoliticaWhatsapp'
      ]) {
        for (const noBool of ['true', 'false', 1, 0, [], {}, null, undefined]) {
          const res = configRecordatorioSchema.safeParse({
            ...baseConfig,
            [campo]: noBool
          });
          assert.equal(res.success, false, `Debe rechazar ${campo} no booleano estricto: ${JSON.stringify(noBool)}`);
        }
      }
    });
  });
});
