# Plan Técnico 026 — Formulario de Contacto Asistido por WhatsApp

## 1. Resumen de la Solución Técnica
Migrar el comportamiento del formulario `#contact-form` en `contacto.html` y `js/main.js` del envío asíncrono por correo (`fetch('/api/contacto')`) a un flujo 100% cliente asistido por **WhatsApp (`https://wa.me/5216633641973?text=...`)**:

1. **Markup semántico en `contacto.html`**:
   - Eliminar los bloques `<div class="form-group">` de `#email` y `#phone`.
   - Incorporar un subtítulo orientador bajo `<h2>Envía un mensaje</h2>`.
   - Mantener `#name`, `#reason` (con las 5 opciones de Laura), `#mensaje` y `#privacyCheck` (`required`).
   - Actualizar el botón de envío a `id="btnSubmitContact"` con clase `.btn` (turquesa oficial `#1E94A8`), ícono SVG inline de WhatsApp (reemplazable directo sin dependencias) y texto *"Enviar mensaje por WhatsApp"*.
2. **Manejador Vanilla JS seguro en `js/main.js`**:
   - Validar `#privacyCheck.checked`, `#name` y `#mensaje`; mostrar alertas con `textContent`.
   - Extraer el número de `a[href*="wa.me/"]` (respaldo `5216633641973`), construir el mensaje preformateado con `encodeURIComponent` y abrirlo con `window.open(waUrl, '_blank', 'noopener,noreferrer')`.
   - Construir `#formMessage` usando únicamente `document.createElement` y `textContent` (cero `innerHTML` con datos de usuario) incluyendo un enlace manual de respaldo `haz clic aquí para abrir WhatsApp`.
   - Ejecutar `contactForm.reset()` tras `1200` ms.
3. **Versionado y Verificación**:
   - Ejecutar `node scripts/bumpVersion.js 1.02` para invalidar caché de `js/main.js` de forma uniforme en todo el sitio y panel.
   - Crear `backend/scripts/testContactoWhatsAppSpec026.js` para probar el flujo en memoria (incluyendo payloads XSS).

---

## 2. Alineación con la Constitución
- **Principio 1 y 2**: Sin cambios en DB ni en cifrado; no toca producción.
- **Principio 3 (Frontend simple)**: HTML5 + CSS Vanilla + JS Vanilla sin dependencias.
- **Principio 4 y 5 (Auth y CORS)**: No modifica autenticación ni CORS; reduce además llamadas innecesarias desde un formulario sin sesión.
- **Principio 6 (No regresión)**: Conserva intacto el panel clínico, `POST /api/contacto` y las pruebas existentes.

---

## 3. Módulos y Archivos Afectados

```text
Componente       | Archivos                                                | Tipo de cambio
-----------------|---------------------------------------------------------|------------------
Sitio Público    | contacto.html                                           | Modificar (campos y CTA)
Sitio Público    | js/main.js                                              | Modificar (flujo wa.me + DOM seguro)
Cache-Busting    | *.html, panel/*.html, panel/css/panel.css, panel/js/**  | Modificar (?v=1.02 vía bumpVersion)
Pruebas          | backend/scripts/testContactoWhatsAppSpec026.js          | Crear (unitaria/integración en memoria)
```

---

## 4. Modelo de Datos y Esquema
*Sin cambios en `backend/prisma/schema.prisma`.*

---

## 5. Decisiones Técnicas y Alternativas Descartadas

| Decisión tomada | Razón técnica | Alternativa descartada y por qué |
|---|---|---|
| **Botón `.btn` en turquesa oficial (`#1E94A8`) + SVG WhatsApp** | Respeta la regla §4 de paleta oficial de PsicoLau y distingue el CTA principal del formulario frente al botón verde directo de la columna derecha. | *Forzar fondo verde `#25D366` en el botón principal*: Descartada por alterar la jerarquía cromática oficial de Laura en el formulario. |
| **Confirmación DOM con `createElement` + `textContent`** | Erradica por diseño cualquier Self-XSS si el visitante escribe etiquetas HTML en `#name`. | *Copiar el `innerHTML` literal de `demo/js/main.js`*: Descartada porque interpola `${nombre}` sin escape en `innerHTML`. |
| **Conservar `POST /api/contacto` y `contactoSchema` en backend** | Mantiene retrocompatibilidad y 0 regresiones en `testConsentimientoLFPDPPP.js` y `testValidators.js`. | *Eliminar rutas y controladores de contacto en backend*: Descartada por innecesaria y riesgosa para suites existentes. |

---

## 6. Estrategia de Pruebas y Validación
1. `node backend/scripts/testContactoWhatsAppSpec026.js`: Verifica estructura de `contacto.html`, flujo completo `wa.me`, validación de `privacyCheck`, omisión de motivo opcional, enlace de respaldo y neutralización de XSS (`ASR = 0%`).
2. Compuertas globales: `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `npm run test:validators`, `npm run lint` y `node backend/scripts/testBlindajeSpec025.js`.
