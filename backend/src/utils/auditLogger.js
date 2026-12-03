/**
 * auditLogger.js — Bitácora clínica inmutable NOM-004-SSA3-2012 / LFPDPPP (Spec 028 - RF-2).
 *
 * Registra eventos críticos de autenticación y acceso/modificación clínica en
 * `LogAuditoriaClinica` de forma asíncrona, no bloqueante y estrictamente libre de PII/PHI.
 */

const prisma = require('../config/db');
const logger = require('./logger');

const MAX_DETALLES_LENGTH = 500;
const MAX_IP_LENGTH = 64;
const MAX_USER_AGENT_LENGTH = 250;
const CAMPO_IDENTIFICADOR_REGEX = /^[a-zA-Z0-9_]{1,50}$/;

const CLAVES_DETALLES_PERMITIDAS = new Set([
  'total',
  'totalNotas',
  'totalCitas',
  'alcance',
  'camposActualizados',
  'motivo',
  'tiempoPuntualidadMinutos',
  'incluirPuntualidadEmail',
  'incluirPuntualidadWhatsapp',
  'incluirPoliticaEmail',
  'incluirPoliticaWhatsapp'
]);

const CLAVES_SENSIBLES_PROHIBIDAS = new Set([
  'nombre',
  'email',
  'telefono',
  'password',
  'passwordactual',
  'passwordnueva',
  'confirmarpassword',
  'password_hash',
  'token',
  'jwt',
  'authorization',
  'notas',
  'enlacezoom',
  'estadoactual',
  'insightpaciente',
  'eventoprincipal',
  'intervenciones',
  'formulacionclinica',
  'tareasasignadas',
  'pendientesproximasesion',
  'resumenbreve'
]);

function esCadenaSegura(valor) {
  return !valor.includes('@')
    && !valor.includes('<')
    && !valor.includes('>')
    && !valor.includes('://');
}

function sanitizarValorDetalle(clave, valor) {
  if (valor === null || valor === undefined) return undefined;

  if (clave === 'camposActualizados') {
    if (!Array.isArray(valor)) return undefined;
    const camposLimpios = valor
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => CAMPO_IDENTIFICADOR_REGEX.test(item))
      .slice(0, 20);
    return camposLimpios;
  }

  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? valor : undefined;
  }

  if (typeof valor === 'boolean') {
    return valor;
  }

  if (typeof valor === 'string') {
    const limpio = valor.trim();
    if (!limpio || !esCadenaSegura(limpio)) return undefined;
    return limpio.slice(0, 120);
  }

  return undefined;
}

/**
 * Filtra metadatos de auditoría mediante lista blanca estricta, descarta cualquier
 * clave o dato sensible PII/PHI y serializa a JSON acotado (<= 500 caracteres).
 *
 * @param {Record<string, any> | null | undefined} detalles
 * @returns {string | null}
 */
function sanitizarDetallesAuditoria(detalles) {
  if (!detalles || typeof detalles !== 'object' || Array.isArray(detalles)) {
    return null;
  }

  const entries = [];
  for (const [clave, valor] of Object.entries(detalles)) {
    if (CLAVES_SENSIBLES_PROHIBIDAS.has(String(clave).toLowerCase())) continue;
    if (!CLAVES_DETALLES_PERMITIDAS.has(clave)) continue;

    const valorSanitizado = sanitizarValorDetalle(clave, valor);
    if (valorSanitizado !== undefined) {
      entries.push([clave, valorSanitizado]);
    }
  }

  if (entries.length === 0) {
    return null;
  }

  let serializado = JSON.stringify(Object.fromEntries(entries));
  if (serializado.length <= MAX_DETALLES_LENGTH) {
    return serializado;
  }

  const entriesAcotadas = entries.map(([clave, valor]) => {
    if (Array.isArray(valor)) {
      return [clave, valor.slice(0, 10).map((item) => item.slice(0, 30))];
    }
    if (typeof valor === 'string') {
      return [clave, valor.slice(0, 60)];
    }
    return [clave, valor];
  });

  serializado = JSON.stringify(Object.fromEntries(entriesAcotadas));
  if (serializado.length <= MAX_DETALLES_LENGTH) {
    return serializado;
  }

  return JSON.stringify({ truncado: true });
}

function normalizarEnteroPositivo(valor) {
  if (valor === null || valor === undefined) return null;
  const num = Number(valor);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function extraerIp(req) {
  const rawIp = req?.ip || req?.socket?.remoteAddress || null;
  if (typeof rawIp !== 'string') return null;
  const limpia = rawIp.trim();
  return limpia ? limpia.slice(0, MAX_IP_LENGTH) : null;
}

function extraerUserAgent(req) {
  const rawUa = (req && typeof req.get === 'function' ? req.get('user-agent') : null)
    || req?.headers?.['user-agent']
    || null;
  if (typeof rawUa !== 'string') return null;
  const limpio = rawUa.trim();
  return limpio ? limpio.slice(0, MAX_USER_AGENT_LENGTH) : null;
}

/**
 * Registra un evento en LogAuditoriaClinica de forma no bloqueante.
 * Cualquier fallo al persistir se registra con logger.warn sin interrumpir
 * la operación clínica ni propagar excepciones HTTP 500.
 */
async function registrarAuditoria({
  usuarioId = null,
  accion,
  recurso,
  recursoId = null,
  req = null,
  detalles = null
} = {}) {
  if (!accion || !recurso) {
    logger.warn('Evento de auditoría omitido por falta de accion o recurso');
    return null;
  }

  if (!prisma || !prisma.logAuditoriaClinica || typeof prisma.logAuditoriaClinica.create !== 'function') {
    return null;
  }

  const idUsuario = normalizarEnteroPositivo(
    usuarioId !== null && usuarioId !== undefined ? usuarioId : req?.usuario?.id
  );
  const idRecurso = normalizarEnteroPositivo(recursoId);
  const ip = extraerIp(req);
  const userAgent = extraerUserAgent(req);
  const detallesSanitizados = sanitizarDetallesAuditoria(detalles);

  try {
    return await prisma.logAuditoriaClinica.create({
      data: {
        usuarioId: idUsuario,
        accion: String(accion).trim().slice(0, 80),
        recurso: String(recurso).trim().slice(0, 80),
        recursoId: idRecurso,
        ip,
        userAgent,
        detalles: detallesSanitizados
      }
    });
  } catch (error) {
    logger.warn('No se pudo registrar evento en bitácora clínica:', error?.message || 'Error desconocido');
    return null;
  }
}

module.exports = {
  registrarAuditoria,
  sanitizarDetallesAuditoria
};
