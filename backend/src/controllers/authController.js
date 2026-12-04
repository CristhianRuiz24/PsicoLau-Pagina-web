const prisma = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { cambiarPasswordSchema } = require('../utils/validators');
const { registrarAuditoria } = require('../utils/auditLogger');

const login = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Email y contraseña son requeridos' });
  }

  const emailNormalizado = String(email).trim().toLowerCase();

  // Buscar usuaria en la base de datos (búsqueda insensible a mayúsculas)
  const usuario = await prisma.usuario.findFirst({
    where: { email: { equals: emailNormalizado, mode: 'insensitive' } }
  });

  if (!usuario) {
    await registrarAuditoria({
      usuarioId: null,
      accion: 'LOGIN_FALLIDO',
      recurso: 'Usuario',
      recursoId: null,
      req,
      detalles: { motivo: 'usuario_no_encontrado' }
    });
    return res.status(401).json({ success: false, message: 'Credenciales inválidas' });
  }

  // Verificar contraseña con bcrypt
  const isMatch = await bcrypt.compare(password, usuario.password_hash);
  if (!isMatch) {
    await registrarAuditoria({
      usuarioId: usuario.id,
      accion: 'LOGIN_FALLIDO',
      recurso: 'Usuario',
      recursoId: usuario.id,
      req,
      detalles: { motivo: 'password_invalido' }
    });
    return res.status(401).json({ success: false, message: 'Credenciales inválidas' });
  }

  // Generar el token JWT (Vigencia ajustada a 8 horas y control de versión para revocación)
  const token = jwt.sign(
    { id: usuario.id, email: usuario.email, tokenVersion: usuario.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );

  await registrarAuditoria({
    usuarioId: usuario.id,
    accion: 'LOGIN_EXITOSO',
    recurso: 'Usuario',
    recursoId: usuario.id,
    req
  });

  res.json({
    success: true,
    token,
    message: 'Login exitoso'
  });
};

const cambiarPassword = async (req, res) => {
  const usuarioId = req.usuario && req.usuario.id;
  if (!usuarioId) {
    return res.status(401).json({ success: false, message: 'Usuario no autenticado' });
  }

  const validacion = cambiarPasswordSchema.safeParse(req.body);
  if (!validacion.success) {
    const errorMsg = validacion.error.issues[0]?.message || 'Datos de contraseña inválidos';
    return res.status(400).json({ success: false, message: errorMsg });
  }

  const { passwordActual, passwordNueva } = validacion.data;

  // Buscar usuaria en la base de datos
  const usuario = await prisma.usuario.findUnique({
    where: { id: usuarioId }
  });

  if (!usuario) {
    return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
  }

  // Verificar si la contraseña actual coincide con el hash en BD
  const isMatch = await bcrypt.compare(passwordActual, usuario.password_hash);
  if (!isMatch) {
    return res.status(400).json({ success: false, message: 'La contraseña actual es incorrecta' });
  }

  // Hashear la nueva contraseña con costo 10
  const nuevoHash = await bcrypt.hash(passwordNueva, 10);

  // Actualizar contraseña e incrementar atómicamente tokenVersion para revocar sesiones previas
  const usuarioActualizado = await prisma.usuario.update({
    where: { id: usuarioId },
    data: {
      password_hash: nuevoHash,
      tokenVersion: { increment: 1 }
    }
  });

  // Generar un nuevo token JWT con el tokenVersion actualizado para mantener viva la sesión actual
  const token = jwt.sign(
    {
      id: usuarioActualizado.id,
      email: usuarioActualizado.email,
      tokenVersion: usuarioActualizado.tokenVersion
    },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );

  await registrarAuditoria({
    usuarioId: usuarioActualizado.id,
    accion: 'CAMBIO_PASSWORD',
    recurso: 'Usuario',
    recursoId: usuarioActualizado.id,
    req
  });

  return res.json({
    success: true,
    message: '¡Contraseña actualizada exitosamente!',
    token
  });
};

const logout = async (req, res) => {
  const usuarioId = req.usuario && req.usuario.id;
  if (!usuarioId) {
    return res.status(401).json({ success: false, message: 'Usuario no autenticado' });
  }

  await prisma.usuario.update({
    where: { id: usuarioId },
    data: { tokenVersion: { increment: 1 } }
  });

  await registrarAuditoria({
    usuarioId,
    accion: 'LOGOUT',
    recurso: 'Usuario',
    recursoId: usuarioId,
    req
  });

  return res.json({
    success: true,
    message: 'Sesión cerrada y tokens revocados correctamente'
  });
};

module.exports = { login, cambiarPassword, logout };

