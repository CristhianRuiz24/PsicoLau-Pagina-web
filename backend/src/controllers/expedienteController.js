const prisma = require('../config/db');
const { cifrar, descifrar, descifrarPaciente } = require('../utils/crypto');
const { parseId, notaExpedienteSchema } = require('../utils/validators');
const { registrarAuditoria } = require('../utils/auditLogger');

// Lista de los 8 campos clínicos confidenciales que deben ser cifrados/descifrados
const CAMPOS_CLINICOS = [
  'estadoActual',
  'insightPaciente',
  'eventoPrincipal',
  'intervenciones',
  'formulacionClinica',
  'tareasAsignadas',
  'pendientesProximaSesion',
  'resumenBreve'
];
const CAMPOS_CLINICOS_SET = new Set(CAMPOS_CLINICOS);

/**
 * Helper para descifrar un registro de Expediente en memoria.
 */
const descifrarExpediente = (exp) => {
  if (!exp) return null;
  const entries = Object.entries(exp).map(([campo, valor]) => [
    campo,
    (CAMPOS_CLINICOS_SET.has(campo) && valor) ? descifrar(valor) : valor
  ]);
  return Object.fromEntries(entries);
};

/**
 * Helper para preparar y cifrar el payload de un Expediente antes de persistir.
 */
const cifrarPayloadExpediente = (body) => {
  const entries = [];
  for (const [campo, valor] of Object.entries(body)) {
    if (!CAMPOS_CLINICOS_SET.has(campo)) continue;
    // Si el valor es null o string vacío, guardamos null
    const valorCifrado = (valor !== null && valor !== undefined && String(valor).trim() !== '')
      ? cifrar(String(valor).trim())
      : null;
    entries.push([campo, valorCifrado]);
  }
  return Object.fromEntries(entries);
};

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
 * GET /api/pacientes/:id/expediente
 * Obtiene todas las notas de sesión de un paciente, ordenadas por fecha descendente y descifradas en memoria.
 */
const obtenerExpedientePaciente = async (req, res) => {
  const pacienteId = parseId(req.params.id);
  if (!pacienteId) {
    return res.status(400).json({ success: false, message: 'ID de paciente inválido' });
  }

  const paciente = await prisma.paciente.findUnique({
    where: { id: pacienteId },
    select: {
      id: true,
      nombre: true,
      telefono: true,
      email: true,
      enlaceZoom: true,
      createdAt: true
    }
  });

  if (!paciente) {
    return res.status(404).json({ success: false, message: 'Paciente no encontrado' });
  }

  const pacienteLimpio = descifrarPaciente(paciente);
  const nomUpper = (pacienteLimpio.nombre || '').toUpperCase().trim();
  if (nomUpper.startsWith('[BLOQUEO]') || nomUpper.startsWith('[GRUPAL]')) {
    return res.status(400).json({ success: false, message: 'Este registro corresponde a un evento de agenda y no posee expediente clínico' });
  }

  const notas = await prisma.expediente.findMany({
    where: { pacienteId },
    orderBy: [
      { fechaSesion: 'desc' },
      { id: 'desc' }
    ]
  });

  // Descifrado en memoria de todas las notas con asignación de número de sesión histórico
  const totalNotas = notas.length;
  const notasDescifradas = notas.map((n, idx) => {
    const desc = descifrarExpediente(n);
    return {
      ...desc,
      numeroSesion: totalNotas - idx
    };
  });

  await registrarAuditoria({
    usuarioId: req.usuario?.id ?? null,
    accion: 'LECTURA_EXPEDIENTE',
    recurso: 'Paciente',
    recursoId: pacienteId,
    req,
    detalles: { totalNotas: notasDescifradas.length }
  });

  res.json({
    success: true,
    paciente: pacienteLimpio,
    data: notasDescifradas,
    total: notasDescifradas.length
  });
};

/**
 * POST /api/pacientes/:id/expediente
 * Crea una nueva nota de sesión clínica cifrando todos los campos antes de guardar en BD.
 */
const crearNotaExpediente = async (req, res) => {
  const pacienteId = parseId(req.params.id);
  if (!pacienteId) {
    return res.status(400).json({ success: false, message: 'ID de paciente inválido' });
  }

  const validData = notaExpedienteSchema.parse(req.body);
  const fechaValida = new Date(validData.fechaSesion);

  // Verificar que el paciente exista
  const paciente = await prisma.paciente.findUnique({
    where: { id: pacienteId }
  });

  if (!paciente) {
    return res.status(404).json({ success: false, message: 'Paciente no encontrado' });
  }

  // Cifrar los 8 campos clínicos en memoria con AES-256-GCM
  const datosCifrados = cifrarPayloadExpediente(validData);

  const nuevaNota = await prisma.expediente.create({
    data: {
      pacienteId,
      fechaSesion: fechaValida,
      ...datosCifrados
    }
  });

  // Descifrar para devolver la respuesta legible inmediatamente
  const respuestaDescifrada = descifrarExpediente(nuevaNota);

  await registrarAuditoria({
    usuarioId: req.usuario?.id ?? null,
    accion: 'CREACION_NOTA',
    recurso: 'Expediente',
    recursoId: nuevaNota.id,
    req
  });

  res.status(201).json({
    success: true,
    message: 'Nota de sesión registrada y cifrada con AES-256-GCM exitosamente',
    data: respuestaDescifrada
  });
};

/**
 * PUT /api/pacientes/:id/expediente/:notaId
 * Actualiza una nota clínica existente re-cifrando los campos modificados.
 */
