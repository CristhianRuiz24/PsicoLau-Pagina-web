/**
 * expedienteController.js — Controlador de notas clínicas cifradas y fachada retrocompatible de directorio.
 * Directorio y eliminación de pacientes delegados a directorioPacientesController.js (Spec 031 / RF-5).
 */

const prisma = require('../config/db');
const { cifrar, descifrar, descifrarPaciente } = require('../utils/crypto');
const { parseId, notaExpedienteSchema } = require('../utils/validators');
const { registrarAuditoria } = require('../utils/auditLogger');
const {
  normalizar,
  listarDirectorioPacientes,
  eliminarPaciente
} = require('./directorioPacientesController');

// Lista de los 8 campos clínicos confidenciales que deben ser cifrados/descifrados
const CAMPOS_CLINICOS = [
  'estadoActual', 'insightPaciente', 'eventoPrincipal', 'intervenciones',
  'formulacionClinica', 'tareasAsignadas', 'pendientesProximaSesion', 'resumenBreve'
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
 * Obtiene las notas de sesión de un paciente ordenadas cronológicamente y descifradas en memoria.
 */
const obtenerNotasDescifradas = async (pacienteId) => {
  const notas = await prisma.expediente.findMany({
    where: { pacienteId },
    orderBy: [{ fechaSesion: 'desc' }, { id: 'desc' }]
  });
  const totalNotas = notas.length;
  return notas.map((n, idx) => ({
    ...descifrarExpediente(n),
    numeroSesion: totalNotas - idx
  }));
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
    select: { id: true, nombre: true, telefono: true, email: true, enlaceZoom: true, createdAt: true }
  });

  if (!paciente) {
    return res.status(404).json({ success: false, message: 'Paciente no encontrado' });
  }

  const pacienteLimpio = descifrarPaciente(paciente);
  const nomUpper = (pacienteLimpio.nombre || '').toUpperCase().trim();
  if (nomUpper.startsWith('[BLOQUEO]') || nomUpper.startsWith('[GRUPAL]')) {
    return res.status(400).json({ success: false, message: 'Este registro corresponde a un evento de agenda y no posee expediente clínico' });
  }

  const notasDescifradas = await obtenerNotasDescifradas(pacienteId);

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
 * PUT /api/expediente/:id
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
  const notasDescifradas = await obtenerNotasDescifradas(pacienteId);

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
  // 1. Número de sesión ("sesion 2", "#2"), 2. Fecha formateada, 3. 8 campos clínicos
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

    const d = new Date(nota.fechaSesion);
    const fechaStr = d.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const fechaNorm = normalizar(fechaStr) + ' ' + nota.fechaSesion.toISOString().split('T')[0];
    if (fechaNorm.includes(qNorm)) {
      return true;
    }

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
 * DELETE /api/expediente/:id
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

module.exports = {
  obtenerExpedientePaciente,
  crearNotaExpediente,
  editarNotaExpediente,
  buscarEnExpediente,
  eliminarNotaExpediente,
  listarDirectorioPacientes,
  eliminarPaciente
};
