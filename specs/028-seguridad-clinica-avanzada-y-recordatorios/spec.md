# Spec 028 — Seguridad Clínica Avanzada, Cifrado de Notas en Citas y Políticas de Recordatorios (Ola 3)

## 1. Contexto y Objetivo
Continuando la hoja de ruta de madurez derivada de la comparativa con `demo/` (**Ola 3**), esta especificación fortalece la seguridad clínica, la trazabilidad médico-legal (NOM-004-SSA3-2012 / LFPDPPP), la confidencialidad de las citas y la sincronización de políticas operativas en `Web PsicoLau`, respetando estrictamente el protocolo **Zero Data Loss (§6.11)** para cambios de esquema en PostgreSQL (Supabase):

1. **Revocación real de sesiones JWT**: Incorporar control de versión de token en servidor (`Usuario.tokenVersion`), endpoint atómico de cierre de sesión (`POST /api/auth/logout`) e invalidación inmediata de sesiones previas al cerrar sesión o cambiar la contraseña.
2. **Bitácora clínica inmutable NOM-004 (registro interno)**: Registrar eventos críticos de acceso y modificación clínica de forma asíncrona, no bloqueante y estrictamente libre de PII/PHI en `LogAuditoriaClinica`, sin añadir pantallas nuevas en la interfaz.
3. **Notas privadas cifradas en citas (mismo campo transparente)**: Separar las observaciones de cada cita hacia una columna cifrada con `AES-256-GCM` (`Cita.notas`), manteniendo intacto el único campo visible en formulario (`#nc_notas`) y la visualización en la agenda autenticada, conservando `Cita.categoria` solo para etiquetas estructurales y preservando compatibilidad con registros legados.
4. **Políticas de recordatorios sincronizadas (Opción A)**: Permitir que Laura configure desde el panel su política de puntualidad y reagenda (`ConfiguracionRecordatorio`) e inyectarlas automáticamente tanto en los recordatorios manuales por WhatsApp (`panel/js/whatsapp.js`) como en los correos de confirmación existentes (`backend/src/services/emailService.js`), sin programar envíos automáticos por cron.

---

## 2. Usuarios / Actores
- **Lic. Ana Laura Gómez Díaz (Administradora / Psicóloga Clínica)**: Opera la suite `/panel`, cierra sesión o actualiza su contraseña con revocación real en todos sus dispositivos, registra notas de cita sin cambiar su flujo habitual y ajusta las políticas de puntualidad/reagenda reflejadas automáticamente en WhatsApp y correos.
- **Pacientes (Sitio Público / Confirmaciones)**: Reciben el correo de confirmación de cita con la política configurada y, cuando Laura envía recordatorio por WhatsApp, reciben el mensaje alineado con la misma política.
- **Desarrollador / Administrador (CrisDev)**: Ejecuta el DDL pre-despliegue, migraciones Zero Data Loss (§6.11) y compuertas SDD automatizadas contra Supabase Dev antes de autorizar Producción.

---

## 3. Historias de Usuario
- **H1**: Como Laura, cuando pulso «Salir», cambio mi contraseña o el sistema cierra la sesión por inactividad, quiero que cualquier token JWT anterior quede revocado de inmediato en el servidor para evitar accesos residuales en otros dispositivos.
- **H2**: Como clínica responsable bajo la NOM-004 y LFPDPPP, quiero que cada inicio de sesión, cierre de sesión, cambio de contraseña, consulta/edición de expedientes o modificación de políticas quede registrado internamente en una bitácora sin almacenar nombres, correos ni contenido clínico.
- **H3**: Como Laura, quiero seguir usando el mismo campo «Notas / Observaciones» al agendar o editar una cita sabiendo que la información se almacena cifrada en la base de datos (`AES-256-GCM`) y sin perder las notas de mis citas ya agendadas.
- **H4**: Como Laura, quiero configurar desde el panel mi tiempo de tolerancia de puntualidad y mi texto de política de cancelación/reagenda para que aparezcan sincronizados automáticamente al enviar un recordatorio por WhatsApp o un correo de confirmación.

---

## 4. Requisitos Funcionales (Criterios en Notación EARS)

- **RF-1 (Evento — Revocación Real de JWT con `tokenVersion`)**:
  - EL SISTEMA incorporará el campo `tokenVersion` (`Int @default(1)`) en el modelo `Usuario`.
  - CUANDO un usuario autenticado invoque `POST /api/auth/logout`, EL SISTEMA incrementará atómicamente `tokenVersion` en base de datos, invalidando cualquier token emitido con versiones anteriores.
  - CUANDO un usuario cambie su contraseña mediante `PUT /api/auth/cambiar-password`, EL SISTEMA incrementará atómicamente `tokenVersion` en la misma operación de actualización y emitirá un nuevo token JWT con el `tokenVersion` actualizado para mantener viva únicamente la sesión actual.
  - SI una petición protegida presenta un JWT cuyo `tokenVersion` no coincida con el almacenado en `Usuario` (o carece de `tokenVersion`), ENTONCES `authMiddleware.js` rechazará la solicitud con HTTP `401`.
  - CUANDO Laura pulse el botón «Salir» en el panel o expire el temporizador de inactividad (`idleTimer.js`), EL SISTEMA ejecutará en *best-effort* `POST /api/auth/logout` con el token vigente antes de limpiar `localStorage` y redirigir a `/panel/index.html`.

