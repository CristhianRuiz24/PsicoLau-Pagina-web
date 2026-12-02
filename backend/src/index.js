const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
require('dotenv').config();

// Captura de errores no controlados a nivel de proceso
process.on('uncaughtException', (err) => {
  console.error('CRITICAL UNCAUGHT EXCEPTION:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason, _promise) => {
  console.error('CRITICAL UNHANDLED REJECTION:', reason);
});

// Verificación de variables de entorno críticas al arranque (Fail-Fast)
const checkCriticalEnv = () => {
  const missing = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
    missing.push('JWT_SECRET (debe estar definido y tener al menos 16 caracteres)');
  }
  if (!process.env.ENCRYPTION_KEY || Buffer.from(process.env.ENCRYPTION_KEY, 'hex').length !== 32) {
    missing.push('ENCRYPTION_KEY (debe ser una cadena hexadecimal de 32 bytes / 64 caracteres)');
  }
  if (missing.length > 0) {
    console.error('CRITICAL CONFIGURATION ERROR: Faltan variables de entorno requeridas:');
    missing.forEach(m => console.error(`  - ${m}`));
    if (process.env.NODE_ENV === 'production') {
      process.exit(1);
    }
  }
};
checkCriticalEnv();

const app = express();
const PORT = process.env.PORT || 3000;

// Habilitar trust proxy para despliegues detrás de proxies (Render, Cloudflare)
app.set('trust proxy', 1);

const routes = require('./routes');
const prisma = require('./config/db');
const errorHandler = require('./middlewares/errorHandler');

// Middlewares de seguridad y parseo
app.use(helmet());

// Normalización de orígenes permitidos
const normalizeUrl = (url) => url ? url.trim().replace(/\/+$/, '') : '';

const baseAllowedOrigins = [
  'https://psicolau.com',
  'https://www.psicolau.com',
  'https://api.psicolau.com'
];

if (process.env.FRONTEND_URL) {
  const normalizedFrontend = normalizeUrl(process.env.FRONTEND_URL);
  if (normalizedFrontend && !baseAllowedOrigins.includes(normalizedFrontend)) {
    baseAllowedOrigins.push(normalizedFrontend);
  }
}

const isProduction = process.env.NODE_ENV === 'production';

function esOrigenDevPermitido(normalizedOrigin) {
  try {
    const parsed = new URL(normalizedOrigin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname;
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (/^192\.168\.\d+\.\d+$/.test(host) || /^10\.\d+\.\d+\.\d+$/.test(host)) return true;
    const m172 = host.match(/^172\.(\d+)\.\d+\.\d+$/);
    if (m172) {
      const segundoOcteto = Number(m172[1]);
      return segundoOcteto >= 16 && segundoOcteto <= 31;
    }
    return false;
  } catch {
    return false;
  }
}

// Configuración de CORS (estricta en producción, restringida a local/LAN en desarrollo)
app.use(cors({
  origin: function (origin, callback) {
    if (!origin) {
      // Permitir solicitudes del mismo origen / monitor health checks (ej. UptimeRobot)
      return callback(null, true);
    }
    const normalizedOrigin = normalizeUrl(origin);

    // En producción: solo dominios explícitos autorizados
    if (isProduction) {
      if (baseAllowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }
      const corsErr = new Error('No permitido por CORS');
      corsErr.status = 403;
      return callback(corsErr);
    }

    // En desarrollo: permitir localhost, 127.0.0.1 e IPs LAN (192.168.x, 10.x, 172.16-31.x)
    if (baseAllowedOrigins.includes(normalizedOrigin) || esOrigenDevPermitido(normalizedOrigin)) {
      return callback(null, true);
    }
    const corsErr = new Error('No permitido por CORS (desarrollo)');
    corsErr.status = 403;
    callback(corsErr);
  },
  credentials: true
}));

// Parseo de JSON con límite estricto de tamaño para prevenir ataques DoS
app.use(express.json({ limit: '100kb' }));

// Liveness probe de Node.js en memoria (liveness check rápido, no bloqueante)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'API funcionando correctamente' });
});

// Endpoint de diagnóstico y keep-alive de base de datos PostgreSQL (Spec 024)
app.get('/api/health/db', async (req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ok',
      db: 'connected',
      message: 'Conexión a base de datos operativa'
    });
  } catch (err) {
    next(err);
  }
});

// Montar todas las rutas de la API
app.use('/api', routes);

// Middleware 404 para rutas no encontradas dentro de /api
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'Ruta no encontrada' });
});

// Middleware centralizado de manejo y sanitización de errores (Spec 024)
app.use(errorHandler);

// Inicialización del servidor
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Servidor PsicoLau corriendo en el puerto ${PORT} (Entorno: ${process.env.NODE_ENV || 'development'})`);
  });
}

module.exports = app;

