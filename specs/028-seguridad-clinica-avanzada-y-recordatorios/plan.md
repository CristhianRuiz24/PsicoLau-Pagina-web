# Plan Técnico 028 — Seguridad Clínica Avanzada, Cifrado de Notas en Citas y Políticas de Recordatorios

## 1. Resumen de la Solución Técnica
Implementación por etapas de los 4 frentes de seguridad clínica y recordatorios sincronizados sobre **Express 5 + Prisma + PostgreSQL (Supabase) + Vanilla JS ESM**, preservando la identidad artesanal de **Web PsicoLau** (`psicolau.com`) y cumpliendo **Zero Data Loss (§6.11)**:

1. **Revocación Real de JWT (`Usuario.tokenVersion` + `/api/auth/logout`)**:
   - En `Usuario` (`schema.prisma`): añadir `tokenVersion Int @default(1)` y relación `auditorias LogAuditoriaClinica[]`.
   - En `authController.js`:
     - `login`: incluir `tokenVersion: usuario.tokenVersion` dentro del payload firmado del JWT.
     - `cambiarPassword`: actualizar `password_hash: nuevoHash` junto con `tokenVersion: { increment: 1 }` en la misma consulta `prisma.usuario.update`, firmar y retornar el nuevo JWT con el `tokenVersion` incrementado.
     - `logout` (`POST /api/auth/logout`): endpoint protegido con `verificarToken` que ejecuta `prisma.usuario.update({ where: { id: usuarioId }, data: { tokenVersion: { increment: 1 } } })`, revocando de inmediato todas las sesiones emitidas antes del cierre.
   - En `authMiddleware.js`: pasar a `async`, verificar JWT y consultar en `prisma.usuario.findUnique({ where: { id: decoded.id }, select: { id: true, email: true, tokenVersion: true } })`; si no existe el usuario, falta `decoded.tokenVersion` o `decoded.tokenVersion !== usuario.tokenVersion`, responder HTTP `401`.
   - En frontend (`panel/js/agenda/index.js`, `panel/js/app.js`, `panel/js/utils/idleTimer.js`): al pulsar «Salir» o al cerrarse sesión por inactividad, invocar `fetch(${API_URL}/auth/logout, { method: 'POST', headers: { Authorization: Bearer ... } })` en *best-effort* (`keepalive: true` / `try-catch`) antes de borrar `psicolau_token` y redirigir a `/panel/index.html`.

2. **Bitácora Clínica Inmutable NOM-004 (`LogAuditoriaClinica` + `auditLogger.js`)**:
   - Crear `backend/src/utils/auditLogger.js` con función no bloqueante `registrarAuditoria({ usuarioId, accion, recurso, recursoId, req, detalles })` y lista blanca de claves permitidas en `detalles` (sanitizando/descartando explícitamente cualquier clave sensible tipo `nombre`, `email`, `telefono`, `password`, `token`, `estadoActual`, `resumenBreve`, `notas`).
   - Extraer IP (`req.ip` truncada/sanitizada) y `User-Agent` acotado (`<= 250` chars), atrapando errores en `try/catch` interno con `logger.warn` sin propagar fallos al flujo HTTP.
   - Conectar en:
     - `authController.js`: `LOGIN_EXITOSO`, `LOGIN_FALLIDO`, `LOGOUT`, `CAMBIO_PASSWORD`.
     - `agendaController.js`: `LECTURA_AGENDA`.
     - `expedienteController.js`: `LECTURA_EXPEDIENTE`, `CREACION_NOTA`, `MODIFICACION_NOTA`, `ELIMINACION_NOTA`.
     - `configuracionController.js`: `ACTUALIZACION_RECORDATORIOS`.

