# Spec 026 — Formulario de Contacto Asistido por WhatsApp (Sin Envío por Correo)

## 1. Contexto y Objetivo
Actualmente, el formulario «Envía un mensaje» en `contacto.html` captura nombre, correo electrónico, teléfono, motivo de consulta y mensaje para enviarlos por correo electrónico mediante `POST /api/contacto` (Resend). Siguiendo el patrón ágil validado en `demo/`, el objetivo de esta especificación es migrar la interacción del formulario web hacia una **conexión directa asistida por WhatsApp (`wa.me`)** con mensaje preformateado:

1. Simplificar el formulario reduciendo fricción para el visitante (sin pedir correo ni teléfono, manteniendo el consentimiento obligatorio del Aviso de Privacidad bajo LFPDPPP).
2. Preservar íntegra la identidad visual oficial de Laura (`#EC5E86`, `#1E94A8`, `#FDFBF9`) y las opciones clínicas de motivo de consulta ya existentes.
3. Evitar cualquier vector XSS al mostrar el saludo de confirmación en el DOM (`createElement` + `textContent`) y conservar intactos los endpoints de backend y sus pruebas actuales.

---

## 2. Usuarios / Actores
- **Visitante / Paciente Potencial**: Completa sus datos mínimos, acepta el Aviso de Privacidad y abre WhatsApp con su mensaje ya redactado para contactar directamente a Laura.
- **Lic. Ana Laura Gómez Díaz (Psicóloga)**: Recibe consultas estructuradas en su WhatsApp oficial (`+52 1 663 364 1973`) sin depender de correo ni fricción adicional para el paciente.

---

## 3. Historias de Usuario
- **H1**: Como visitante, quiero llenar solo mi nombre, motivo opcional y mensaje para enviar mi consulta directo por WhatsApp sin tener que capturar correo ni teléfono.
- **H2**: Como visitante, si mi navegador bloquea la pestaña emergente de WhatsApp, quiero ver un mensaje claro con un enlace directo de respaldo para abrir la conversación en un clic.
- **H3**: Como administradora, quiero que el formulario siga exigiendo la aceptación expresa del Aviso de Privacidad (LFPDPPP) y no introduzca riesgos de inyección HTML/XSS en el navegador.

---

## 4. Requisitos Funcionales (Criterios en Notación EARS)

- **RF-1 (Ubicuo — Formulario Simplificado y Consentimiento LFPDPPP)**: EL SISTEMA mostrará en `#contact-form` de `contacto.html` únicamente los campos **Nombre completo \*** (`#name`, `required`), **Motivo de consulta (opcional)** (`#reason` con las 5 opciones clínicas actuales: *Ansiedad / Depresión*, *Neurodivergencias (TEA/TDAH)*, *Trauma*, *Dependencia Emocional*, *Otro*), **Mensaje \*** (`#mensaje`, `required`), el checkbox obligatorio `#privacyCheck` (`required`) y el botón `#btnSubmitContact` con clase `.btn` en turquesa oficial (`#1E94A8`), ícono SVG de WhatsApp y texto *"Enviar mensaje por WhatsApp"*, eliminando los campos de correo electrónico (`#email`) y teléfono (`#phone`) y añadiendo un subtítulo breve explicativo bajo el título *"Envía un mensaje"*.
- **RF-2 (Evento — Redirección Asistida a WhatsApp)**: CUANDO el visitante envíe `#contact-form` con `#privacyCheck` marcado, `#name` y `#mensaje` completos, EL SISTEMA resolverá el número oficial de WhatsApp desde el enlace `a[href*="wa.me/"]` de la página (respaldo `5216633641973`), construirá un texto estructurado con el nombre, motivo (si fue seleccionado) y mensaje codificado con `encodeURIComponent`, abrirá `https://wa.me/<telefono>?text=<mensaje>` en una nueva pestaña con `noopener,noreferrer` y restablecerá el formulario tras `1200` ms.
- **RF-3 (Ubicuo — Confirmación Segura Sin XSS y Enlace de Respaldo)**: EL SISTEMA construirá la notificación de éxito en `#formMessage` exclusivamente mediante nodos DOM seguros (`document.createElement` y `textContent`, sin `innerHTML` con entradas del usuario), mostrando un agradecimiento personalizado con el nombre y un enlace manual de respaldo (`target="_blank" rel="noopener noreferrer"`) hacia la URL generada de WhatsApp por si el navegador bloquea ventanas emergentes.
- **RF-4 (Excepción — Validación de Consentimiento y Campos Obligatorios)**: SI `#privacyCheck` no está marcado o `#name` o `#mensaje` están vacíos al enviar, ENTONCES EL SISTEMA cancelará el envío sin abrir WhatsApp y mostrará un aviso claro en `#formMessage` mediante `textContent`.
- **RF-5 (Ubicuo — Preservación de Backend y Cache-Busting Uniforme)**: EL SISTEMA conservará intactos `POST /api/contacto`, `contactoSchema` y las pruebas existentes (`testConsentimientoLFPDPPP.js`, `testValidators.js`), y actualizará uniformemente la versión de caché estática del sitio público y panel (ej. `v=1.02` con `bumpVersion.js`) para reflejar el nuevo `js/main.js`.

