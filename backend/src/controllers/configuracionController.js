/**
 * configuracionController.js
 * Controlador de configuración clínica de recordatorios y políticas (Spec 028 - RF-4, RF-2).
 */

const { configRecordatorioSchema } = require('../utils/validators');
const {
  obtenerConfigRecordatorio,
  actualizarConfigRecordatorio
} = require('../services/recordatorioConfigService');
const { registrarAuditoria } = require('../utils/auditLogger');

const obtenerRecordatoriosConfig = async (req, res) => {
  const config = await obtenerConfigRecordatorio();
  return res.json({
    success: true,
    data: config
  });
};

const actualizarRecordatoriosConfig = async (req, res) => {
  const validacion = configRecordatorioSchema.safeParse(req.body);
  if (!validacion.success) {
    const errorMsg = validacion.error.issues[0]?.message || 'Datos de configuración inválidos';
    return res.status(400).json({
      success: false,
      message: errorMsg,
      errors: validacion.error.issues
    });
  }

  const validData = validacion.data;
  const configActualizada = await actualizarConfigRecordatorio(validData);

  await registrarAuditoria({
    usuarioId: req.usuario?.id ?? null,
    accion: 'ACTUALIZACION_RECORDATORIOS',
    recurso: 'ConfiguracionRecordatorio',
    recursoId: configActualizada.id,
    req,
    detalles: {
      tiempoPuntualidadMinutos: configActualizada.tiempoPuntualidadMinutos,
      incluirPuntualidadEmail: configActualizada.incluirPuntualidadEmail,
      incluirPuntualidadWhatsapp: configActualizada.incluirPuntualidadWhatsapp,
      incluirPoliticaEmail: configActualizada.incluirPoliticaEmail,
      incluirPoliticaWhatsapp: configActualizada.incluirPoliticaWhatsapp
    }
  });

  return res.json({
    success: true,
    message: 'Configuración de recordatorios actualizada correctamente',
    data: configActualizada
  });
};

module.exports = {
  obtenerRecordatoriosConfig,
  actualizarRecordatoriosConfig
};
