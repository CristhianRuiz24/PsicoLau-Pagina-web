/**
 * backend/scripts/migrarNotasCitasSpec028.js
 *
 * Script de migración idempotente bajo protocolo Zero Data Loss (§6.11 - Spec 028 RF-3).
 * Separa las etiquetas estructurales ('[BLOQUEO]', '[GRUPAL]', '[EVALUACION]', null) en `Cita.categoria`
 * y cifra el texto libre de observaciones hacia `Cita.notas` usando AES-256-GCM.
 *
 * Restricción de privacidad:
 *   Cero PII/PHI en salida de consola (solo conteos, IDs y etiquetas estructurales).
 *
 * Uso:
 *   node backend/scripts/migrarNotasCitasSpec028.js --dry-run   (Simulación de solo lectura, modo por defecto)
 *   node backend/scripts/migrarNotasCitasSpec028.js --apply     (Ejecución transaccional ACID en BD)
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const prisma = require('../src/config/db');
const { cifrar, esCifrado } = require('../src/utils/crypto');
const {
  ETIQUETAS_ESTRUCTURALES,
  limpiarPrefijosEstructurales,
  separarCategoriaYNotas
} = require('../src/utils/agendaHelpers');

/**
 * Evalúa una cita y determina si requiere migración hacia el esquema Spec 028.
 * Retorna `null` si ya cumple con categoría estructural pura y notas cifradas (o nulas).
 *
 * @param {{ id: number, categoria: string|null, notas: string|null }} cita
 * @returns {{ id: number, categoriaDestino: string|null, notasDestino: string|null, tieneNotas: boolean } | null}
 */
function planificarMigracionCita(cita) {
  if (!cita || typeof cita !== 'object') return null;

  const { categoriaEstructural, notasLimpias } = separarCategoriaYNotas(cita.categoria);
  const notasRaw = cita.notas;
  const tieneNotasRaw = notasRaw !== null && notasRaw !== undefined && String(notasRaw).trim() !== '';

  let notasDestino = null;
  if (tieneNotasRaw) {
    const notasTrim = String(notasRaw).trim();
    if (esCifrado(notasTrim)) {
      notasDestino = notasTrim;
    } else {
      const notaExistenteLimpia = limpiarPrefijosEstructurales(notasTrim) || notasTrim;
      const textoFinal = (notasLimpias && notasLimpias !== notaExistenteLimpia)
        ? `${notasLimpias} — ${notaExistenteLimpia}`
        : notaExistenteLimpia;
      notasDestino = textoFinal ? cifrar(textoFinal) : null;
    }
  } else {
    notasDestino = notasLimpias ? cifrar(notasLimpias) : null;
  }

  const categoriaCambia = cita.categoria !== categoriaEstructural;
  const notasCambia = (notasRaw === '')
    || (tieneNotasRaw && !esCifrado(String(notasRaw).trim()))
    || (!tieneNotasRaw && notasDestino !== null);

  if (!categoriaCambia && !notasCambia) {
    return null;
  }

  return {
    id: cita.id,
    categoriaDestino: categoriaEstructural,
    notasDestino,
    tieneNotas: notasDestino !== null
  };
}

/**
 * Ejecuta el análisis (--dry-run) o migración transaccional (--apply) sobre las citas indicadas.
 *
 * @param {{ dryRun?: boolean, where?: Object, prismaClient?: Object, log?: Console }} [options]
 */