---

## 5. Requisitos No Funcionales & Seguridad
- **Seguridad XSS (`ASR = 0%`)**: Cero interpolación de cadenas ingresadas por el usuario dentro de `innerHTML`.
- **Paleta Oficial**: Preservar la clase `.btn` en turquesa oficial `#1E94A8` y el diseño cálido de `contacto.html` (§4 de `AGENTS.md`).
- **Frontend Simple**: JavaScript Vanilla puro sin dependencias ni build steps (Constitución §3).

---

## 6. Casos Límite y Manejo de Errores
- **Nombre con payload XSS (`<img src=x onerror=alert(1)>`)**: `textContent` lo renderiza literalmente como texto plano y nunca ejecuta código ni altera el DOM.
- **Bloqueador de pop-ups activo**: Si `window.open` es bloqueado por el navegador, el enlace manual visible dentro de `#formMessage` permite abrir WhatsApp en 1 clic.
- **Motivo de consulta no seleccionado**: La línea `*Motivo de consulta:* ...` se omite limpiamente del texto enviado a WhatsApp.

---

## 7. Fuera de Alcance (Out of Scope)
- Eliminar `POST /api/contacto`, `contactoController.js` o `emailService.js` (Resend) del backend.
- Modificar la columna derecha «Información de Contacto» de `contacto.html` (correo `lince_lg@yahoo.com.mx`, botón verde WhatsApp directo y redes sociales).
- Cambios en `backend/prisma/schema.prisma` o en la suite clínica `/panel`.

---

## 8. Criterios de Finalización (Definition of Done)
- [x] `contacto.html` actualizado sin `#email`/`#phone`, con subtítulo explicativo y `#btnSubmitContact` en `.btn` (`#1E94A8`) + ícono SVG de WhatsApp.
- [x] `js/main.js` actualizado con armado de enlace `wa.me`, `window.open(..., 'noopener,noreferrer')`, validación de `#privacyCheck`, confirmación segura vía `createElement`/`textContent` y enlace de respaldo.
- [x] Cache-busting actualizado uniformemente (`v=1.02`) con `node scripts/bumpVersion.js 1.02` y validado con `npm run test:cachebust`.
- [x] Suite automatizada `backend/scripts/testContactoWhatsAppSpec026.js` creada y aprobada al 100% junto con `test:syntax`, `test:imports`, `test:secrets`, `test:validators`, `lint` y dictamen `APROBADO` de `auditor-calidad`.

---

## 9. Dudas Abiertas / Pendientes de Aclaración
*Ninguna. Las decisiones de diseño fueron aprobadas por delegación explícita del usuario.*