const editarNotaExpediente = async (req, res) => {
  const notaId = parseId(req.params.id);

  if (!notaId) {
    return res.status(400).json({ success: false, message: 'ID de nota clínica inválido' });
  }

  const validData = notaExpedienteSchema.parse(req.body);
  const fechaValida = new Date(validData.fechaSesion);

  const notaExistente = await prisma.expediente.findUnique({
    where: { id: notaId }
  });

  if (!notaExistente) {
    return res.status(404).json({ success: false, message: 'Nota clínica no encontrada' });
  }

  // Re-cifrar los 8 campos clínicos
  const datosCifrados = cifrarPayloadExpediente(validData);

  const notaActualizada = await prisma.expediente.update({
    where: { id: notaId },
    data: {
      fechaSesion: fechaValida,
      ...datosCifrados
    }
  });

  const respuestaDescifrada = descifrarExpediente(notaActualizada);

  await registrarAuditoria({
    usuarioId: req.usuario?.id ?? null,
    accion: 'MODIFICACION_NOTA',
    recurso: 'Expediente',
    recursoId: notaId,
    req,
    detalles: { camposActualizados: Object.keys(datosCifrados) }
  });

  res.json({
    success: true,
    message: 'Nota clínica actualizada exitosamente',
    data: respuestaDescifrada
  });
};

/**
 * GET /api/pacientes/:id/expediente/buscar?q=texto
 * Busca dentro de las notas de sesión de un paciente descifrando en memoria y filtrando por coincidencia flexible.
 */
const buscarEnExpediente = async (req, res) => {
  const pacienteId = parseId(req.params.id);
  if (!pacienteId) {
    return res.status(400).json({ success: false, message: 'ID de paciente inválido' });
  }

  const { q } = req.query;
  const qNorm = normalizar(q);

  const paciente = await prisma.paciente.findUnique({
    where: { id: pacienteId },
    select: { id: true, nombre: true, telefono: true, email: true }
  });

  if (!paciente) {
    return res.status(404).json({ success: false, message: 'Paciente no encontrado' });
  }

  const pacienteLimpio = descifrarPaciente(paciente);

  // Traemos todas las notas de este paciente ordenadas cronológicamente
  const notas = await prisma.expediente.findMany({
    where: { pacienteId },
    orderBy: [
      { fechaSesion: 'desc' },
      { id: 'desc' }
    ]
  });

  // Descifrado en memoria y asignación de número de sesión histórico
  const totalNotas = notas.length;
  const notasDescifradas = notas.map((n, idx) => {
    const desc = descifrarExpediente(n);
    return {
      ...desc,
      numeroSesion: totalNotas - idx
    };
  });

  // Si no hay término de búsqueda, devolvemos todo
  if (!qNorm) {
    return res.json({
      success: true,
      paciente: pacienteLimpio,
      query: '',
      data: notasDescifradas,
      total: notasDescifradas.length
    });
  }

  // Filtrar en memoria por coincidencia insensible a mayúsculas y acentos:
  // 1. Por número de sesión: "sesion 2", "sesión 2", "#2", "# 2", "sesion2", "2"
  // 2. Por fecha formateada de la sesión (ej: "26 de agosto", "agosto 2026", "miercoles", "miércoles")
  // 3. En los 8 campos clínicos
  const resultados = notasDescifradas.filter(nota => {
    const numSesion = String(nota.numeroSesion || '');
    const sesionTokens = [
      `sesion ${numSesion}`,
      `sesion${numSesion}`,
      `#${numSesion}`,
      `# ${numSesion}`,
      `sesion #${numSesion}`,
      `sesion # ${numSesion}`
    ];

    if (sesionTokens.some(tok => tok === qNorm || qNorm === numSesion)) {
      return true;
    }

    // Búsqueda por fecha
    const d = new Date(nota.fechaSesion);
    const fechaStr = d.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const fechaNorm = normalizar(fechaStr) + ' ' + nota.fechaSesion.toISOString().split('T')[0];
    if (fechaNorm.includes(qNorm)) {
      return true;
    }

    // Búsqueda en los 8 campos clínicos descifrados
    return Object.entries(nota).some(([campo, valor]) => {
      if (CAMPOS_CLINICOS_SET.has(campo) && valor && typeof valor === 'string') {
        return normalizar(valor).includes(qNorm);
      }
      return false;
    });
  });

  res.json({
    success: true,
    paciente: pacienteLimpio,
    query: q,
    data: resultados,
    total: resultados.length
  });
};

/**
 * DELETE /api/pacientes/:id/expediente/:notaId
 * Elimina una nota clínica específica.
 */
const eliminarNotaExpediente = async (req, res) => {
  const expedienteId = parseId(req.params.id);
  if (!expedienteId) {
    return res.status(400).json({ success: false, message: 'ID de nota clínica inválido' });
  }

  const nota = await prisma.expediente.findUnique({
    where: { id: expedienteId }
  });

  if (!nota) {
    return res.status(404).json({ success: false, message: 'Nota clínica no encontrada' });
  }

  await prisma.expediente.delete({
    where: { id: expedienteId }
  });

  await registrarAuditoria({
    usuarioId: req.usuario?.id ?? null,
    accion: 'ELIMINACION_NOTA',
    recurso: 'Expediente',
    recursoId: expedienteId,
    req
  });

  res.json({
    success: true,
    message: 'Nota clínica eliminada correctamente'
  });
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
  await prisma.$transaction(async (tx) => {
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
  });

  res.json({
    success: true,
    message: `Expediente y paciente "${pacienteDesc.nombre}" eliminados permanentemente`
  });
};

module.exports = {
  obtenerExpedientePaciente,
  crearNotaExpediente,
  editarNotaExpediente,
  buscarEnExpediente,
  eliminarNotaExpediente,
  listarDirectorioPacientes,
  eliminarPaciente
};
