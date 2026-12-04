# Spec 033 — Migración a Zod v4 (`zod@4.6+`) y Blindaje de Validadores

- **Estado**: Completada y Aprobada (2026-12-04)
- **Fecha**: 2026-12-04
- **Prioridad**: Media-Alta (Seguridad de Dependencias — Cierre de `npm audit` a `0` Vulnerabilidades)
- **Relacionadas**:
  - Auditoría Técnica Integral (`2026-12-04`, hallazgo `AUD-01` remanente: `zod <4.6.6`, `GHSA-mrhx-c7xc-m3w5`)
  - Spec 011 (`bcryptjs`) / Spec 012 (`Express 5`) / Spec 032 (aislamiento previo de `zod ^3.x` sin *breaking changes*)

---

## 1. Contexto y Motivación

Tras completar la **Spec 032**, `npm --prefix backend audit --omit=dev --audit-level=low` y `npm --prefix backend audit --audit-level=low` reportan únicamente **1 vulnerabilidad remanente** en todo el backend:
- `zod <4.6.6` (severity `high`, `GHSA-mrhx-c7xc-m3w5`): posibilidad de agotamiento de memoria al validar colecciones restringidas sobredimensionadas.
- Su corrección exige migrar de la rama `3.x` a `4.6.7+`, lo cual introduce cambios de API (*breaking changes*): reemplazo de `err.errors` por `err.issues` y sustitución de `errorMap`, `required_error` e `invalid_type_error` por la opción unificada `error`.

Esta **Spec 033** ejecuta dicha migración de forma aislada y controlada, preservando al 100% los contratos JSON HTTP 400, los mensajes en español y todas las reglas de validación clínica y LFPDPPP, superseding la restricción temporal de Spec 032 (`zod ^3.x`).

---

## 2. Alcance y Exclusiones

### En Alcance
- Actualización de `zod` a `^4.6.7` (`>= 4.6.6`) en `backend/package.json` y `backend/package-lock.json`.
- Migración de todos los esquemas de `backend/src/utils/validators.js` a la API nativa de Zod v4.
- Actualización del manejo de `ZodError` en `backend/src/middlewares/errorHandler.js`, `backend/src/controllers/authController.js` y `backend/src/controllers/configuracionController.js`.
- Sincronización de tests consumidores que leen `.error.errors` o fijaban `zod ^3.` (`testConsentimientoLFPDPPP.js`, `testValidators.js`, `testHardeningSpec032.js`).
- Suite dedicada `backend/scripts/testMigracionZodV4Spec033.js` con pruebas adversarias (`ASR = 0%`).

### Fuera de Alcance (Explícito)
- Consolidación DRY, higiene XSS/UX y descomposición modular en `panel/js/` o bump `?v=1.07` (reservados a **Spec 034**).
- Cambios en `backend/prisma/schema.prisma`, migraciones DDL, rutas nuevas o `_headers`.

---

## 3. Requisitos Funcionales (Notación EARS)

### `RF-1`: Actualización de `zod` a `^4.6.7` (`>= 4.6.6`) y Cierre Total de `npm audit`
- **EARS**: *CUANDO* se inspeccione el árbol de dependencias del backend tras instalar la actualización, *EL SISTEMA DEBERÁ* contar con `zod` en versión `>= 4.6.6` (`^4.6.7`) y reportar **`0` vulnerabilidades** tanto en `npm --prefix backend audit --omit=dev --audit-level=low` como en `npm --prefix backend audit --audit-level=low`.
- **Criterios**:
  - `backend/package.json` declara `"zod": "^4.6.7"` (o superior dentro de `^4.x`).
  - `backend/package-lock.json` resuelve `node_modules/zod` en `>= 4.6.6`.
  - Ambos reportes de `npm audit` (`--omit=dev` y completo) finalizan con `0` vulnerabilidades.

