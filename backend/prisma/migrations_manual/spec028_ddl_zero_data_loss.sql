-- Spec 028: Seguridad Clínica Avanzada, Cifrado de Notas en Citas y Políticas de Recordatorios
-- Protocolo Zero Data Loss (§6.11 - Fase 2: DDL Pre-Despliegue Manual en Supabase SQL Editor)
-- Script PostgreSQL 100% idempotente y no destructivo.
--
-- Instrucciones de despliegue en Producción:
--   1. Exportar respaldo físico previo (Fase 1).
--   2. Ejecutar este script completo en el SQL Editor de Supabase Producción antes del deploy.
--   3. Verificar que todas las sentencias concluyen sin errores antes de desplegar backend.

-- 1. Control de versión de sesión JWT en Usuario (RF-1)
ALTER TABLE "Usuario"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1;

-- 2. Columna cifrada AES-256-GCM para observaciones privadas en Cita (RF-3)
ALTER TABLE "Cita"
  ADD COLUMN IF NOT EXISTS "notas" TEXT;

-- 3. Bitácora clínica inmutable NOM-004 libre de PII/PHI (RF-2)
CREATE TABLE IF NOT EXISTS "LogAuditoriaClinica" (
  "id"        SERIAL NOT NULL,
  "usuarioId" INTEGER,
  "accion"    TEXT NOT NULL,
  "recurso"   TEXT NOT NULL,
  "recursoId" INTEGER,
  "ip"        TEXT,
  "userAgent" TEXT,
  "detalles"  TEXT,
  "creadoEn"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LogAuditoriaClinica_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'LogAuditoriaClinica_usuarioId_fkey'
      AND conrelid = to_regclass('"LogAuditoriaClinica"')
  ) THEN
    ALTER TABLE "LogAuditoriaClinica"
      ADD CONSTRAINT "LogAuditoriaClinica_usuarioId_fkey"
      FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "LogAuditoriaClinica_recurso_recursoId_idx"
  ON "LogAuditoriaClinica"("recurso", "recursoId");

CREATE INDEX IF NOT EXISTS "LogAuditoriaClinica_creadoEn_idx"
  ON "LogAuditoriaClinica"("creadoEn");

CREATE INDEX IF NOT EXISTS "LogAuditoriaClinica_usuarioId_idx"
  ON "LogAuditoriaClinica"("usuarioId");

-- 4. Configuración singleton de políticas de puntualidad y reagenda (RF-4)
CREATE TABLE IF NOT EXISTS "ConfiguracionRecordatorio" (
  "id"                         SERIAL NOT NULL,
  "politicaCancelacion"        TEXT DEFAULT 'Si necesitas reagendar, te solicitamos notificar con al menos 24 horas de anticipación.',
  "tiempoPuntualidadMinutos"   INTEGER NOT NULL DEFAULT 5,
  "incluirPuntualidadEmail"    BOOLEAN NOT NULL DEFAULT true,
  "incluirPuntualidadWhatsapp" BOOLEAN NOT NULL DEFAULT true,
  "incluirPoliticaEmail"       BOOLEAN NOT NULL DEFAULT true,
  "incluirPoliticaWhatsapp"    BOOLEAN NOT NULL DEFAULT true,
  "actualizadoEn"              TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ConfiguracionRecordatorio_pkey" PRIMARY KEY ("id")
);

-- 5. Blindaje Row Level Security consistente con las tablas existentes en Supabase
--    (Bloquea exposición vía PostgREST anon/authenticated; el backend con rol postgres opera vía BYPASSRLS)
ALTER TABLE "LogAuditoriaClinica" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConfiguracionRecordatorio" ENABLE ROW LEVEL SECURITY;
