# Tareas Atómicas — Spec 032: Hardening Backend, Limpieza de Dependencias, Auditoría NOM-004 y CI

> Gobernanza SDD Multiagente: Cada tarea atómica se delega al subagente correspondiente y es auditada en **modo estricto de solo lectura** por `auditor-calidad` (`pro`) antes de avanzar a la siguiente tarea.

---

## `T1`: Limpieza de Dependencias Backend (`RF-1`) y Reproducibilidad CI en `.gitignore` (`RF-3`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `backend/package.json` y `backend/package-lock.json`
  - `.gitignore` (raíz)
- **Acciones**:
  - Ejecutar `npm --prefix backend uninstall nodemailer` y actualizar en `backend/package-lock.json` las transitivas compatibles (`proxy-addr`, `body-parser`, `qs`) sin actualizar `zod` a v4 (reservado a Spec 033).
  - Actualizar `.gitignore` raíz para dejar de ignorar `package.json` y `/scripts/`, ignorando explícitamente solo `scripts/iniciar.bat`, `scripts/iniciar.ps1` y `/scratch/`.
- **Hecho cuando**:
  - `nodemailer` no aparece en `backend/package.json` ni en `backend/package-lock.json`.
  - `npm --prefix backend audit --omit=dev --audit-level=low` reporta únicamente `zod` (1 alerta), con `0` alertas en `proxy-addr`, `body-parser`, `qs` y `nodemailer`.
  - `git status` muestra `package.json` y los scripts `.js` bajo `scripts/` como rastreables, manteniendo ignorados `scripts/iniciar.bat` y `scripts/iniciar.ps1`.
  - Pasan `npm run test:secrets`, `npm run lint`, `npm run test:syntax`, `npm run test:imports` y `npm run test:cachebust`.

---

## `T2`: Consentimiento LFPDPPP `privacyCheck: z.literal(true)` en `citaSchema` (`RF-2`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `backend/src/utils/validators.js`
  - `backend/scripts/testValidators.js`
  - `backend/scripts/testBlindajeEntradas.js`
  - `backend/scripts/testSanitizacionErroresSpec024.js`
- **Acciones**:
  - Agregar `privacyCheck: z.literal(true, ...)` a `citaSchema` en `validators.js`.
  - Añadir pruebas unitarias en `testValidators.js` validando el rechazo de `privacyCheck` ausente, `false`, `"true"`, `1` y `null` (`ASR = 0%`).
  - Actualizar payloads legítimos en `testBlindajeEntradas.js` y `testSanitizacionErroresSpec024.js` enviando `privacyCheck: true`.
- **Hecho cuando**:
  - `POST /api/citas/public` rechaza con HTTP 400 cualquier petición sin `privacyCheck: true`.
  - `npm run test:validators`, `testBlindajeEntradas.js`, `testSanitizacionErroresSpec024.js` y `npm --prefix backend run lint` pasan al 100%.

---

## `T3`: Homologación de `debeOmitirRateLimit` (`RF-4`) y Auditoría NOM-004 en `eliminarPaciente` (`RF-4`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `backend/src/routes/agenda.js`
  - `backend/src/routes/pacientes.js`
  - `backend/src/routes/expedientes.js`
  - `backend/src/routes/auth.js`
  - `backend/src/controllers/directorioPacientesController.js`
- **Acciones**:
  - Configurar `skip: (req) => debeOmitirRateLimit(req)` en `agendaLimiter`, `agendaMutationLimiter`, `pacientesLimiter`, `expedientesLimiter`, `loginLimiter` y `cambiarPasswordLimiter`.
  - Importar `registrarAuditoria` en `directorioPacientesController.js` y registrar `ELIMINACION_PACIENTE` (`recurso: 'Paciente'`, `recursoId: pacienteId`, `detalles: { totalCitas }`) tras la transacción de `eliminarPaciente`, libre de PII/PHI.
- **Hecho cuando**:
  - Los 6 limitadores delegan en `debeOmitirRateLimit(req)` (retornando `false` en `NODE_ENV=production`).
  - `eliminarPaciente` invoca `registrarAuditoria` con metadatos sanitizados y sin bloquear la respuesta si fallara el log.
  - `npm --prefix backend run lint` pasa con 0 errores y 0 advertencias.

---

## `T4`: Corrección de Comparación Cifrada en `agendaHelpers.js` y `alcance` en `eliminarCita` (`RF-5`)
- **Responsable**: `builder-backend` (`Model: "pro"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - `backend/src/utils/agendaHelpers.js`
  - `backend/src/controllers/agendaController.js`
- **Acciones**:
  - En `buscarOCrearPacienteParaCita` (`agendaHelpers.js`), descifrar `paciente` con `descifrarPaciente(paciente)` antes de comparar `telefono` y `email`, retornando el objeto descifrado si `updatePlano` queda vacío.
  - En `eliminarCita` (`agendaController.js`), resolver `const alcance = req.body?.alcance || req.query?.alcance || 'SOLO_ESTA';`.
- **Hecho cuando**:
  - Localizar un paciente por `emailHash` con mismo `telefono` y `email` no dispara `prisma.paciente.update`.
  - `DELETE /api/agenda/citas/:id?alcance=ESTA_Y_SIGUIENTES` con cuerpo `{}` procesa el alcance `ESTA_Y_SIGUIENTES`.
  - `npm --prefix backend run lint` pasa con 0 errores y 0 advertencias.

---

## `T5`: Suite `testHardeningSpec032.js`, Pre-Vuelo Integral y Cierre SDD (`RF-6`)
- **Responsable**: `builder-backend` (`Model: "pro"`) + `devops` (`Model: "flash"`)
- **Auditoría**: `auditor-calidad` (`Model: "pro"`, solo lectura)
- **Archivos**:
  - Crear `backend/scripts/testHardeningSpec032.js`
  - Actualizar `overview/session.md` y `overview/tasks.md` al recibir dictamen `APROBADO`
- **Acciones**:
  - Escribir pruebas para `RF-1`..`RF-5` en `backend/scripts/testHardeningSpec032.js` incluyendo casos adversarios (`ASR = 0%`) y bloque `finally` con limpieza determinista (§7.6).
  - Ejecutar todas las compuertas: `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `npm run test:validators`, `npm run lint`, `node backend/scripts/verifySecurityHeaders.js`, `npm --prefix backend audit --omit=dev` y `npm --prefix backend test`.
  - Emitir dictamen final `auditor-calidad` y reporte `devops` (sin ejecutar `git push origin main` sin aprobación explícita del usuario).
- **Hecho cuando**:
  - `testHardeningSpec032.js` y el 100% de la suite backend + compuertas estáticas aprueban sin regresiones, y `auditor-calidad` emite `✅ APROBADO`.
