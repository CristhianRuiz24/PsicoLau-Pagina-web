# Spec 032 — Hardening Backend, Limpieza de Dependencias, Auditoría NOM-004 y CI

- **Estado**: Completada y Aprobada (2026-12-04)
- **Fecha**: 2026-12-04
- **Prioridad**: Alta (Seguridad, Cumplimiento LFPDPPP/NOM-004, Bugs Lógicos y Reproducibilidad CI)
- **Relacionadas**:
  - Auditoría Técnica Integral y Cumplimiento SDD (`2026-12-04`, hallazgos `AUD-01` parcial, `AUD-02`, `AUD-03`, `AUD-04` y `AUD-05`)
  - Spec 015 / Spec 021 (Blindaje de entradas y cumplimiento LFPDPPP §6.12)
  - Spec 017 / Spec 028 (Cifrado AES-256-GCM, Blind Index y bitácora NOM-004)
  - Spec 019 / Spec 023 (Aislamiento de Rate Limiter y compuertas fail-fast CI)

---

## 1. Contexto y Motivación

La auditoría forense integral sobre el commit `6a6c6b7` verificó una postura sólida en cifrado y CSP, pero identificó **5 brechas operativas y de seguridad** en backend y CI que pueden remediarse sin cambios de interfaz ni migraciones de base de datos:
1. `nodemailer@^10.0.3` permanece en `backend/package.json` con `0` usos en código (el transporte usa Resend vía `fetch`), aportando 1 alerta `High` (10 advisories), junto con alertas en transitivas de `express` (`proxy-addr`, `body-parser`, `qs`).
2. `POST /api/citas/public` (`citaSchema`) carece de `privacyCheck: z.literal(true)`, dejando un vector sin validación LFPDPPP (§6.12).
3. El `.gitignore` raíz excluye `package.json` y `/scripts/`, impidiendo que los guardias `npm run test:*` y `.agents/hooks.json` (`scripts/hooks/quickCheck.js`) sean reproducibles en un clon limpio.
4. Tres rutas autenticadas (`agenda.js`, `pacientes.js`, `expedientes.js`) y `auth.js` omiten el helper homogéneo `debeOmitirRateLimit(req)`, y `eliminarPaciente` borra registros clínicos sin dejar traza en `LogAuditoriaClinica`.
5. `buscarOCrearPacienteParaCita` compara `telefono` y `email` contra un objeto `paciente` aún cifrado cuando se resuelve por `emailHash`, y `eliminarCita` ignora `req.query.alcance` cuando `req.body` llega como objeto vacío `{}`.

---

## 2. Alcance y Exclusiones

### En Alcance
- Remediación completa de los hallazgos `AUD-01` (sin *breaking changes*), `AUD-02`, `AUD-03`, `AUD-04` y `AUD-05`.
- Conservación y blindaje de `POST /api/citas/public` con consentimiento expreso LFPDPPP (`privacyCheck: z.literal(true)`).
- Cobertura unitaria e integral dedicada (`backend/scripts/testHardeningSpec032.js`) con pruebas adversarias (`ASR = 0%`) y limpieza automática en `finally` (§7.6).

### Fuera de Alcance (Explícito)
- Migración *breaking change* de `zod` v3 → v4 (aislada en **Spec 033**).
- Refactorización DRY, limpieza XSS/UX de frontend y cache-busting `?v=1.07` en `panel/js/` (aislados en **Spec 034**).
- Cambios en `backend/prisma/schema.prisma`, migraciones DDL, cambios visuales o modificación de `_headers`.

---

## 3. Requisitos Funcionales (Notación EARS)