- **RF-2 (Ubicuo — Bitácora de Auditoría Clínica NOM-004 Interna y Libre de PII)**:
  - EL SISTEMA incorporará el modelo `LogAuditoriaClinica` y la utilidad `auditLogger.js` con escritura asíncrona no bloqueante (un fallo al auditar nunca interrumpirá la operación clínica ni devolverá 500).
  - EL SISTEMA registrará en `LogAuditoriaClinica` las acciones: `LOGIN_EXITOSO`, `LOGIN_FALLIDO`, `LOGOUT`, `CAMBIO_PASSWORD`, `LECTURA_AGENDA`, `LECTURA_EXPEDIENTE`, `CREACION_NOTA`, `MODIFICACION_NOTA`, `ELIMINACION_NOTA` y `ACTUALIZACION_RECORDATORIOS`.
  - **Restricción de privacidad estricta**: NINGÚN registro en `LogAuditoriaClinica` (`accion`, `recurso`, `detalles`, `ip`, `userAgent`) almacenará nombres de pacientes, teléfonos, correos, tokens, contraseñas ni fragmentos del contenido clínico de notas o expedientes.
  - La bitácora operará exclusivamente como registro interno en PostgreSQL (sin vistas nuevas en `/panel`).

- **RF-3 (Ubicuo y Evento — Cifrado Transparente `AES-256-GCM` de Notas de Citas en `#nc_notas`)**:
  - EL SISTEMA incorporará la columna `notas` (`String? @db.Text`) en el modelo `Cita` y las funciones `cifrarCita` / `descifrarCita` en `backend/src/utils/crypto.js` con soporte retrocompatible (`{ strict: false }`) para valores legados no cifrados.
  - EL SISTEMA mantendrá un único campo «Notas / Observaciones» (`#nc_notas`) en el formulario de citas sin agregar campos visuales duplicados.
  - CUANDO se cree o edite una cita desde el panel (`agendaController.js`), EL SISTEMA almacenará el texto libre de observaciones cifrado en `Cita.notas` (`AES-256-GCM`) y conservará en `Cita.categoria` únicamente la etiqueta estructural correspondiente (`'[BLOQUEO]'`, `'[GRUPAL]'`, `'[EVALUACION]'` o `null`).
  - CUANDO el backend devuelva citas al panel autenticado, `descifrarCita` descifrará transparentemente tanto `paciente` como `cita.notas`; en el frontend (`appointmentCard.js`, `editarCita`, `revisarCitaCancelada` y buscador en `app.js`), EL SISTEMA leerá `cita.notas` con respaldo automático al texto legado de `cita.categoria` (limpio de prefijos) para citas anteriores sin migrar.
  - EL SISTEMA proveerá un script idempotente de migración `backend/scripts/migrarNotasCitasSpec028.js` bajo protocolo **Zero Data Loss (§6.11)** con bandera obligatoria `--dry-run` y ejecución transaccional (`prisma.$transaction`) que separe notas legadas de `Cita.categoria` hacia `Cita.notas` cifradas.

- **RF-4 (Estado y Evento — Políticas de Recordatorios Configurables y Sincronización WhatsApp/Email)**:
  - EL SISTEMA incorporará el modelo singleton `ConfiguracionRecordatorio` (`id`, `politicaCancelacion`, `tiempoPuntualidadMinutos` restringido a `0 | 5 | 10 | 15`, `incluirPuntualidadEmail`, `incluirPuntualidadWhatsapp`, `incluirPoliticaEmail`, `incluirPoliticaWhatsapp`, `actualizadoEn`) con valores iniciales seguros cuando aún no exista fila persistida.
  - EL SISTEMA expondrá los endpoints autenticados `GET /api/configuracion/recordatorios` y `PUT /api/configuracion/recordatorios` validados estrictamente con Zod (lista blanca de minutos permitidos, límite de longitud y bloqueo de etiquetas HTML ejecutables/fórmulas peligrosas en `politicaCancelacion`).
  - CUANDO Laura abra la opción de configuración de recordatorios desde la cabecera de `/panel/agenda.html`, EL SISTEMA cargará bajo demanda (`asegurarModal`) el modal `#modalConfigRecordatorios` en paleta oficial (`#EC5E86`, `#1E94A8`, `#FDFBF9`) para consultar y guardar la configuración y sincronizarla en caché de cliente.
  - CUANDO Laura envíe un recordatorio manual por WhatsApp (`enviarWhatsAppRecordatorio` en `panel/js/whatsapp.js`) o el backend envíe el correo de confirmación de cita (`enviarConfirmacionPaciente` en `backend/src/services/emailService.js`), EL SISTEMA incluirá dinámicamente la tolerancia de puntualidad y la política de cancelación/reagenda según los interruptores booleanos configurados para ese canal, aplicando `escapeHtml` en las plantillas HTML de correo (`ASR = 0%`).
  - **Enmienda UI (2026-12-03)**: Dado que ni el sitio público (`contacto.html` vía WhatsApp) ni `/panel` disparan actualmente correos de confirmación al paciente, `#modalConfigRecordatorios` expone únicamente los avisos y toggles del canal activo **WhatsApp** (`#cr_puntualidad_whatsapp` y `#cr_politica_whatsapp`) sin mostrar controles ni menciones de correo de confirmación, mientras `recordatoriosConfig.js` y el backend (`ConfiguracionRecordatorio`, `POST /api/citas/public`, `emailService.js`) conservan de forma retrocompatible `incluirPuntualidadEmail`/`incluirPoliticaEmail` y la compatibilidad de API/BD.

