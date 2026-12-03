# Tareas de Implementación 028 — Seguridad Clínica Avanzada, Cifrado de Notas en Citas y Políticas de Recordatorios

> **Regla de ejecución**: Implementar y verificar una sola tarea atómica a la vez delegando en el subagente especialista correspondiente, y validar con `auditor-calidad` antes de avanzar a la siguiente.

---

## 📋 Lista de Tareas Atómicas

### [x] T1: Esquema Prisma, DDL Pre-Despliegue Zero Data Loss (§6.11) y Sincronización en Supabase Dev
- **Subagente asignado**: `builder-backend` (con revisión obligatoria de `auditor-calidad`)
- **Requisitos EARS**: `RF-1`, `RF-2`, `RF-3`, `RF-4`, `RF-5`
- **Archivos**:
  - `backend/prisma/schema.prisma` (Modificar)
  - `backend/prisma/migrations_manual/spec028_ddl_zero_data_loss.sql` (Crear)
- **Acción**:
  - Añadir `tokenVersion Int @default(1)` y relación `auditorias LogAuditoriaClinica[]` en `Usuario`.
  - Añadir `notas String? @db.Text` en `Cita`.
  - Crear los modelos `LogAuditoriaClinica` (con índices en `[recurso, recursoId]`, `[creadoEn]`, `[usuarioId]` y `onDelete: SetNull`) y `ConfiguracionRecordatorio` (valores por defecto seguros).
  - Redactar `spec028_ddl_zero_data_loss.sql` con sentencias SQL idempotentes (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`) no destructivas para Producción.
  - Ejecutar `npx prisma generate` y `npx prisma db push` únicamente contra Supabase Dev (`DATABASE_URL` local).
- **Hecho cuando**:
  - `npx prisma validate` aprueba sin errores, el cliente Prisma se regenera y Supabase Dev refleja los 4 cambios sin pérdida de datos ni advertencias destructivas.

---

### [x] T2: Revocación Real de JWT (`tokenVersion` + `/api/auth/logout`) y Bitácora NOM-004 (`auditLogger.js`)
- **Subagente asignado**: `builder-backend` (con revisión obligatoria de `auditor-calidad`)
- **Requisitos EARS**: `RF-1`, `RF-2`
- **Archivos**:
  - `backend/src/utils/auditLogger.js` (Crear)
  - `backend/src/middlewares/authMiddleware.js` (Modificar)
  - `backend/src/controllers/authController.js` (Modificar)
  - `backend/src/routes/auth.js` (Modificar)
  - `backend/src/controllers/expedienteController.js` (Modificar: llamadas no bloqueantes a `registrarAuditoria`)
- **Acción**:
  - Implementar `registrarAuditoria` en `auditLogger.js` con escritura asíncrona en `LogAuditoriaClinica`, captura de errores silenciosa (`logger.warn`) y filtrado estricto anti-PII/PHI por lista blanca de metadatos numéricos/estructurales.
  - En `authController.js` y `auth.js`: incluir `tokenVersion` al firmar JWT en `login`, incrementar `tokenVersion` atómicamente en `cambiarPassword` (retornando nuevo token vigente) y crear `POST /api/auth/logout` protegido con `verificarToken`; registrar `LOGIN_EXITOSO`, `LOGIN_FALLIDO`, `LOGOUT` y `CAMBIO_PASSWORD`.
  - En `authMiddleware.js`: validar `decoded.tokenVersion === usuario.tokenVersion` contra `prisma.usuario.findUnique`, devolviendo HTTP `401` si difiere.
  - En `expedienteController.js`: conectar `registrarAuditoria` para `LECTURA_EXPEDIENTE`, `CREACION_NOTA`, `MODIFICACION_NOTA` y `ELIMINACION_NOTA` sin incluir jamás nombres, correos ni campos clínicos en `detalles`.
- **Hecho cuando**:
  - Un token previo falla con HTTP `401` inmediatamente tras `POST /api/auth/logout` o `PUT /api/auth/cambiar-password`, `LogAuditoriaClinica` registra los eventos sin PII, y `npm run lint` + pruebas auth existentes pasan en `0` errores.

---

### [x] T3: Cifrado Transparente de `Cita.notas` (`AES-256-GCM`) y Script de Migración Zero Data Loss
- **Subagente asignado**: `builder-backend` (con revisión obligatoria de `auditor-calidad`)
- **Requisitos EARS**: `RF-2`, `RF-3`, `RF-5`
- **Archivos**:
  - `backend/src/utils/crypto.js` (Modificar: `cifrarCita`, `descifrarCita`)
  - `backend/src/utils/agendaHelpers.js` (Modificar: separación etiqueta estructural vs texto de notas)
  - `backend/src/controllers/agendaController.js` (Modificar: `cifrar`/`descifrarCita` y `LECTURA_AGENDA`)
  - `backend/scripts/migrarNotasCitasSpec028.js` (Crear)
- **Acción**:
  - Añadir `cifrarCita` y `descifrarCita` en `crypto.js` (con tolerancia a valores legados en texto plano sin romper `descifrar`, evitando doble cifrado con `esCifrado`).
  - Actualizar `agendaHelpers.js` y `agendaController.js` para persistir las observaciones de `#nc_notas` cifradas en `Cita.notas` y conservar en `Cita.categoria` únicamente la etiqueta estructural (`[BLOQUEO]`, `[GRUPAL]`, `[EVALUACION]` o `null`), devolviendo todas las respuestas de agenda vía `descifrarCita` y auditando `LECTURA_AGENDA`.
  - Crear `backend/scripts/migrarNotasCitasSpec028.js` con bandera `--dry-run` obligatoria y ejecución transaccional `prisma.$transaction` + verificación post-migración para separar notas legadas de `Cita.categoria` hacia `Cita.notas` en BD Dev/Prod.
- **Hecho cuando**:
  - Al crear o editar una cita con notas en Dev, `Cita.notas` queda en formato `iv:authTag:cipher` en PostgreSQL y `GET /api/agenda/citas` la devuelve descifrada; `--dry-run` reporta exactamente los registros legados sin mutar la BD.

---

### [x] T4: API de Políticas de Recordatorios y Sincronización en Confirmaciones por Correo (`emailService.js`)
- **Subagente asignado**: `builder-backend` (con revisión obligatoria de `auditor-calidad`)
- **Requisitos EARS**: `RF-2`, `RF-4`, `RF-5`
- **Archivos**:
  - `backend/src/utils/validators.js` (Modificar: `configRecordatorioSchema`)
  - `backend/src/services/recordatorioConfigService.js` (Crear)
  - `backend/src/controllers/configuracionController.js` (Crear)
  - `backend/src/routes/configuracion.js` (Crear)
  - `backend/src/routes/index.js` (Modificar: montar `/configuracion`)
  - `backend/src/services/emailService.js` (Modificar: inyectar política y puntualidad en `enviarConfirmacionPaciente` con `escapeHtml`)
- **Acción**:
  - Definir `configRecordatorioSchema` en `validators.js` (puntualidad en `[0, 5, 10, 15]`, política `<= 600` chars bloqueando `<script>`, tags HTML y prefijos de fórmula `=`, `+`, `-`, `@`, más 4 booleanos explícitos).
  - Crear `recordatorioConfigService.js` (`obtenerConfigRecordatorio`, `actualizarConfigRecordatorio`) con valores por defecto seguros si la tabla está vacía.
  - Exponer `GET` y `PUT /api/configuracion/recordatorios` protegidos con JWT (`verificarToken`) y rate limiting, registrando `ACTUALIZACION_RECORDATORIOS` en bitácora.
  - Actualizar `enviarConfirmacionPaciente` en `emailService.js` para incluir dinámicamente el aviso de puntualidad y política de cancelación cuando `incluirPuntualidadEmail` / `incluirPoliticaEmail` estén activos y el texto no esté vacío, escapando con `escapeHtml`.
- **Hecho cuando**:
  - `GET/PUT /api/configuracion/recordatorios` validan entradas adversarias con HTTP `400`, persisten el singleton en Dev y `enviarConfirmacionPaciente` refleja dinámicamente la configuración escapada en HTML.

---

### [x] T5: Integración Frontend (Logout en Servidor, Compatibilidad `#nc_notas`, Modal de Recordatorios y WhatsApp) + `?v=1.04`
- **Subagente asignado**: `builder-frontend` (con revisión obligatoria de `auditor-calidad`)
- **Requisitos EARS**: `RF-1`, `RF-3`, `RF-4`, `RF-5`
- **Archivos**:
  - `panel/partials/modals/modal-config-recordatorios.html` (Crear)
  - `panel/agenda.html` (Modificar: botón *Recordatorios* en cabecera)
  - `panel/js/agenda/index.js` (Modificar: carga inicial de configuración, `logout`, `abrirModalConfigRecordatorios`, `cerrarModalConfigRecordatorios`, `guardarConfigRecordatorios`)
  - `panel/js/utils/idleTimer.js` (Modificar: llamada *best-effort* a `POST /api/auth/logout` antes de limpiar token)
  - `panel/js/app.js` (Modificar: lectura retrocompatible de `c.notas` en buscador y `POST /api/auth/logout` en `#logoutBtn`)
  - `panel/js/agenda/render/appointmentCard.js` (Modificar: prioridad `cita.notas` con fallback a `cita.categoria`)
  - `panel/js/agenda/actions/citaState.js` (Modificar: precarga `#nc_notas` en `editarCita` y `revisarCitaCancelada` desde `cita.notas ?? categoria limpia`)
  - `panel/js/whatsapp.js` (Modificar: inserción de puntualidad y política en `enviarWhatsAppRecordatorio` según `window.configuracionRecordatorios`)
  - Referencias locales `?v=1.04` vía `node scripts/bumpVersion.js 1.04`
- **Acción**:
  - Crear modal `#modalConfigRecordatorios` en paleta `#FDFBF9`, `#EC5E86`, `#1E94A8` y conectarlo con lazy-loading (`asegurarModal`) + toasts en `panel/js/agenda/index.js`.
  - Integrar revocación real `POST /api/auth/logout` en `#logoutBtn`, `agenda/index.js:logout` e `idleTimer.js` sin bloquear redirección si no hay red.
  - Garantizar lectura unificada `cita.notas ?? categoriaLimpia` en tarjeta semanal, edición, detalle de cancelada y buscador manteniendo `#nc_notas` como único textarea.
  - Sincronizar `enviarWhatsAppRecordatorio` en `panel/js/whatsapp.js` con puntualidad y política activadas para WhatsApp.
  - Ejecutar `node scripts/bumpVersion.js 1.04`.
- **Hecho cuando**:
  - `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust` (`v=1.04`) y `npm run lint` aprueban con `0` errores, sin duplicación ni `innerHTML` inseguro.

---

### [x] T6: Suite Integral + Adversaria Spec 028, Pre-Vuelo DevOps y Dictamen Final
- **Subagente asignado**: `builder-backend`, `auditor-calidad` y `devops`
- **Requisitos EARS**: `RF-1`, `RF-2`, `RF-3`, `RF-4`, `RF-5`
- **Archivos**:
  - `backend/scripts/testSeguridadClinicaSpec028.js` (Crear)
- **Acción**:
  - Implementar `testSeguridadClinicaSpec028.js` cubriendo:
    1. Revocación JWT (`tokenVersion` en `login`, `logout`, `cambiarPassword`, rechazo `401` de token viejo).
    2. `auditLogger.js` sin PII/PHI ni bloqueo si falla persistencia.
    3. `cifrarCita`/`descifrarCita` (`AES-256-GCM`, `{ strict: false }` con texto plano legado y separación `notas`/`categoria`).
    4. `configRecordatorioSchema`, servicio/rutas `ConfiguracionRecordatorio`, WhatsApp + correo `escapeHtml`, y pruebas adversarias XSS/HTML (`<script>`, `onload=`, `=CMD(...)`, `tiempoPuntualidadMinutos: 99`, `ASR = 0%`).
  - Correr migración `--dry-run` en Dev y ejecutar batería completa: `testSeguridadClinicaSpec028.js`, `test:syntax`, `test:imports`, `test:cachebust`, `test:secrets --history`, `test:validators`, `npm run lint`, suites `023`..`027` y `npm test` (`runTests.js` contra Supabase Dev).
  - Emitir dictamen final `auditor-calidad` (solo lectura) y pre-vuelo `devops`.
- **Hecho cuando**:
  - Todas las suites y compuertas de calidad aprueban al `100%` (`ASR = 0%`) con dictamen **`✅ APROBADO`** de `auditor-calidad` y visto bueno de `devops` listo para revisión local o despliegue §6.11.
