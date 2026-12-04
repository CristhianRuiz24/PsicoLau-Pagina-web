/**
 * agendaEdicionController.js — Controlador modular para edición integral y ajuste de monto de citas.
 * Extraído de agendaController.js (Spec 031 / RF-4).
 */

const prisma = require('../config/db');
const { parseId, editarCitaAdminSchema } = require('../utils/validators');
const { cifrarPaciente, cifrarCita, descifrarCita } = require('../utils/crypto');
const {
  parseMontoValido,
  normalizarNombresYCategorias,
  validarEmailUnicoPaciente,
  obtenerCitasFuturasDeSerie
} = require('../utils/agendaHelpers');

const construirUpdatePacienteCita = ({
  nombreFinal,
  telefono,
  email,
  emailFinal,
  enlaceZoom,
  montoValido,
  eraBloqueo,
  eraGrupal
}) => {
  const tieneCambio = Boolean(nombreFinal)
    || telefono !== undefined
    || email !== undefined
    || enlaceZoom !== undefined
    || (montoValido !== null && !eraBloqueo && !eraGrupal);

  if (!tieneCambio) return null;

  return cifrarPaciente({
    ...(nombreFinal && { nombre: nombreFinal }),
    ...(telefono !== undefined && { telefono: (eraBloqueo || eraGrupal) ? '' : (telefono ? telefono.trim() : '') }),
    ...(email !== undefined && { email: emailFinal }),
    ...(enlaceZoom !== undefined && { enlaceZoom: eraBloqueo ? null : (enlaceZoom ? enlaceZoom.trim() : null) }),
    ...(montoValido !== null && !eraBloqueo && !eraGrupal && { tarifaDefecto: montoValido })
  });
};