- **RF-5 (Ubicuo — Protocolo Zero Data Loss §6.11, Cache-Busting y Validación Integral)**:
  - EL SISTEMA incluirá el script SQL DDL pre-despliegue idempotente y no destructivo `backend/prisma/migrations_manual/spec028_ddl_zero_data_loss.sql` alineado con las buenas prácticas de PostgreSQL/Supabase (columnas `NULL` o con `DEFAULT`, `IF NOT EXISTS` e índices en claves extranjeras y columnas de fecha).
  - EL SISTEMA incrementará uniformemente el cache-busting del frontend (`?v=1.04`) mediante `scripts/bumpVersion.js`.
  - EL SISTEMA aprobará las compuertas `test:syntax`, `test:imports`, `test:cachebust`, `test:secrets`, `test:validators`, `npm run lint` (`0` errores), las suites previas (`Spec 023`, `025`, `026`, `027`), la nueva suite integral + adversaria `backend/scripts/testSeguridadClinicaSpec028.js` (`ASR = 0%`) y `npm test` contra Supabase Dev.

---

## 5. Requisitos No Funcionales & Seguridad
- **Constitución §1 y §2**: Cifrado `AES-256-GCM` en aplicación para `Cita.notas`; separación estricta entre Supabase Dev y Supabase Producción (nunca ejecutar pruebas o seeds contra Producción).
- **Zero Data Loss (§6.11)**: Ninguna alteración destructiva en tablas existentes; el despliegue a Producción seguirá obligatoriamente las 4 fases (respaldo local, DDL en SQL Editor, `--dry-run`, transacción atómica).
- **Seguridad XSS y HTML (`ASR = 0%`)**: Validación Zod estricta en `politicaCancelacion`; renderizado seguro con `escapeHtml` en correos y `textContent` / `createElement` en toasts y alertas DOM del modal de recordatorios.
- **Identidad Visual Oficial**: Preservar `#EC5E86`, `#1E94A8` y `#FDFBF9` en el modal y botón de configuración de recordatorios.

---

## 6. Casos Límite y Manejo de Errores
- **Token antiguo tras `logout` o `cambiar-password`**: Aunque un JWT antiguo siga vigente por reloj (`expiresIn: '8h'`), su `tokenVersion` será inferior al de `Usuario` y `verificarToken` responderá HTTP `401`, forzando reingreso limpio al login.
- **Fallo de red o botón «Salir» sin conexión**: Si el `fetch` a `POST /api/auth/logout` falla en el cliente por red caída, el cliente limpia de igual forma `psicolau_token` en `localStorage` y redirige a `/panel/index.html` sin bloquear el cierre local.
- **Citas creadas antes de Spec 028 sin migrar o sin `notas`**: `descifrarCita` tolera `notas: null` y cadenas legadas en texto plano sin lanzar excepciones; la UI muestra `cita.notas` si existe y si no recurre a `cita.categoria` limpia de prefijos.
- **Fila de `ConfiguracionRecordatorio` inexistente en primer arranque**: `GET /api/configuracion/recordatorios` y los servicios de envío devuelven automáticamente los valores por defecto seguros (`tiempoPuntualidadMinutos: 5`, política estándar de 24 h y flags activos) o crean la fila singleton de forma idempotente sin romper WhatsApp ni el envío de correos.
- **`politicaCancelacion` vacía con flag activo**: Si Laura deja en blanco el texto de política, WhatsApp y correo omiten el bloque vacío limpiamente sin imprimir saltos o etiquetas vacías.

---

## 7. Fuera de Alcance (Out of Scope)
- Envíos automáticos programados por cron (`24 h`/`48 h`), columna `Cita.recordatorio_enviado_at` y opt-out de recordatorios en `Paciente` (reservados si en el futuro se adopta la Opción B).
- Pantalla administrativa para visualizar `LogAuditoriaClinica` en `/panel` (se acordó Opción A: solo registro interno).
- Campo secundario independiente para «notas privadas» ocultas en la tarjeta semanal (se acordó Opción A: un solo campo `#nc_notas` cifrado transparentemente).
- Adjuntos binarios de expedientes (`AdjuntoExpediente`), descomposición de archivos `> 450` líneas o retiro de `'unsafe-inline'` del CSP del panel (Ola 4).
- Cambios funcionales en las 10 páginas públicas fuera del incremento uniforme `?v=1.04`.