### `RF-1`: Limpieza de Dependencias Backend sin Breaking Changes (`AUD-01` parcial)
- **EARS**: *CUANDO* se inspeccione el manifiesto y árbol de dependencias de producción del backend, *EL SISTEMA DEBERÁ* prescindir de la dependencia no utilizada `nodemailer` y resolver en `backend/package-lock.json` las actualizaciones compatibles de `proxy-addr`, `body-parser` y `qs` sin romper contratos HTTP ni el arranque del servidor.
- **Criterios**:
  - `nodemailer` no figura en `backend/package.json` ni en `backend/package-lock.json`.
  - `npm --prefix backend audit --omit=dev --audit-level=low` reporta únicamente la alerta conocida de `zod` v3 (reservada a Spec 033), eliminando las alertas de `nodemailer`, `proxy-addr`, `body-parser` y `qs`.
  - Cero referencias rotas a `nodemailer` en `backend/src/` y `backend/scripts/`.

### `RF-2`: Consentimiento Expreso LFPDPPP en `POST /api/citas/public` (`AUD-02` / §6.12)
- **EARS**: *CUANDO* un cliente envíe una solicitud a `POST /api/citas/public` o invoque `citaSchema`, *EL SISTEMA DEBERÁ* exigir explícitamente `privacyCheck: z.literal(true)` y rechazar con HTTP 400 cualquier payload sin consentimiento booleano estricto (`false`, `"true"`, `1`, `null`, ausente) sin persistir datos en PostgreSQL.
- **Criterios**:
  - `citaSchema` en `backend/src/utils/validators.js` incluye `privacyCheck: z.literal(true)` con mensaje institucional claro en español.
  - Los tests existentes que ejercitan `citaSchema` o `POST /api/citas/public` con casos válidos (`testValidators.js`, `testBlindajeEntradas.js`, `testSanitizacionErroresSpec024.js`) se actualizan enviando `privacyCheck: true`.

### `RF-3`: Reproducibilidad CI de `package.json` y `scripts/` en Git (`AUD-03`)
- **EARS**: *EL SISTEMA DEBERÁ* mantener rastreados en el control de versiones Git el `package.json` raíz y los scripts de automatización/guardias (`scripts/*.js`, `scripts/hooks/quickCheck.js`), manteniendo excluidos únicamente los lanzadores locales específicos del entorno (`scripts/iniciar.bat`, `scripts/iniciar.ps1`) y `/scratch/`.
- **Criterios**:
  - `.gitignore` raíz no ignora `package.json` ni `scripts/*.js` ni `scripts/hooks/`.
  - `git ls-files package.json scripts/` o `git status` muestra `package.json` y los 7 scripts `.js` listos para rastreo en Git (excluyendo `iniciar.bat` / `iniciar.ps1`).
  - Todas las compuertas `npm run test:syntax`, `test:imports`, `test:cachebust`, `test:secrets` y `quickCheck.js` ejecutan sin errores.

### `RF-4`: Homologación de Rate Limiting y Auditoría NOM-004 en `eliminarPaciente` (`AUD-04`)
- **EARS**: *MIENTRAS* el backend procese solicitudes en entorno `test` o desde loopback en `development`, *EL SISTEMA DEBERÁ* aplicar de manera uniforme `debeOmitirRateLimit(req)` en todos los limitadores (`agenda.js`, `pacientes.js`, `expedientes.js`, `auth.js`), conservando la protección estricta (`false`) en `production`; y *CUANDO* se elimine un paciente mediante `DELETE /api/pacientes/:id`, *EL SISTEMA DEBERÁ* registrar un evento inmutable `ELIMINACION_PACIENTE` en `LogAuditoriaClinica` libre de PII/PHI y no bloqueante.
- **Criterios**:
  - `agendaLimiter`, `agendaMutationLimiter`, `pacientesLimiter`, `expedientesLimiter`, `loginLimiter` y `cambiarPasswordLimiter` usan `skip: (req) => debeOmitirRateLimit(req)`.
  - `eliminarPaciente` en `backend/src/controllers/directorioPacientesController.js` invoca `registrarAuditoria({ accion: 'ELIMINACION_PACIENTE', recurso: 'Paciente', recursoId: pacienteId, req, detalles: { totalCitas: citaIds.length } })` tras completar exitosamente `prisma.$transaction`, sin incluir nombre, correo ni teléfono en `detalles`.

