const jwt = require('jsonwebtoken');
const prisma = require('../config/db');

const verificarToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Acceso denegado: Token no proporcionado' });
  }

  const token = authHeader.split(' ')[1];

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ success: false, message: 'Acceso denegado: Token inválido o expirado' });
  }

  if (
    !decoded
    || typeof decoded.id !== 'number'
    || !Number.isInteger(decoded.id)
    || decoded.id <= 0
    || typeof decoded.tokenVersion !== 'number'
    || !Number.isInteger(decoded.tokenVersion)
  ) {
    return res.status(401).json({ success: false, message: 'Acceso denegado: Sesión inválida o revocada' });
  }

  try {
    const usuarioDb = await prisma.usuario.findUnique({
      where: { id: decoded.id },
      select: { id: true, email: true, tokenVersion: true }
    });

    if (!usuarioDb || decoded.tokenVersion !== usuarioDb.tokenVersion) {
      return res.status(401).json({ success: false, message: 'Acceso denegado: Sesión expirada o revocada' });
    }

    req.usuario = {
      ...decoded,
      id: usuarioDb.id,
      email: usuarioDb.email,
      tokenVersion: usuarioDb.tokenVersion
    };
    next();
  } catch (error) {
    return next(error);
  }
};

module.exports = { verificarToken };
