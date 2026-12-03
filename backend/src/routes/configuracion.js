const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');

const {
  obtenerRecordatoriosConfig,
  actualizarRecordatoriosConfig
} = require('../controllers/configuracionController');
const { verificarToken } = require('../middlewares/authMiddleware');
const { debeOmitirRateLimit } = require('../utils/rateLimitHelpers');

// Rate limiting para lectura de configuración clínica (60 req / 1 min)
const configuracionLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 60,
  validate: { xForwardedForHeader: false },
  skip: (req) => debeOmitirRateLimit(req),
  message: { success: false, message: 'Demasiadas solicitudes de configuración. Por favor, espera un momento.' }
});

// Rate limiting para actualización de configuración clínica (30 req / 1 min)
const configuracionMutationLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 30,
  validate: { xForwardedForHeader: false },
  skip: (req) => debeOmitirRateLimit(req),
  message: { success: false, message: 'Demasiados cambios de configuración. Por favor, espera un momento.' }
});

router.use(verificarToken);
router.use(configuracionLimiter);

router.get('/recordatorios', obtenerRecordatoriosConfig);
router.put('/recordatorios', configuracionMutationLimiter, actualizarRecordatoriosConfig);

module.exports = router;
