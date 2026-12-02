# Spec 025 — Blindaje XSS en Expedientes, Impresión Compatible con CSP, Anti-Caché PHI, Guardias CI y Cache-Busting Uniforme

## 1. Contexto y Objetivo
A partir del análisis comparativo entre `Web PsicoLau` (Spec 024) y `PsicoTemplate / demo` (Spec 231), se identificaron cinco brechas de seguridad clínica, higiene de código y operación cotidiana que pueden resolverse sin alterar la base de datos ni la esencia artesanal del sitio y panel de Laura:

1. **Sanitización XSS incompleta en expedientes**: En `panel/js/expedientes/directorio.js` y `panel/js/expedientes/paciente.js` persisten interpolaciones directas de datos de pacientes y mensajes del servidor en `innerHTML` sin escape HTML.
2. **Conflicto funcional entre impresión de notas clínicas y CSP**: `_headers` restringe `frame-src 'none'` en `/panel/*`, pero `panel/js/expedientes/ui/detalleSesion.js` intenta crear un `<iframe>` oculto para imprimir notas individuales.
3. **Ausencia de cabeceras anti-caché PHI en el panel**: Las rutas `/panel` y `/panel/*` en `_headers` no declaran `Cache-Control: no-store, no-cache, must-revalidate, private`, permitiendo que navegadores almacenen localmente vistas con datos clínicos.
4. **Falta de guardias automáticas independientes de Supabase Dev**: El repositorio carece de escáner de secretos en historial Git, ESLint con reglas de seguridad extendido a frontend/scripts, arranque nativo sin `nodemon` y una suite unitaria de validadores Zod que ejecute en memoria aunque la base de datos de desarrollo esté pausada.
5. **Ausencia de control de versiones de caché estática (`?v=`)**: Las referencias locales a CSS y JS en las 10 páginas públicas y `/panel` carecen de versionado canónico uniforme para reflejar cambios inmediatamente en Cloudflare Pages.

---

## 2. Usuarios / Actores
- **Lic. Ana Laura Gómez Díaz (Administradora / Usuaria del Panel)**: Requiere trabajar en el directorio, expedientes e impresión de notas de sesión de forma segura, sin bloqueos por políticas del navegador ni vistas desactualizadas tras cada actualización.
- **Paciente / Visitante Web (`psicolau.com`)**: Navega las 10 páginas públicas recibiendo siempre la versión vigente de estilos y scripts.
- **Desarrollador / Administrador (CrisDev)**: Requiere compuertas fail-fast en local/CI que prevengan fugas de secretos, errores de seguridad en frontend/backend y fallos de validación Zod sin depender de conexión viva a Supabase Dev.

---

## 3. Historias de Usuario
- **H1**: Como Laura, quiero que cualquier nombre, teléfono, correo o mensaje mostrado en el directorio y expediente clínico se muestre como texto seguro, para evitar que caracteres especiales o código malicioso alteren la interfaz.
- **H2**: Como Laura, quiero imprimir notas individuales de sesión clínica sin que las políticas de seguridad del sitio lo bloqueen, y recibir un aviso amigable si el navegador bloquea ventanas emergentes.
- **H3**: Como Laura, quiero que el navegador no guarde en caché pantallas del panel con información confidencial de pacientes.
- **H4**: Como administrador, quiero contar con detección automática de secretos en el historial Git, reglas de seguridad en el linter para todo el código JS y pruebas unitarias rápidas de validación de formularios que corran aunque Supabase Dev esté pausado.
- **H5**: Como administrador y usuaria, quiero que cada versión publicada en `psicolau.com` y `/panel` invalide la caché estática del navegador de manera uniforme en las 10 páginas públicas y todos los módulos del panel.

---

## 4. Requisitos Funcionales (Criterios en Notación EARS)

