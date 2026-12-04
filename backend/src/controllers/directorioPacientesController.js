/**
 * directorioPacientesController.js — Controlador modular para listado del directorio y eliminación integral de pacientes.
 * Extraído de expedienteController.js (Spec 031 / RF-5).
 */

const prisma = require('../config/db');
const { descifrarPaciente } = require('../utils/crypto');
const { parseId } = require('../utils/validators');
const { registrarAuditoria } = require('../utils/auditLogger');

/**
 * Normaliza un string para comparaciones y búsquedas flexibles (remueve acentos, minúsculas, espacios).
 */
const normalizar = (str) => {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
};

/**
 * GET /api/pacientes
 * Directorio general de pacientes con métricas de sesiones y citas para el buscador del panel.
 */
const listarDirectorioPacientes = async (req, res) => {
  const { q } = req.query;
  const query = (q || '').trim();

  const pacientes = await prisma.paciente.findMany({
    select: {
      id: true,
      nombre: true,
      telefono: true,
      email: true,
      enlaceZoom: true,
      tarifaDefecto: true,
      createdAt: true,
      _count: {
        select: {
          expedientes: true,
          citas: {
            where: { estado_cita: { not: 'CANCELADA' } }
          }
        }
      },
      expedientes: {
        take: 1,
        orderBy: { fechaSesion: 'desc' },
        select: { fechaSesion: true }
      }
    },
    orderBy: { id: 'asc' }
  });

  const queryNorm = normalizar(query);
  const descifrados = pacientes.map(p => descifrarPaciente(p));

  // Excluir registros automáticos de bloqueos o grupales y aplicar filtro de búsqueda en texto plano
  const filtrados = descifrados.filter(p => {
    const nomUpper = (p.nombre || '').toUpperCase().trim();
    if (nomUpper.startsWith('[BLOQUEO]') || nomUpper.startsWith('[GRUPAL]')) return false;
    if (!queryNorm) return true;
    return normalizar(p.nombre || '').includes(queryNorm) ||
           normalizar(p.telefono || '').includes(queryNorm) ||
           normalizar(p.email || '').includes(queryNorm);
  });

  // Ordenar alfabéticamente por nombre descifrado
  filtrados.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es', { sensitivity: 'base' }));

  res.json({
    success: true,
    data: filtrados
  });
};

/**
 * DELETE /api/pacientes/:id
 * Elimina un paciente completo y todos sus datos asociados (solo si no tiene citas activas).
 */
const eliminarPaciente = async (req, res) => {
  const pacienteId = parseId(req.params.id);
  if (!pacienteId) {
    return res.status(400).json({ success: false, message: 'ID de paciente inválido' });
  }

  const paciente = await prisma.paciente.findUnique({
    where: { id: pacienteId }
  });

  if (!paciente) {
    return res.status(404).json({ success: false, message: 'Paciente no encontrado' });
  }

  const pacienteDesc = descifrarPaciente(paciente);

  // Regla de negocio estricta: Solo permitir eliminar expedientes de pacientes NO agendados (o con citas canceladas)
  const citasActivas = await prisma.cita.count({
    where: {
      pacienteId,
      estado_cita: { not: 'CANCELADA' }
    }
  });

  if (citasActivas > 0) {
    return res.status(400).json({
      success: false,
      message: `No se puede eliminar el expediente de "${pacienteDesc.nombre}" porque tiene ${citasActivas} cita(s) activa(s) en la agenda. Primero elimina o cancela sus citas en el calendario.`
    });
  }

  // Transacción para eliminar notas de expediente, citas canceladas residuales y paciente
  const totalCitasEliminadas = await prisma.$transaction(async (tx) => {
    const citasResiduales = await tx.cita.findMany({
      where: { pacienteId },
      select: { id: true }
    });
    const citaIds = citasResiduales.map(c => c.id);

    if (citaIds.length > 0) {
      await tx.logNotificacion.deleteMany({
        where: { citaId: { in: citaIds } }
      });
      await tx.cita.deleteMany({
        where: { id: { in: citaIds } }
      });
    }

    await tx.expediente.deleteMany({
      where: { pacienteId }
    });

    await tx.paciente.delete({
      where: { id: pacienteId }
    });

    return citaIds.length;
  });

  await registrarAuditoria({
    accion: 'ELIMINACION_PACIENTE',
    recurso: 'Paciente',
    recursoId: pacienteId,
    req,
    detalles: { totalCitas: totalCitasEliminadas }
  });

  res.json({
    success: true,
    message: `Expediente y paciente "${pacienteDesc.nombre}" eliminados permanentemente`
  });
};

module.exports = {
  normalizar,
  listarDirectorioPacientes,
  eliminarPaciente
};
