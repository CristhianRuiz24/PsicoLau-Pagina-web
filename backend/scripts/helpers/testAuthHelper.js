/**
 * backend/scripts/helpers/testAuthHelper.js
 *
 * Helper compartido para pruebas de integración que requieren tokens JWT válidos
 * compatibles con la validación de `Usuario.tokenVersion` (Spec 028 - RF-1).
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const jwt = require('jsonwebtoken');
const prismaDefault = require('../../src/config/db');

const FALLBACK_TEST_JWT_SECRET = 'secret123456789012345';

function obtenerJwtSecret(secretExplicito) {
  return secretExplicito || process.env.JWT_SECRET || FALLBACK_TEST_JWT_SECRET;
}

/**
 * Firma un token JWT para un usuario existente incluyendo su `tokenVersion` vigente.
 *
 * @param {{ id: number, email: string, tokenVersion: number }} usuario
 * @param {{ secret?: string, expiresIn?: string }} [options]
 * @returns {string}
 */
function firmarTokenUsuario(usuario, options = {}) {
  if (!usuario || !usuario.id || !usuario.email || typeof usuario.tokenVersion !== 'number') {
    throw new Error('Se requiere un usuario válido con id, email y tokenVersion numérico para firmar el JWT.');
  }

  return jwt.sign(
    {
      id: usuario.id,
      email: usuario.email,
      tokenVersion: usuario.tokenVersion
    },
    obtenerJwtSecret(options.secret),
    { expiresIn: options.expiresIn || '1h' }
  );
}

/**
 * Obtiene el usuario administrativo real de Supabase Dev (sin mutar su `tokenVersion`)
 * y firma un JWT válido para suites de prueba secuenciales.
 *
 * @param {{ prisma?: import('@prisma/client').PrismaClient, secret?: string, expiresIn?: string }} [options]
 * @returns {Promise<string>}
 */
async function obtenerTokenPruebaAdmin(options = {}) {
  const db = options.prisma || prismaDefault;
  const usuario = await db.usuario.findFirst({
    orderBy: { id: 'asc' },
    select: {
      id: true,
      email: true,
      tokenVersion: true
    }
  });

  if (!usuario) {
    throw new Error(
      'No existe ningún usuario administrativo en Supabase Dev. Crea uno con: node backend/scripts/seedUser.js <email> <password>'
    );
  }

  return firmarTokenUsuario(usuario, options);
}

module.exports = {
  firmarTokenUsuario,
  obtenerTokenPruebaAdmin
};
