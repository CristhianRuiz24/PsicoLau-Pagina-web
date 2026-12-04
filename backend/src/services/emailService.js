/**
 * emailService.js — Transporte transaccional Resend, aislamiento dev y fachada retrocompatible.
 * Plantillas HTML delegadas a emailTemplates.js (Spec 031 / RF-5).
 */

const logger = require('../utils/logger');
const {
  DEFAULT_CONFIG_RECORDATORIO,
  obtenerConfigRecordatorio
} = require('./recordatorioConfigService');
const {
  construirPlantillaBase,
  construirBloquePoliticasEmail,
  construirEmailConfirmacionPaciente,
  construirEmailAvisoLaura,
  construirEmailMensajeContacto
} = require('./emailTemplates');

// Remitente y Destinatario oficial
const REMITENTE = process.env.REMITENTE || 'PsicoLau <contacto@psicolau.com>';
const CORREO_DESTINO = process.env.CORREO_LAURA || 'lince_lg@yahoo.com.mx';

/**
 * Determina si una dirección de correo pertenece a un dominio ficticio o de prueba.
 * @param {string} email
 * @returns {boolean}
 */
const esDominioFicticio = (email) => {
  if (!email || typeof email !== 'string') return true;
  const limpio = email.trim().toLowerCase();
  return /@(local\.com|test\.com|example\.com|fake\.com|invalid)$/i.test(limpio) ||
         /\.local$/i.test(limpio) ||
         limpio.startsWith('sin-email-');
};

/**
 * Envío de correos mediante la API REST oficial de Resend (HTTPS / Puerto 443).
 * Evita bloqueos de puertos SMTP (465/587) en proveedores como Render y responde en <200ms.
 */
const enviarEmailResend = async ({ to, subject, html, replyTo }) => {
  const destinatarios = Array.isArray(to) ? to : [to];

  // 1. Aislamiento estricto en entorno de pruebas (Spec 016 - RF-1)
  if (process.env.NODE_ENV === 'test') {
    return {
      success: true,
      simulated: true,
      id: 'test-mock-id',
      message: 'Envío simulado en entorno de pruebas',
      subject,
      html
    };
  }

  // 2. Filtro anti-rebote: Detectar dominios ficticios o de prueba (Spec 016 - RF-2)
  if (destinatarios.some(d => esDominioFicticio(d))) {
    return {
      success: true,
      simulated: true,
      id: 'test-ficticio-mock-id',
      message: 'Envío simulado para dominio de prueba (anti-rebote)'
    };
  }

  // 3. Protección de la bandeja de Laura en desarrollo local (Spec 016 - RF-3)
  if (process.env.NODE_ENV !== 'production' && process.env.ENABLE_REAL_EMAILS_DEV !== 'true') {
    const destinoLauraNormalizado = CORREO_DESTINO.trim().toLowerCase();
    if (destinatarios.some(d => (d || '').trim().toLowerCase() === destinoLauraNormalizado)) {
      return {
        success: true,
        simulated: true,
        id: 'dev-laura-mock-id',
        message: 'Aviso a Laura simulado en desarrollo local'
      };
    }
  }

  const apiKey = process.env.RESEND_API_KEY ? process.env.RESEND_API_KEY.trim() : '';
  if (!apiKey) {
    console.warn('[Resend API] RESEND_API_KEY no está configurada en las variables de entorno. Omitiendo envío de correo.');
    return { success: false, message: 'RESEND_API_KEY no configurada' };
  }

  const payload = {
    from: REMITENTE,
    to: destinatarios,
    subject,
    html
  };

  if (replyTo && String(replyTo).trim().length > 0) {
    payload.reply_to = String(replyTo).trim();
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      logger.error('[Resend API Error]', data);
      throw new Error(data.message || `Error en Resend API (${response.status})`);
    }

    return data;
  } catch (error) {
    logger.error('[Resend Network Error]', error);
    throw error;
  }
};

const enviarConfirmacionPaciente = async (emailPaciente, nombrePaciente, _fechaHora, configOverride = null) => {
  try {
    let configRecordatorio = configOverride;
    if (!configRecordatorio) {
      try {
        configRecordatorio = await obtenerConfigRecordatorio();
      } catch (err) {
        logger.warn('No se pudo consultar configuración de recordatorios; usando valores por defecto:', err.message);
        configRecordatorio = { ...DEFAULT_CONFIG_RECORDATORIO };
      }
    }

    const { subject, html } = construirEmailConfirmacionPaciente(nombrePaciente, configRecordatorio);
    return await enviarEmailResend({
      to: emailPaciente,
      subject,
      html
    });
  } catch (error) {
    console.warn('Aviso: No se pudo enviar confirmación al paciente:', error.message);
  }
};

const enviarAvisoLaura = async (citaDetalles) => {
  const { subject, html, replyTo } = construirEmailAvisoLaura(citaDetalles);
  return enviarEmailResend({
    to: citaDetalles.destinoOverride || CORREO_DESTINO,
    replyTo,
    subject,
    html
  });
};

const enviarMensajeContacto = async (datos) => {
  const { subject, html, replyTo } = construirEmailMensajeContacto(datos);
  return enviarEmailResend({
    to: CORREO_DESTINO,
    replyTo,
    subject,
    html
  });
};

module.exports = {
  enviarConfirmacionPaciente,
  enviarAvisoLaura,
  enviarMensajeContacto,
  enviarEmailResend,
  esDominioFicticio,
  construirPlantillaBase,
  construirBloquePoliticasEmail
};