async function ejecutarMigracionNotasCitas(options = {}) {
  const {
    dryRun = true,
    where = undefined,
    prismaClient = prisma,
    log = console
  } = options;

  log.log('=== MIGRACIÓN DE NOTAS DE CITAS A AES-256-GCM (SPEC 028 / §6.11) ===');
  log.log(`Modo: ${dryRun ? 'DRY-RUN (Simulación de solo lectura)' : 'APPLY (Ejecución transaccional ACID)'}`);

  const citas = await prismaClient.cita.findMany({
    ...(where ? { where } : {}),
    select: {
      id: true,
      categoria: true,
      notas: true
    },
    orderBy: { id: 'asc' }
  });

  const operaciones = [];
  for (const cita of citas) {
    const plan = planificarMigracionCita(cita);
    if (plan) {
      operaciones.push(plan);
    }
  }

  const yaMigradas = citas.length - operaciones.length;
  log.log(`- Total de citas analizadas: ${citas.length}`);
  log.log(`- Citas ya conformes (sin cambios): ${yaMigradas}`);
  log.log(`- Citas pendientes de migración: ${operaciones.length}`);

  if (operaciones.length > 0) {
    log.log('Resumen estructural (sin PII/PHI):');
    for (const op of operaciones) {
      const etiqueta = op.categoriaDestino || 'INDIVIDUAL';
      log.log(`  * Cita ID ${op.id} -> etiqueta=${etiqueta}, cifrarNotas=${op.tieneNotas}`);
    }
  }

  if (dryRun) {
    log.log('[DRY-RUN] Simulación concluida. Cero escrituras ejecutadas en base de datos.');
    return {
      dryRun: true,
      totalAnalizadas: citas.length,
      yaMigradas,
      pendientes: operaciones.length,
      migradas: 0,
      idsPendientes: operaciones.map((op) => op.id),
      verificacionOk: null
    };
  }

  if (operaciones.length === 0) {
    log.log('No hay citas pendientes por migrar. Base de datos ya conforme.');
    return {
      dryRun: false,
      totalAnalizadas: citas.length,
      yaMigradas,
      pendientes: 0,
      migradas: 0,
      idsMigradas: [],
      verificacionOk: true
    };
  }

  await prismaClient.$transaction(async (tx) => {
    for (const op of operaciones) {
      await tx.cita.update({
        where: { id: op.id },
        data: {
          categoria: op.categoriaDestino,
          notas: op.notasDestino
        }
      });
    }
  }, { timeout: 60000 });

  // Verificación post-migración obligatoria (§6.11 Fase 4)
  const verificacion = await prismaClient.cita.findMany({
    ...(where ? { where } : {}),
    select: {
      id: true,
      categoria: true,
      notas: true
    },
    orderBy: { id: 'asc' }
  });

  const errores = [];
  for (const row of verificacion) {
    const categoriaValida = row.categoria === null || ETIQUETAS_ESTRUCTURALES.has(row.categoria);
    const notasValidas = row.notas === null || esCifrado(row.notas);
    if (!categoriaValida || !notasValidas) {
      errores.push(row.id);
    }
  }

  if (errores.length > 0) {
    throw new Error(
      `Verificación post-migración fallida: ${errores.length} cita(s) no quedaron conformes (IDs: ${errores.join(', ')}).`
    );
  }

  log.log(`✅ Migración completada y verificada: ${operaciones.length} cita(s) migradas con AES-256-GCM.`);

  return {
    dryRun: false,
    totalAnalizadas: citas.length,
    yaMigradas,
    pendientes: operaciones.length,
    migradas: operaciones.length,
    idsMigradas: operaciones.map((op) => op.id),
    verificacionOk: true
  };
}

async function main() {
  const args = process.argv.slice(2);
  const quiereApply = args.includes('--apply') && !args.includes('--dry-run');
  const dryRun = !quiereApply;

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL no está definida en el entorno.');
  }

  if (!dryRun && process.env.NODE_ENV === 'production') {
    const confirmado = args.includes('--confirm-production') || process.env.CONFIRM_PROD_MIGRATION === 'true';
    if (!confirmado) {
      throw new Error(
        'SEGURIDAD §6.11: Ejecución --apply bloqueada en NODE_ENV=production sin bandera explícita --confirm-production.'
      );
    }
  }

  await ejecutarMigracionNotasCitas({ dryRun });
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error('❌ Error en migración de notas Spec 028:', err.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = {
  planificarMigracionCita,
  ejecutarMigracionNotasCitas
};