3. **Cifrado Transparente de Notas en Citas (`Cita.notas` en AES-256-GCM)**:
   - En `backend/prisma/schema.prisma`: añadir `notas String? @db.Text` al modelo `Cita`.
   - En `backend/src/utils/crypto.js`: añadir `cifrarCita(datos)` (cifra `notas` con `AES-256-GCM` usando el prefijo estándar `iv:authTag:ciphertext`, evitando doble cifrado con `esCifrado`) y `descifrarCita(cita)` (descifra `cita.notas` tolerando texto plano legado sin formato `iv:tag:cipher` — equivalente a `{ strict: false }` — y descifra `cita.paciente` con `descifrarPaciente`).
   - En `backend/src/utils/agendaHelpers.js` y `backend/src/controllers/agendaController.js`:
     - Ajustar `normalizarNombresYCategorias` (o helper dedicado) para separar la etiqueta estructural de `Cita.categoria` (`'[BLOQUEO]'`, `'[GRUPAL]'`, `'[EVALUACION]'` o `null`) del texto libre de observaciones guardado en `notasLimpias`.
     - Al crear (`crearCita`) o editar (`editarCita` individual y en serie), persistir `notas: textoNotas ? cifrar(textoNotas) : null` y `categoria: etiquetaEstructural`, devolviendo cada cita mediante `descifrarCita`.
     - En `obtenerCitas`, `actualizarEstadoCita`, `actualizarEstadoPago` y `actualizarMontoCita`, devolver las citas a través de `descifrarCita`.
   - En frontend (`panel/js/agenda/render/appointmentCard.js`, `panel/js/agenda/actions/citaState.js`, `panel/js/app.js`):
     - Helper ligero compartido o consistente para leer las observaciones visibles de una cita: priorizar `cita.notas` si existe y, si viene `null`/`undefined`, usar `(cita.categoria || '').replace(/^\[(BLOQUEO|GRUPAL|EVALUACION)\]\s*/i, '').trim()` para compatibilidad transparente con citas anteriores sin migrar. Mantener un único textarea `#nc_notas` en `modal-nueva-cita.html`.
   - En `backend/scripts/migrarNotasCitasSpec028.js`: script idempotente bajo protocolo §6.11 con soporte `--dry-run` y transacción `prisma.$transaction` para migrar citas previas que tenían notas en texto plano dentro de `Cita.categoria` hacia `Cita.notas` cifrado con `AES-256-GCM`.

4. **Políticas de Recordatorios Configurables y Sincronizadas (`ConfiguracionRecordatorio`)**:
   - En `backend/prisma/schema.prisma`: crear modelo singleton `ConfiguracionRecordatorio` (`id`, `politicaCancelacion`, `tiempoPuntualidadMinutos`, `incluirPuntualidadEmail`, `incluirPuntualidadWhatsapp`, `incluirPoliticaEmail`, `incluirPoliticaWhatsapp`, `actualizadoEn`).
   - En `backend/src/utils/validators.js`: añadir `configRecordatorioSchema` con:
     - `politicaCancelacion`: string `<= 600` chars (permite cadena vacía), bloqueando `REGEX_HTML_TAGS`, `REGEX_CHARS_PELIGROSOS` y prefijos de fórmula (`=`, `+`, `-`, `@`).
     - `tiempoPuntualidadMinutos`: entero en lista blanca `[0, 5, 10, 15]`.
     - 4 booleanos explícitos (`incluirPuntualidadEmail`, `incluirPuntualidadWhatsapp`, `incluirPoliticaEmail`, `incluirPoliticaWhatsapp`).
   - Crear `backend/src/services/recordatorioConfigService.js` y `backend/src/controllers/configuracionController.js` + `backend/src/routes/configuracion.js` montado en `/api/configuracion` (protegido con `verificarToken` y rate limiter de mutación):
     - `GET /api/configuracion/recordatorios`: retorna el singleton (o crea/devuelve valores predeterminados seguros si la tabla aún no tiene filas).
     - `PUT /api/configuracion/recordatorios`: valida con Zod, ejecuta `upsert`/actualización en la fila singleton, audita `ACTUALIZACION_RECORDATORIOS` y devuelve la configuración guardada.
   - En `backend/src/services/emailService.js` (`enviarConfirmacionPaciente`): consultar la configuración vigente (con fallback seguro en memoria en `NODE_ENV === 'test'` o error transitorio de BD) e insertar en la plantilla HTML los bloques activos (`tiempoPuntualidadMinutos > 0 && incluirPuntualidadEmail`, `politicaCancelacion.trim() && incluirPoliticaEmail`) sanitizados estrictamente con `escapeHtml`.
   - En frontend:
     - Crear `panel/partials/modals/modal-config-recordatorios.html` (diseño en `#FDFBF9`, `#EC5E86`, `#1E94A8`), botón en cabecera de `panel/agenda.html`, caché `window.configuracionRecordatorios` cargada al iniciar la agenda en `panel/js/agenda/index.js` (y exportada `abrirModalConfigRecordatorios`, `cerrarModalConfigRecordatorios`, `guardarConfigRecordatorios`) y consumo dinámico dentro de `enviarWhatsAppRecordatorio` en `panel/js/whatsapp.js` respetando `incluirPuntualidadWhatsapp` e `incluirPoliticaWhatsapp`.

