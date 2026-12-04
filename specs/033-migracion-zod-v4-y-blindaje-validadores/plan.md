# Plan Técnico — Spec 033: Migración a Zod v4 (`zod@4.6+`) y Blindaje de Validadores

## 1. Inventario de Archivos Afectados

**Sin cambios en `backend/prisma/schema.prisma`, sin migraciones DDL, sin cambios en frontend (`/panel`, sitio público) ni en `_headers`.**

1. **Dependencias Backend**:
   - `backend/package.json` (`"zod": "^4.6.7"`)
   - `backend/package-lock.json`
2. **Validadores (`backend/src/utils/validators.js`)**:
   - Sustituir `errorMap` (líneas `97`, `113`), `required_error`/`invalid_type_error` (líneas `88-89`, `128-129`, `154`, `172-173`, `201`, `231`, `240-253`) por el parámetro `error` de Zod v4 (función/string según tipo de validación y ausencia vs tipo inválido).
   - Verificar comportamiento de `z.string().trim().email(...)` / `z.email()` en Zod v4 para asegurar recorte `.trim()` previo y preservación de mensajes `"Correo inválido"` / `"Correo electrónico inválido"`.
3. **Middleware y Controladores**:
   - `backend/src/middlewares/errorHandler.js` (líneas `84-93`): leer `err.issues` (con respaldo a `err.errors`) manteniendo `{ success: false, message, errors }`.
   - `backend/src/controllers/authController.js` (línea `77`): `validacion.error.issues[0]?.message`.
   - `backend/src/controllers/configuracionController.js` (líneas `24, 28`): `validacion.error.issues[0]?.message` y `errors: validacion.error.issues`.
4. **Suites Existentes y Nueva Suite**:
   - `backend/scripts/testConsentimientoLFPDPPP.js` (líneas `43, 60`): `.error.issues`.
   - `backend/scripts/testValidators.js` (línea `59`): `.error.issues`.
   - `backend/scripts/testHardeningSpec032.js` (líneas `5, 140-150`): actualizar aserción de versión de `zod` (`^4.` y `>= 4.6.6`, referenciando Spec 033).
   - Crear `backend/scripts/testMigracionZodV4Spec033.js`.

---

## 2. Decisiones Técnicas y Alternativas Descartadas

### DT-1: Conservar la clave JSON `errors` en respuestas HTTP 400
- **Decisión**: Leer `.issues` internamente en `errorHandler.js` y `configuracionController.js`, pero seguir serializando la respuesta HTTP como `{ success: false, message, errors: issues }`.
- **Alternativa descartada**: Cambiar la clave del JSON de respuesta de `errors` a `issues`.
- **Motivo**: Clientes y pruebas existentes (`testSanitizacionErroresSpec024.js:162`, `testMiddlewareErroresYSalud.js:115`) esperan `data.errors`. Mantener el contrato HTTP externo evita regresiones innecesarias.

### DT-2: Soporte dual `err.issues` / `err.errors` en `errorHandler.js`
- **Decisión**:
  ```js
  const zodIssues = Array.isArray(err.issues)
    ? err.issues
    : (Array.isArray(err.errors) ? err.errors : null);
  ```
- **Alternativa descartada**: Leer únicamente `err.issues`.
- **Motivo**: `testMiddlewareErroresYSalud.js:104-115` inyecta un objeto plano `{ name: 'ZodError', errors: [...] }`. El respaldo dual soporta instancias reales de Zod v4 y mocks legados por igual.

### DT-3: Manejo preciso de `error` en Zod v4 (`undefined` vs tipo inválido vs `z.coerce.date()`)
- **Decisión**: En `z.boolean({ error: (issue) => issue.input === undefined ? '...' : '...' })` y `z.coerce.date({ error: (issue) => issue.input === undefined ? '...' : '...' })` / `z.literal(true, { error: () => '...' })`, usar la función `error` unificada de Zod v4 para distinguir entre campo faltante (`undefined`) y tipo inválido, preservando los mensajes exactos en español requeridos por `testValidators.js` y `testConsentimientoLFPDPPP.js`.
- **Alternativa descartada**: Pasar únicamente un string fijo `error: '...'` donde antes se diferenciaban `required_error` e `invalid_type_error`.
- **Motivo**: Preservar diferenciación semántica entre ausencia y error de tipo en campos booleanos, de fecha y `privacyCheck`.

### DT-4: Email en Zod v4 con `.trim()`
- **Decisión**: Verificar en runtime durante `T2` si `z.string().trim().email(...)` en Zod v4 mantiene compatibilidad o emite deprecación/diferencia de trim frente a `z.string().trim().pipe(z.email({ error: '...' }))`, adoptando la forma limpia sin warnings de Zod v4 que preserve `.trim()` antes de validar el correo.

---

## 3. Estrategia de Verificación

- `npm --prefix backend audit --omit=dev --audit-level=low` y `npm --prefix backend audit --audit-level=low`: confirmar `0` vulnerabilidades.
- `npm run test:validators` (`testValidators.js`) y `node --test backend/scripts/testConsentimientoLFPDPPP.js`: confirmar 100% PASS.
- `node --test backend/scripts/testMigracionZodV4Spec033.js`: verificar versión `>= 4.6.6`, cero APIs v3 removidas en `backend/src/`, compatibilidad dual de `errorHandler.js`, mensajes en español de todos los esquemas y pruebas adversarias (`ASR = 0%`).
- `npm --prefix backend test`, `npm run lint`, `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `node backend/scripts/verifySecurityHeaders.js`.