// Actualizar cita completa (editar datos del paciente, fecha/hora, notas, color, monto y propagación en serie)
const editarCita = async (req, res) => {
  const citaId = parseId(req.params.id);
  if (!citaId) {
    return res.status(400).json({ success: false, message: 'ID de cita inválido' });
  }

  const validData = editarCitaAdminSchema.parse(req.body);
  const { nombre, telefono, email, enlaceZoom, fechaHora, categoria, notas, color, monto, estado_cita, estado_pago, alcance = 'SOLO_ESTA' } = validData;

  const emailLimpio = email ? email.trim() : (email === '' ? '' : null);

  const citaExistente = await prisma.cita.findUnique({
    where: { id: citaId },
    include: { paciente: true }
  });

  if (!citaExistente) {
    return res.status(404).json({ success: false, message: 'Cita no encontrada' });
  }

  const citaExistenteDesc = descifrarCita(citaExistente);
  const catExistenteUpper = (citaExistenteDesc.categoria || '').trim().toUpperCase();
  const nomExistenteUpper = (citaExistenteDesc.paciente?.nombre || '').trim().toUpperCase();

  const eraBloqueo = catExistenteUpper.startsWith('[BLOQUEO]') || nomExistenteUpper.startsWith('[BLOQUEO]');
  const eraGrupal = !eraBloqueo && (catExistenteUpper.startsWith('[GRUPAL]') || nomExistenteUpper.startsWith('[GRUPAL]'));
  const eraEvaluacion = !eraBloqueo && !eraGrupal && (catExistenteUpper.startsWith('[EVALUACION]') || nomExistenteUpper.startsWith('[EVALUACION]'));

  const montoValido = parseMontoValido(monto);

  const { nombreFinal, categoriaEstructural, notasLimpias } = normalizarNombresYCategorias({
    nombre,
    notas,
    categoria,
    eraBloqueo,
    eraGrupal,
    eraEvaluacion,
    categoriaExistente: citaExistenteDesc.categoria,
    notasExistentes: citaExistenteDesc.notas
  });

  // Validar unicidad de correo si se proporciona uno nuevo para el paciente
  const { emailFinal, error: errorEmail } = await validarEmailUnicoPaciente(prisma, {
    eraBloqueo,
    eraGrupal,
    email,
    emailLimpio,
    pacienteActual: citaExistenteDesc.paciente
  });

  if (errorEmail) {
    return res.status(400).json({ success: false, message: errorEmail });
  }

  const updatePacienteData = construirUpdatePacienteCita({
    nombreFinal,
    telefono,
    email,
    emailFinal,
    enlaceZoom,
    montoValido,
    eraBloqueo,
    eraGrupal
  });

  const datosCitaBase = cifrarCita({
    ...(fechaHora && { fechaHora: new Date(fechaHora) }),
    categoria: categoriaEstructural,
    notas: notasLimpias,
    ...(color && { color }),
    ...(montoValido !== null && { monto: montoValido }),
    ...(estado_cita && { estado_cita }),
    ...(estado_pago && { estado_pago })
  });

  const seEditoNotasOCategoria = notas !== undefined || categoria !== undefined;

  // 1. Si el alcance es ESTA_Y_SIGUIENTES: ejecutar propagación en serie con transacción atómica
  if (alcance === 'ESTA_Y_SIGUIENTES') {
    let deltaMs = 0;
    if (fechaHora) {
      const nuevaFechaMs = new Date(fechaHora).getTime();
      const fechaOrigMs = new Date(citaExistente.fechaHora).getTime();
      deltaMs = nuevaFechaMs - fechaOrigMs;
    }

    const citasFuturas = await obtenerCitasFuturasDeSerie(citaExistenteDesc, prisma);

    const resultado = await prisma.$transaction(async (tx) => {
      if (updatePacienteData) {
        await tx.paciente.update({
          where: { id: citaExistente.pacienteId },
          data: updatePacienteData
        });
      }

      // Actualizar cita base
      const citaBaseActualizada = await tx.cita.update({
        where: { id: citaId },
        data: datosCitaBase,
        include: { paciente: true }
      });

      // Actualizar citas futuras vinculadas
      let totalActualizadas = 1;
      for (const citaFutura of citasFuturas) {
        const updateData = {};

        // RF-5, RF-6: Desplazar fechaHora solo si no está REALIZADA
        if (deltaMs !== 0 && citaFutura.estado_cita !== 'REALIZADA') {
          const fechaFuturaOrig = new Date(citaFutura.fechaHora).getTime();
          updateData.fechaHora = new Date(fechaFuturaOrig + deltaMs);
        }

        // Color
        if (color) {
          updateData.color = color;
        }

        // RF-7: Monto (si no ha sido pagada, aplicar nuevo monto; si ya está PAGADO, conservar pago)
        if (montoValido !== null && citaFutura.estado_pago !== 'PAGADO') {
          updateData.monto = montoValido;
        }

        // Notas cifradas y etiqueta estructural limpias
        if (seEditoNotasOCategoria) {
          const notasFuturaCifradas = cifrarCita({
            categoria: categoriaEstructural,
            notas: notasLimpias
          });
          updateData.categoria = notasFuturaCifradas.categoria;
          updateData.notas = notasFuturaCifradas.notas;
        }

        if (Object.keys(updateData).length > 0) {
          await tx.cita.update({
            where: { id: citaFutura.id },
            data: updateData
          });
          totalActualizadas++;
        }
      }

      return { citaBaseActualizada, totalActualizadas };
    });

    return res.json({ 
      success: true, 
      message: `${resultado.totalActualizadas} citas de la serie actualizadas exitosamente`, 
      data: descifrarCita(resultado.citaBaseActualizada),
      totalActualizadas: resultado.totalActualizadas
    });
  }

  // 2. Alcance SOLO_ESTA: Actualización individual
  if (updatePacienteData) {
    await prisma.paciente.update({
      where: { id: citaExistente.pacienteId },
      data: updatePacienteData
    });
  }

  const citaActualizada = await prisma.cita.update({
    where: { id: citaId },
    data: datosCitaBase,
    include: { paciente: true }
  });

  res.json({ 
    success: true, 
    message: 'Cita actualizada exitosamente', 
    data: descifrarCita(citaActualizada)
  });
};

// Actualizar únicamente el monto de una cita (PATCH rápido)
const actualizarMontoCita = async (req, res) => {
  const citaId = parseId(req.params.id);
  if (!citaId) {
    return res.status(400).json({ success: false, message: 'ID de cita inválido' });
  }

  const { monto } = req.body;
  const parsedMonto = parseFloat(monto);
  if (isNaN(parsedMonto) || parsedMonto < 0) {
    return res.status(400).json({ success: false, message: 'El monto debe ser un número mayor o igual a 0' });
  }

  const citaActualizada = await prisma.cita.update({
    where: { id: citaId },
    data: { monto: parsedMonto },
    include: { paciente: true }
  });

  res.json({ 
    success: true, 
    message: 'Monto actualizado exitosamente', 
    data: descifrarCita(citaActualizada)
  });
};

module.exports = {
  construirUpdatePacienteCita,
  editarCita,
  actualizarMontoCita
};
