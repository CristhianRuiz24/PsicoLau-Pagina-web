# Plan Técnico — Spec 032: Hardening Backend, Limpieza de Dependencias, Auditoría NOM-004 y CI

## 1. Arquitectura y Contratos Afectados

Esta especificación opera exclusivamente sobre dependencias, configuración Git/CI, validadores, rutas y controladores/helpers del backend. **No modifica `backend/prisma/schema.prisma`, no requiere migraciones DDL en Supabase, no altera archivos de `panel/js/` ni `_headers`.**

### Módulos Afectados
1. **Dependencias y CI**:
   - `backend/package.json`, `backend/package-lock.json`
   - `.gitignore` (raíz)
2. **Validación LFPDPPP (`POST /api/citas/public`)**:
   - `backend/src/utils/validators.js` (`citaSchema`)
   - `backend/scripts/testValidators.js`, `backend/scripts/testBlindajeEntradas.js`, `backend/scripts/testSanitizacionErroresSpec024.js`
3. **Rate Limiting y Bitácora NOM-004**:
   - `backend/src/routes/agenda.js`
   - `backend/src/routes/pacientes.js`
   - `backend/src/routes/expedientes.js`
   - `backend/src/routes/auth.js`
   - `backend/src/controllers/directorioPacientesController.js` (`eliminarPaciente`)
4. **Lógica de Agenda**:
   - `backend/src/utils/agendaHelpers.js` (`buscarOCrearPacienteParaCita`)
   - `backend/src/controllers/agendaController.js` (`eliminarCita`)
5. **Verificación Dedicada**:
   - `backend/scripts/testHardeningSpec032.js`

---

## 2. Decisiones Técnicas y Alternativas Descartadas

### DT-1: Aislar la actualización breaking-change de `zod` v4 en Spec 033
- **Decisión**: En Spec 032 solo se remueve `nodemailer` (0 usos) y se actualizan transitivas compatibles (`proxy-addr`, `body-parser`, `qs`), dejando `zod@^3.22.4` intacto hasta Spec 033.
- **Alternativa descartada**: Actualizar `zod` a `4.6.x` dentro de Spec 032.
- **Motivo**: `zod` v4 cambia `.errors` por `.issues` y reemplaza `errorMap`/`required_error`/`invalid_type_error` en `validators.js`, `errorHandler.js`, `authController.js` y `configuracionController.js`. Aislarlo en Spec 033 permite desplegar primero con mínimo riesgo las correcciones críticas de LFPDPPP, NOM-004, bugs lógicos y CI.

### DT-2: Mantener `POST /api/citas/public` blindado con `privacyCheck: z.literal(true)`
- **Decisión**: Conservar el endpoint público por compatibilidad con integraciones/tests existentes, añadiendo `privacyCheck: z.literal(true)` en `citaSchema` (regla §6.12 de `AGENTS.md`).
- **Alternativa descartada**: Eliminar el endpoint y su ruta en `routes/citas.js`.
- **Motivo**: Decisión explícita del usuario tras el diagnóstico de auditoría; preserva compatibilidad mientras cierra la brecha jurídica LFPDPPP.

### DT-3: Versionado selectivo en `scripts/`
- **Decisión**: Retirar `package.json` y `/scripts/` de `.gitignore` raíz, añadiendo exclusión puntual únicamente para `scripts/iniciar.bat`, `scripts/iniciar.ps1` y manteniendo `/scratch/`.
- **Alternativa descartada**: Versionar también `iniciar.bat`/`iniciar.ps1` o dejar `scripts/` ignorado.
- **Motivo**: Los lanzadores locales de escritorio dependen del entorno del operador, pero los scripts de prueba (`testFrontendSyntax.js`, `testModuleImports.js`, `testCacheBusting.js`, `checkSecretsGuard.js`, `bumpVersion.js`, `dev.js`, `hooks/quickCheck.js`) son indispensables para CI y `.agents/hooks.json`.

### DT-4: Uso uniforme de `debeOmitirRateLimit(req)` en `auth.js`
- **Decisión**: Sustituir `skip: () => process.env.NODE_ENV === 'test'` en `loginLimiter` y `cambiarPasswordLimiter` por `skip: (req) => debeOmitirRateLimit(req)` y aplicarlo en `agenda.js`, `pacientes.js` y `expedientes.js`.
- **Alternativa descartada**: Dejar `auth.js` solo con `NODE_ENV === 'test'`.
- **Motivo**: `debeOmitirRateLimit(req)` garantiza el mismo comportamiento en `test` (omite siempre), `production` (nunca omite, `false` estricto) y `development` (solo loopback `127.0.0.1`/`::1` para evitar falsos positivos HTTP 429 al probar en local).

---

## 3. Contratos Detallados

1. **`citaSchema` (`backend/src/utils/validators.js`)**:
   - Agrega:
     ```js
     privacyCheck: z.literal(true, {
       errorMap: () => ({ message: "Debes aceptar el Aviso de Privacidad para agendar tu cita" })
     })
     ```
2. **`eliminarPaciente` (`backend/src/controllers/directorioPacientesController.js`)**:
   - Captura `let totalCitasEliminadas = 0;` desde la transacción y, tras concluir `prisma.$transaction`, ejecuta:
     ```js
     await registrarAuditoria({
       accion: 'ELIMINACION_PACIENTE',
       recurso: 'Paciente',
       recursoId: pacienteId,
       req,
       detalles: { totalCitas: totalCitasEliminadas }
     });
     ```
3. **`buscarOCrearPacienteParaCita` (`backend/src/utils/agendaHelpers.js`)**:
   - En la rama `else` (paciente existente), descifrar primero:
     ```js
     const pacientePlano = descifrarPaciente(paciente);
     ```
   - Comparar `pacientePlano.telefono !== telefonoLimpio` y `(!pacientePlano.email || pacientePlano.email.startsWith('sin-email-'))`, y retornar `pacientePlano` si `Object.keys(updatePlano).length === 0`.
4. **`eliminarCita` (`backend/src/controllers/agendaController.js`)**:
   - Sustituir `const { alcance = 'SOLO_ESTA' } = req.body || req.query || {};` por:
     ```js
     const alcance = req.body?.alcance || req.query?.alcance || 'SOLO_ESTA';
     ```

---

## 4. Estrategia de Verificación

- `npm --prefix backend audit --omit=dev --audit-level=low`: verificar reducción de 5 a 1 vulnerabilidad (`zod`), 0 vulnerabilidades en `nodemailer`, `proxy-addr`, `body-parser`, `qs`.
- `node scripts/checkSecretsGuard.js --history` (tras des-ignorar `package.json` y `scripts/*.js`): 0 secretos.
- `npm run test:validators`: validación unitaria en memoria de `citaSchema` con casos válidos y adversarios de `privacyCheck`.
- `npm --prefix backend test`: inclusión automática de `testHardeningSpec032.js` y aprobación al 100% de los 43 archivos de prueba sin regresiones.
- `npm run lint`, `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`.
