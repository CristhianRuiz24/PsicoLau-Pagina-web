# Tareas Atómicas — Spec 033: Migración a Zod v4 (`zod@4.6+`) y Blindaje de Validadores

> Gobernanza SDD Multiagente: Cada tarea atómica se delega al subagente `builder-backend` (`pro`) y es auditada en **modo estricto de solo lectura** por `auditor-calidad` (`pro`) antes de avanzar a la siguiente tarea.

---

## `T1`: Instalación de `zod@^4.6.7` y Verificación de `npm audit` = 0 (`RF-1`)
- **Responsable**: Orquestador (instalación npm con red) + `builder-backend` (`Model: "pro"`, verificación)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `backend/package.json`
  - `backend/package-lock.json`
- **Acciones**:
  - Ejecutar `npm --prefix backend install zod@^4.6.7` (actualizando la dependencia de `^3.22.4` a `^4.6.7`).
  - Confirmar con `npm --prefix backend audit --omit=dev --audit-level=low` y `npm --prefix backend audit --audit-level=low` que existen **`0` vulnerabilidades**.
  - Verificar rápidamente en Node la versión resuelta (`require('zod/package.json').version >= 4.6.6`) y qué errores/cambios exactos disparan las pruebas actuales de `validators.js` para guiar `T2`.
- **Hecho cuando**:
  - `backend/package.json` declara `"zod": "^4.6.7"` (o superior en `^4.x`), `backend/package-lock.json` resuelve `>= 4.6.6`, y ambos comandos `npm audit` reportan **`0` vulnerabilidades**.

---

## `T2`: Migración de `validators.js` a Zod v4 y Sincronización de Tests de Esquemas (`RF-2`, `RF-4`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `backend/src/utils/validators.js`
  - `backend/scripts/testValidators.js`
  - `backend/scripts/testConsentimientoLFPDPPP.js`
- **Acciones**:
  - Migrar `errorMap`, `required_error` e `invalid_type_error` en `validators.js` al parámetro `error` nativo de Zod v4 (incluyendo verificación `.trim()` + email sin warnings ni pérdida de reglas).
  - Actualizar `.error.errors` → `.error.issues` en `testValidators.js` y `testConsentimientoLFPDPPP.js`.
  - Verificar `0` ocurrencias de `errorMap`, `required_error` o `invalid_type_error` en `backend/src/`.
- **Hecho cuando**:
  - `npm run test:validators` (`22/22`), `node --test backend/scripts/testConsentimientoLFPDPPP.js` y `npm --prefix backend run lint` aprueban al 100% con los mismos mensajes en español y `ASR = 0%`.

---

## `T3`: Migración de `errorHandler.js` y Controladores (`.issues`), más Sincronización de `testHardeningSpec032.js` (`RF-3`, `RF-4`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `backend/src/middlewares/errorHandler.js`
  - `backend/src/controllers/authController.js`
  - `backend/src/controllers/configuracionController.js`
  - `backend/scripts/testHardeningSpec032.js`
- **Acciones**:
  - Actualizar `errorHandler.js` (`ZodError`) para leer `err.issues` con respaldo a `err.errors`, preservando el contrato HTTP 400 `{ success: false, message, errors }` y CWE-209.
  - Actualizar `authController.js` (`validacion.error.issues[0]?.message`) y `configuracionController.js` (`validacion.error.issues[0]?.message` y `errors: validacion.error.issues`).
  - Actualizar `testHardeningSpec032.js` para validar `zod` en rama `^4.` (`>= 4.6.6`, sucesión documentada desde Spec 032).
- **Hecho cuando**:
  - `0` referencias a `.error.errors` o `err.errors` como lectura exclusiva en `backend/src/`.
  - `testMiddlewareErroresYSalud.js`, `testSanitizacionErroresSpec024.js`, `testRecordatoriosConfigSpec028.js`, `testAuditoriaYRevocacionJwtSpec028.js`, `testHardeningSpec032.js` y `npm --prefix backend test` pasan al 100%, junto con `npm --prefix backend run lint`.

---

## `T4`: Suite `testMigracionZodV4Spec033.js`, Pre-Vuelo `devops` y Cierre SDD (`RF-5`)
- **Responsable**: `builder-backend` (`Model: "pro"`) + `devops` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `backend/scripts/testMigracionZodV4Spec033.js`
  - Actualizar `specs/033-*/spec.md`, `overview/session.md` y `overview/tasks.md` tras dictamen `✅ APROBADO`
- **Acciones**:
  - Crear `backend/scripts/testMigracionZodV4Spec033.js` (`node:test` + `node:assert/strict`) verificando: `zod >= 4.6.6`, ausencia de APIs v3 removidas en `backend/src/`, compatibilidad dual de `errorHandler.js`, mensajes en español y trim en los 8 esquemas, contratos HTTP 400 en endpoints reales/efímeros y pruebas adversarias (XSS, CSV, LFPDPPP, arreglos/cadenas sobredimensionadas con `ASR = 0%`) con limpieza en `finally`/`after`.
  - Ejecutar pre-vuelo completo (`npm --prefix backend test`, `npm run test:validators`, `npm run lint`, `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `node backend/scripts/verifySecurityHeaders.js`, `npm --prefix backend audit --audit-level=low`).
  - Emitir dictamen `auditor-calidad` y reporte `devops` (sin `git commit`/`git push` sin confirmación explícita).
- **Hecho cuando**:
  - `testMigracionZodV4Spec033.js` y el 100% de las pruebas y compuertas aprueban, `npm audit` = `0` vulnerabilidades y `auditor-calidad` emite `✅ APROBADO`.