### `RF-2`: Migración de Esquemas en `validators.js` a Zod v4
- **EARS**: *CUANDO* `backend/src/utils/validators.js` valide entradas públicas o administrativas, *EL SISTEMA DEBERÁ* utilizar únicamente la API nativa de Zod v4 (`error` unificado en lugar de `errorMap`, `required_error` e `invalid_type_error`), preservando intactos el recorte `.trim()`, la validación de correos, fechas, `privacyCheck: z.literal(true)`, tipos estrictos, reglas anti-XSS/URL/CSV y los mensajes institucionales en español.
- **Criterios**:
  - `0` ocurrencias de `errorMap`, `required_error` o `invalid_type_error` en `backend/src/`.
  - `citaSchema`, `contactoSchema`, `crearCitaAdminSchema`, `editarCitaAdminSchema`, `notaExpedienteSchema`, `cambiarPasswordSchema`, `politicaCancelacionSchema` y `configRecordatorioSchema` mantienen exactamente las mismas reglas de aceptación/rechazo y mensajes comprensibles en español (incluyendo `"Debes aceptar el Aviso de Privacidad..."` y validaciones estrictas de `configRecordatorioSchema`).

### `RF-3`: Manejo de `ZodError` (`.issues`) Preservando el Contrato HTTP 400
- **EARS**: *CUANDO* ocurra un `ZodError` en un controlador o en el middleware global de errores, *EL SISTEMA DEBERÁ* leer la lista de incidencias desde `.issues` (con respaldo defensivo a `.errors` en `errorHandler.js` para mocks legados) y devolver HTTP 400 con el mismo contrato JSON `{ success: false, message, errors: [...] }` sin exponer `stack` ni detalles internos (CWE-209 / §6.13).
- **Criterios**:
  - `errorHandler.js`, `authController.js` (`cambiarPassword`) y `configuracionController.js` (`actualizarRecordatoriosConfig`) leen `.issues` sin asumir la propiedad eliminada `.errors` de `ZodError` en Zod v4.
  - `errorHandler.js` conserva compatibilidad dual (`err.issues` / `err.errors`) y responde `{ success: false, message, errors }` con HTTP 400 sin `stack`.

### `RF-4`: Sincronización de Tests Consumidores Existentes
- **EARS**: *CUANDO* las suites existentes validen errores de Zod o la versión instalada de `zod`, *EL SISTEMA DEBERÁ* usar `.error.issues` y verificar la rama `^4.` (`>= 4.6.6`), manteniendo intactas todas sus aserciones funcionales, de LFPDPPP y de seguridad.
- **Criterios**:
  - `testConsentimientoLFPDPPP.js` y `testValidators.js` acceden a `.error.issues`.
  - `testHardeningSpec032.js` actualiza su verificación de `zod` para certificar `^4.` (`>= 4.6.6`), documentando explícitamente la sucesión desde Spec 032 a Spec 033.

### `RF-5`: Suite Dedicada `testMigracionZodV4Spec033.js`, Pruebas Adversarias y No-Regresión
- **EARS**: *CUANDO* se ejecuten las compuertas y suites automatizadas tras completar la migración, *EL SISTEMA DEBERÁ* aprobar `backend/scripts/testMigracionZodV4Spec033.js` (incluyendo pruebas adversarias de XSS, CSV, LFPDPPP y colecciones/cargas sobredimensionadas con `ASR = 0%`) y el 100% de las pruebas existentes sin regresiones.

---

## 4. Criterios de Aceptación (`CA`)

- **`CA-01`**: `npm --prefix backend audit --omit=dev --audit-level=low` y `npm --prefix backend audit --audit-level=low` reportan `0` vulnerabilidades; `zod` resuelto en `>= 4.6.6`.
- **`CA-02`**: `0` usos de `errorMap`, `required_error`, `invalid_type_error` o `.error.errors` en `backend/src/`.
- **`CA-03`**: `testValidators.js` (`22/22`) y `testConsentimientoLFPDPPP.js` aprueban al 100% con los mensajes esperados en español.
- **`CA-04`**: `POST /api/citas/public`, `POST /api/contacto`, `PUT /api/auth/cambiar-password` y `PUT /api/configuracion/recordatorios` ante payloads inválidos responden HTTP 400 con `{ success: false, message, errors: [...] }` y `stack === undefined`.
- **`CA-05`**: `errorHandler.js` maneja correctamente tanto instancias reales de `ZodError` (`issues`) como objetos simulados legados (`errors`), verificando `testMiddlewareErroresYSalud.js` y `testSanitizacionErroresSpec024.js` al 100%.
- **`CA-06`**: `testMigracionZodV4Spec033.js` aprueba al 100% incluyendo casos adversarios y cargas sobredimensionadas (`ASR = 0%`).
- **`CA-07`**: Compuertas integrales (`npm --prefix backend test`, `npm run test:validators`, `npm run lint`, `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `verifySecurityHeaders.js`) pasan al 100%.