### `RF-5`: Corrección de Comparación Cifrada en `agendaHelpers.js` y Resolución de `alcance` en `eliminarCita` (`AUD-05`)
- **EARS**: *CUANDO* `buscarOCrearPacienteParaCita` localice un paciente existente mediante `emailHash`, *EL SISTEMA DEBERÁ* descifrar el registro antes de comparar `telefono` y `email` para evitar escrituras redundantes en PostgreSQL; y *CUANDO* `eliminarCita` procese `DELETE /api/agenda/citas/:id`, *EL SISTEMA DEBERÁ* resolver `alcance` desde `req.body?.alcance || req.query?.alcance || 'SOLO_ESTA'` incluso cuando `req.body` sea un objeto vacío `{}`.
- **Criterios**:
  - Si el paciente encontrado por `emailHash` ya tiene exactamente el mismo `telefono` y un `email` real coincidente, `prisma.paciente.update` NO es invocado cuando no cambian `enlaceZoom` ni `tarifaDefecto`.
  - `DELETE /api/agenda/citas/:id?alcance=ESTA_Y_SIGUIENTES` con cuerpo `{}` ejecuta la eliminación de serie (`ESTA_Y_SIGUIENTES`) correctamente.

### `RF-6`: Suite Automatizada Dedicada y No-Regresión Integral
- **EARS**: *CUANDO* se ejecute la suite del proyecto tras implementar la Spec 032, *EL SISTEMA DEBERÁ* validar todos los requisitos `RF-1` a `RF-5` mediante `backend/scripts/testHardeningSpec032.js` (con pruebas adversarias `ASR = 0%` y limpieza `finally`) y superar el 100% de las compuertas y pruebas existentes sin regresiones.

---

## 4. Criterios de Aceptación (`CA`)

- **`CA-01`**: `nodemailer` eliminado de `backend/package.json` y `backend/package-lock.json`; `npm --prefix backend audit --omit=dev` libre de `nodemailer`, `proxy-addr`, `body-parser` y `qs`.
- **`CA-02`**: `citaSchema` rechaza `privacyCheck` ausente, `false`, `"true"`, `1` o `null` (`ASR = 0%`); `POST /api/citas/public` sin `privacyCheck: true` responde HTTP 400 sin crear paciente ni cita.
- **`CA-03`**: `package.json` raíz y todos los `.js` de `scripts/` y `scripts/hooks/` dejan de estar ignorados en `.gitignore`, manteniendo ignorados `scripts/iniciar.bat` y `scripts/iniciar.ps1`.
- **`CA-04`**: Los 6 rate limiters en `agenda.js`, `pacientes.js`, `expedientes.js` y `auth.js` utilizan `debeOmitirRateLimit(req)` (y devuelven `false` con `NODE_ENV=production`).
- **`CA-05`**: `DELETE /api/pacientes/:id` registra en `LogAuditoriaClinica` el evento `ELIMINACION_PACIENTE` (`recurso: 'Paciente'`, `recursoId`, `detalles: { totalCitas }`) sin PII/PHI y sin abortar la respuesta HTTP 200 si fallara el logger.
- **`CA-06`**: `buscarOCrearPacienteParaCita` con paciente resuelto vía `emailHash` y mismo teléfono/email no ejecuta `prisma.paciente.update`.
- **`CA-07`**: `DELETE /api/agenda/citas/:id?alcance=ESTA_Y_SIGUIENTES` con `body: {}` elimina la cita y sus futuras de serie.
- **`CA-08`**: `backend/scripts/testHardeningSpec032.js` pasa al 100% con limpieza en `finally`, y toda la suite (`npm test`, `npm run lint`, `test:syntax`, `test:imports`, `test:cachebust`, `test:secrets`) aprueba al 100%.
