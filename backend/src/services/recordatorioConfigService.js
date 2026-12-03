/**
 * recordatorioConfigService.js
 * Servicio de gestión singleton para políticas de puntualidad y cancelación/reagenda (Spec 028 - RF-4).
 */

const prisma = require('../config/db');
const logger = require('../utils/logger');

const DEFAULT_CONFIG_RECORDATORIO = Object.freeze({
  id: null,
  politicaCancelacion: 'Si necesitas reagendar, te solicitamos notificar con al menos 24 horas de anticipación.',
  tiempoPuntualidadMinutos: 5,
  incluirPuntualidadEmail: true,
  incluirPuntualidadWhatsapp: true,
  incluirPoliticaEmail: true,
  incluirPoliticaWhatsapp: true,
  actualizadoEn: null
});

function crearDatosPorDefecto() {
  return {
    politicaCancelacion: DEFAULT_CONFIG_RECORDATORIO.politicaCancelacion,
    tiempoPuntualidadMinutos: DEFAULT_CONFIG_RECORDATORIO.tiempoPuntualidadMinutos,
    incluirPuntualidadEmail: DEFAULT_CONFIG_RECORDATORIO.incluirPuntualidadEmail,
    incluirPuntualidadWhatsapp: DEFAULT_CONFIG_RECORDATORIO.incluirPuntualidadWhatsapp,
    incluirPoliticaEmail: DEFAULT_CONFIG_RECORDATORIO.incluirPoliticaEmail,
    incluirPoliticaWhatsapp: DEFAULT_CONFIG_RECORDATORIO.incluirPoliticaWhatsapp
  };
}

function normalizarConfigRespuesta(registro) {
  if (!registro) {
    return { ...DEFAULT_CONFIG_RECORDATORIO };
  }

  return {
    id: registro.id ?? null,
    politicaCancelacion: typeof registro.politicaCancelacion === 'string'
      ? registro.politicaCancelacion
      : '',
    tiempoPuntualidadMinutos: Number.isInteger(registro.tiempoPuntualidadMinutos)
      ? registro.tiempoPuntualidadMinutos
      : DEFAULT_CONFIG_RECORDATORIO.tiempoPuntualidadMinutos,
    incluirPuntualidadEmail: Boolean(registro.incluirPuntualidadEmail),
    incluirPuntualidadWhatsapp: Boolean(registro.incluirPuntualidadWhatsapp),
    incluirPoliticaEmail: Boolean(registro.incluirPoliticaEmail),
    incluirPoliticaWhatsapp: Boolean(registro.incluirPoliticaWhatsapp),
    actualizadoEn: registro.actualizadoEn ?? null
  };
}

function esErrorConexionPrisma(error) {
  if (!error) return false;
  const code = String(error.code || '');
  if (code.startsWith('P1')) return true;

  if (
    error.name === 'PrismaClientInitializationError'
    || error.name === 'PrismaClientRustPanicError'
    || error.name === 'PrismaClientUnknownRequestError'
  ) {
    return true;
  }

  const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
  return msg.includes("can't reach database server")
    || msg.includes('econnrefused')
    || msg.includes('etimedout')
    || msg.includes('enotfound')
    || msg.includes('connection');
}

/**
 * Obtiene la configuración singleton de recordatorios. Si aún no existe fila
 * persistida, crea una con valores predeterminados seguros. Ante errores de
 * conexión (P1xxx / tests sin BD), devuelve el fallback seguro en memoria.
 *
 * @param {import('@prisma/client').PrismaClient} [db]
 * @returns {Promise<object>}
 */
async function obtenerConfigRecordatorio(db = prisma) {
  if (db === prisma && !process.env.DATABASE_URL) {
    return { ...DEFAULT_CONFIG_RECORDATORIO };
  }

  try {
    const existente = await db.configuracionRecordatorio.findFirst({
      orderBy: { id: 'asc' }
    });

    if (existente) {
      return normalizarConfigRespuesta(existente);
    }

    const creada = await db.configuracionRecordatorio.create({
      data: crearDatosPorDefecto()
    });
    return normalizarConfigRespuesta(creada);
  } catch (error) {
    if (esErrorConexionPrisma(error)) {
      logger.warn('Usando configuración de recordatorios por defecto por fallo de conexión:', error.message);
      return { ...DEFAULT_CONFIG_RECORDATORIO };
    }
    throw error;
  }
}

/**
 * Actualiza la fila singleton de políticas de recordatorios (o la crea si no existe).
 *
 * @param {object} datos
 * @param {import('@prisma/client').PrismaClient} [db]
 * @returns {Promise<object>}
 */
async function actualizarConfigRecordatorio(datos, db = prisma) {
  const payload = {
    politicaCancelacion: typeof datos.politicaCancelacion === 'string' ? datos.politicaCancelacion : '',
    tiempoPuntualidadMinutos: datos.tiempoPuntualidadMinutos,
    incluirPuntualidadEmail: Boolean(datos.incluirPuntualidadEmail),
    incluirPuntualidadWhatsapp: Boolean(datos.incluirPuntualidadWhatsapp),
    incluirPoliticaEmail: Boolean(datos.incluirPoliticaEmail),
    incluirPoliticaWhatsapp: Boolean(datos.incluirPoliticaWhatsapp)
  };

  const existente = await db.configuracionRecordatorio.findFirst({
    orderBy: { id: 'asc' }
  });

  if (existente) {
    const actualizada = await db.configuracionRecordatorio.update({
      where: { id: existente.id },
      data: payload
    });
    return normalizarConfigRespuesta(actualizada);
  }

  const creada = await db.configuracionRecordatorio.create({
    data: payload
  });
  return normalizarConfigRespuesta(creada);
}

module.exports = {
  DEFAULT_CONFIG_RECORDATORIO,
  obtenerConfigRecordatorio,
  actualizarConfigRecordatorio
};