5. **DDL Pre-Despliegue, Cache-Busting y Pruebas**:
   - Crear `backend/prisma/migrations_manual/spec028_ddl_zero_data_loss.sql` con sentencias SQL idempotentes y no destructivas (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`).
   - Incrementar `?v=1.04` con `node scripts/bumpVersion.js 1.04`.
   - Crear `backend/scripts/testSeguridadClinicaSpec028.js` (en memoria + pruebas adversarias `ASR = 0%`).

---

## 2. Alineación con la Constitución
- **Principio 1 (Cifrado)**: `Cita.notas` siempre se cifra con `AES-256-GCM` antes de persistirse; `LogAuditoriaClinica` prohíbe PII/PHI.
- **Principio 2 (Entornos separados)**: Todas las pruebas y sincronización inicial `prisma db push` / `--dry-run` corren exclusivamente contra Supabase Dev; Producción sigue el protocolo §6.11 bajo confirmación humana.
- **Principio 3 (Frontend simple)**: Vanilla JS ESM y HTML5/CSS3 sin dependencias externas ni build step; carga diferida del modal con `asegurarModal`.
- **Principio 4 y 5 (Auth y CORS)**: `POST /api/auth/logout` y `/api/configuracion/recordatorios` exigen JWT válido verificado contra `tokenVersion` en BD; sin cambios abiertos en CORS.
- **Principio 6 (No regresión)**: Retrocompatibilidad total con citas sin `Cita.notas` migrado y valores predeterminados en `ConfiguracionRecordatorio`.

---

## 3. Contratos de API Nuevos / Actualizados

| Método y Ruta | Auth | Request Body | Response `200` / `201` |
|---|---|---|---|
| `POST /api/auth/logout` | Bearer JWT (`verificarToken`) | — (vacío) | `{ success: true, message: "Sesión cerrada y tokens revocados correctamente" }` |
| `PUT /api/auth/cambiar-password` | Bearer JWT (`verificarToken`) | `{ passwordActual, passwordNueva, confirmarPassword }` | Incrementa `tokenVersion`, retorna `{ success: true, message, token }` |
| `GET /api/configuracion/recordatorios` | Bearer JWT (`verificarToken`) | — | `{ success: true, data: { id, tiempoPuntualidadMinutos, politicaCancelacion, incluirPuntualidadEmail, incluirPuntualidadWhatsapp, incluirPoliticaEmail, incluirPoliticaWhatsapp, actualizadoEn } }` |
| `PUT /api/configuracion/recordatorios` | Bearer JWT (`verificarToken`) | Mismos campos validados por `configRecordatorioSchema` | `{ success: true, message, data: { ... } }` |
| `GET /api/agenda/citas` / `POST` / `PUT` | Bearer JWT (`verificarToken`) | `#nc_notas` envía `notas` | Devuelve citas con `notas` descifrada y `categoria` estructural |

---

## 4. Modelo de Datos, Prisma y SQL DDL (Zero Data Loss §6.11)

Cambios en `backend/prisma/schema.prisma`:
- **`Usuario`**: agregar `tokenVersion Int @default(1)` y `auditorias LogAuditoriaClinica[]`.
- **`Cita`**: agregar `notas String? @db.Text`.
- **`LogAuditoriaClinica`**: modelo nuevo con `id`, `usuarioId Int?` (`onDelete: SetNull`), `accion String`, `recurso String`, `recursoId Int?`, `ip String?`, `userAgent String?`, `detalles String? @db.Text`, `creadoEn DateTime @default(now())`, más `@@index([recurso, recursoId])`, `@@index([creadoEn])`, `@@index([usuarioId])`.
- **`ConfiguracionRecordatorio`**: modelo nuevo singleton con `id Int @id @default(autoincrement())`, `politicaCancelacion String? @default("Si necesitas reagendar, te solicitamos notificar con al menos 24 horas de anticipación.") @db.Text`, `tiempoPuntualidadMinutos Int @default(5)`, `incluirPuntualidadEmail Boolean @default(true)`, `incluirPuntualidadWhatsapp Boolean @default(true)`, `incluirPoliticaEmail Boolean @default(true)`, `incluirPoliticaWhatsapp Boolean @default(true)`, `actualizadoEn DateTime @updatedAt`.

SQL DDL pre-despliegue (`backend/prisma/migrations_manual/spec028_ddl_zero_data_loss.sql`):
- Sentencias idempotentes (`IF NOT EXISTS`) para ejecutar primero en el SQL Editor de Supabase Producción (fase 2 de §6.11) tras respaldo local:
  - `ALTER TABLE "Usuario" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1;`
  - `ALTER TABLE "Cita" ADD COLUMN IF NOT EXISTS "notas" TEXT;`
  - `CREATE TABLE IF NOT EXISTS "LogAuditoriaClinica" (...);` + 3 índices (`LogAuditoriaClinica_recurso_recursoId_idx`, `LogAuditoriaClinica_creadoEn_idx`, `LogAuditoriaClinica_usuarioId_idx`) + FK segura a `"Usuario"("id") ON DELETE SET NULL`.
  - `CREATE TABLE IF NOT EXISTS "ConfiguracionRecordatorio" (...);`

---

## 5. Módulos y Archivos Afectados

```text
Componente       | Archivos                                                          | Tipo de cambio
-----------------|-------------------------------------------------------------------|------------------
Prisma y DDL     | backend/prisma/schema.prisma                                      | Modificar
                 | backend/prisma/migrations_manual/spec028_ddl_zero_data_loss.sql   | Crear
Backend Utils    | backend/src/utils/auditLogger.js                                  | Crear
                 | backend/src/utils/crypto.js, validators.js, agendaHelpers.js      | Modificar
Backend Auth/API | backend/src/middlewares/authMiddleware.js                         | Modificar
                 | backend/src/controllers/authController.js, agendaController.js,   | Modificar
                 | expedienteController.js                                           | Modificar
                 | backend/src/services/recordatorioConfigService.js                 | Crear
                 | backend/src/controllers/configuracionController.js                | Crear
                 | backend/src/routes/configuracion.js, auth.js, index.js            | Modificar / Crear
                 | backend/src/services/emailService.js                              | Modificar
Panel Frontend   | panel/partials/modals/modal-config-recordatorios.html             | Crear
                 | panel/agenda.html, panel/js/whatsapp.js, panel/js/app.js          | Modificar
                 | panel/js/utils/idleTimer.js, panel/js/agenda/index.js             | Modificar
                 | panel/js/agenda/actions/citaState.js, render/appointmentCard.js   | Modificar
Scripts/Tests    | backend/scripts/migrarNotasCitasSpec028.js                        | Crear
                 | backend/scripts/testSeguridadClinicaSpec028.js                    | Crear
Cache-Busting    | *.html, panel/*.html, panel/css/panel.css, panel/js/**            | Modificar (?v=1.04)
```

---

## 6. Decisiones Técnicas y Alternativas Descartadas

| Decisión tomada | Razón técnica | Alternativa descartada y por qué |
|---|---|---|
| **Revocación mediante `Usuario.tokenVersion` en PostgreSQL** | Cero infraestructura adicional (sin Redis), revocación inmediata en cualquier instancia de Render y compatibilidad total con JWT stateless ligero. | *Blacklist de tokens JWT en memoria o Redis*: La memoria se pierde al reiniciar Render y Redis añadiría otro servicio externo innecesario. |
| **`LogAuditoriaClinica` interna sin UI y filtro estricto anti-PII** | Cumple trazabilidad NOM-004 solicitada (Opción A) protegiendo los logs ante posibles fugas de acceso de soporte. | *Guardar nombres/resúmenes en `detalles` o construir visor en panel*: Viola minimización LFPDPPP / fuera de alcance acordado. |
| **Separar `Cita.notas` (AES-256-GCM) de `Cita.categoria` manteniendo un solo `#nc_notas`** | Cifra observaciones clínicas libres en BD sin cambiar la UX diaria de Laura y preservando etiquetas `[BLOQUEO]`/`[GRUPAL]`/`[EVALUACION]` para reportes y estilos. | *Cifrar `Cita.categoria` completa o añadir segundo input*: Rompería filtros/reportes de tipo o complicaría el modal de citas innecesariamente. |
| **`ConfiguracionRecordatorio` singleton sincronizada en WhatsApp y confirmación inicial** | Responde exactamente a Opción A: políticas únicas centralizadas en BD sin riesgos de envíos duplicados o spam por cron. | *Scheduler cron en Render cada hora*: Descartado por decisión del usuario (Opción A) y por complejidad operativa de reintentos. |

---

## 7. Estrategia de Pruebas y Validación
1. Sincronizar esquema en **Supabase Dev** (`npx prisma generate && npx prisma db push`), nunca en Producción.
2. Ejecutar `node backend/scripts/migrarNotasCitasSpec028.js --dry-run` sobre entorno Dev y verificar reporte de cero pérdidas.
3. Ejecutar `node backend/scripts/testSeguridadClinicaSpec028.js` (revocación `tokenVersion`, no-PII en `auditLogger.js`, cifrado/descifrado retrocompatible `Cita.notas`, CRUD y validaciones adversarias `ASR = 0%` en `ConfiguracionRecordatorio`, WhatsApp + correo `escapeHtml`).
4. Ejecutar batería completa: `test:syntax`, `test:imports`, `test:cachebust` (`?v=1.04`), `test:secrets`, `test:validators`, `npm run lint` (`0` errores) y `npm test` (`runTests.js` contra Supabase Dev).