### Frontend: Sanitización XSS, Impresión Compatible con CSP y Anti-Caché PHI
- **RF-1 (Ubicuo - Sanitización XSS en Directorio y Expedientes)**: EL SISTEMA escapará todo dato textual del paciente (`nombre`, `telefono`, `email`) y mensajes de respuesta del servidor antes de insertarlos en el DOM en `panel/js/expedientes/directorio.js` y `panel/js/expedientes/paciente.js`, centralizando la lógica en una utilidad única (`panel/js/utils/escapeHtml.js`).
- **RF-2 (Evento - Impresión de Notas Clínicas Compatible con CSP)**: CUANDO Laura pulse «Imprimir» en una nota de sesión clínica (`panel/js/expedientes/ui/detalleSesion.js`), EL SISTEMA abrirá el documento imprimible en una ventana dedicada (`window.open`) sin inyectar elementos `<iframe>` en el DOM del panel, cumpliendo estrictamente con `frame-src 'none'`.
- **RF-3 (Excepción - Bloqueo de Ventanas Emergentes al Imprimir)**: SI el navegador bloquea la ventana de impresión (`window.open` retorna `null`), ENTONCES EL SISTEMA mostrará a Laura un aviso claro, empático y no técnico indicándole habilitar ventanas emergentes para `psicolau.com` y volver a intentar, sin errores técnicos ni fallos silenciosos.
- **RF-4 (Ubicuo - Anti-Caché PHI en Panel Clínico)**: EL SISTEMA enviará la cabecera `Cache-Control: no-store, no-cache, must-revalidate, private` en las rutas `/panel` y `/panel/*` de `_headers` (Cloudflare Pages), preservando intacta la segmentación explícita de CSP (§6.7).

### Gobernanza, Seguridad en Código y Pruebas Unitarias Independientes
- **RF-5 (Ubicuo - Guardia de Secretos en Repositorio e Historial Git)**: EL SISTEMA ejecutará una guardia automatizada (`scripts/checkSecretsGuard.js`) sobre archivos activos y el historial completo de commits Git (`--history`) que bloquee credenciales, llaves privadas y tokens reales, permitiendo únicamente excepciones explícitas y documentadas para valores ficticios de pruebas automatizadas.
- **RF-6 (Ubicuo - Linter Universal con Reglas de Seguridad y Arranque Nativo)**: EL SISTEMA aplicará ESLint Flat Config con reglas de seguridad (`eslint-plugin-security`) sobre `backend/src/`, `backend/scripts/`, `panel/js/`, `js/` y `scripts/` con `0` errores, y usará `node --watch src/index.js` en desarrollo eliminando la dependencia `nodemon`.
- **RF-7 (Opcional/Independiente - Suite Unitaria de Validadores Sin BD)**: DONDE se ejecute `npm run test:validators`, EL SISTEMA probará en memoria (sin conexión a Supabase Dev) todos los esquemas Zod exportados en `backend/src/utils/validators.js` (`citaSchema`, `contactoSchema`, `crearCitaAdminSchema`, `editarCitaAdminSchema`, `notaExpedienteSchema`, `cambiarPasswordSchema`), incluyendo cargas adversarias (XSS, fórmulas CSV, consentimiento LFPDPPP ausente y contraseñas débiles) certificando `ASR = 0%`.

### Control de Versiones de Caché Estática
- **RF-8 (Ubicuo - Control Canónico de Versiones de Caché Estática)**: EL SISTEMA mantendrá versionado uniforme `?v=<version>` en las referencias locales de CSS y JS de las 10 páginas públicas (`*.html`), en `/panel/*.html`, en `@import` de `panel/css/panel.css` (y `panel/panel.css`) y en las importaciones ESM relativas de `panel/js/`, con scripts automatizados de incremento (`scripts/bumpVersion.js`) y auditoría (`scripts/testCacheBusting.js`).

---

## 5. Requisitos No Funcionales & Seguridad
- **Cumplimiento Constitucional y Legal**: Respeto estricto de `docs/constitution.md` (sin alterar cifrado `AES-256-GCM`, sin bypass de autenticación, CORS explícito, frontend simple sin frameworks ni bundlers) y de la LFPDPPP / NOM-004.
- **Identidad Visual Oficial**: Preservación innegociable de la paleta oficial (`#EC5E86`, `#1E94A8`, `#FDFBF9`) y tipografía vigente en las 10 páginas públicas y el panel.
- **Cero Regresiones**: Agenda semanal, login, creación/edición de citas, expedientes, pagos y formulario de contacto continúan funcionando al 100%.

---

## 6. Casos Límite y Manejo de Errores
- **Datos del paciente con payloads XSS o comillas**: Un paciente con nombre, teléfono o correo que contenga `<img src=x onerror=alert(1)>`, `'` o `"` se renderiza literalmente como texto plano y nunca ejecuta código ni rompe atributos o manejadores del directorio/expediente.
- **Bloqueador de pop-ups activo al imprimir nota clínica**: `window.open` devuelve `null`; la interfaz notifica con mensaje claro para habilitar ventanas emergentes en `psicolau.com`, sin arrojar `TypeError` ni cerrar ni romper la vista de detalle.
- **Falsos positivos de secretos en fixtures de pruebas**: Cadenas ficticias explícitamente listadas en la whitelist documentada de `scripts/checkSecretsGuard.js` (ej. valores mock en suites de `backend/scripts/`) no bloquean falsamente la compuerta, mientras cualquier llave o token real sí falla con código distinto de `0`.
- **Base de datos Supabase Dev pausada (`ENOTFOUND`)**: Los comandos `npm run test:validators`, `npm run test:secrets`, `npm run test:cachebust`, `npm run test:syntax`, `npm run test:imports` y `npm run lint` ejecutan y aprueban al 100% sin requerir red ni PostgreSQL activo.

---

## 7. Fuera de Alcance (Out of Scope)
- Cualquier modificación en `backend/prisma/schema.prisma` o migración estructural en Supabase.
- Funcionalidades nuevas de la Ola 2 (toast «Deshacer» al cancelar citas, `idleTimer`, tarifa base editable o modo enfoque en agenda).
- Eliminación de `'unsafe-inline'` en la CSP de `/panel/*` o descomposición modular de archivos `> 450` líneas (reservado para Ola 4).
- Modificaciones al diseño visual, textos editoriales o paleta oficial de las 10 páginas públicas de Laura.

---

## 8. Criterios de Finalización (Definition of Done)
- [x] `panel/js/utils/escapeHtml.js` creado y utilizado para escapar 100% de interpolaciones en `directorio.js` y `paciente.js`.
- [x] Impresión de notas clínicas en `detalleSesion.js` migrada a `window.open` (`abrirVentanaImpresion`) con manejo amigable ante bloqueo de pop-ups y cero elementos `<iframe>`.
- [x] `_headers` actualizado con `Cache-Control: no-store, no-cache, must-revalidate, private` en `/panel` y `/panel/*`, preservando intacta la CSP segmentada.
- [x] `scripts/checkSecretsGuard.js` (con `--history` y whitelist documentada), `eslint.config.js` universal con `eslint-plugin-security`, `node --watch` sin `nodemon` y `backend/scripts/testValidators.js` implementados y pasando al 100%.
- [x] `scripts/bumpVersion.js` y `scripts/testCacheBusting.js` creados y todas las referencias locales de las 10 páginas públicas y `/panel` unificadas bajo la misma versión `?v=`.
- [x] Suite integral `backend/scripts/testBlindajeSpec025.js` y todas las compuertas (`test:syntax`, `test:imports`, `test:cachebust`, `test:secrets`, `test:validators`, `lint`) aprobadas al 100% con dictamen `APROBADO` de `auditor-calidad`.

---

## 9. Dudas Abiertas / Pendientes de Aclaración
*Ninguna. Todas las definiciones de alcance, manejo de pop-ups, cobertura de cache-busting y excepciones de la guardia de secretos fueron aclaradas en la entrevista SDD.*
