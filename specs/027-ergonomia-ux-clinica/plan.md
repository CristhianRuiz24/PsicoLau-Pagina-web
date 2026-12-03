# Plan Técnico 027 — Ergonomía y UX Clínica

## 1. Resumen de la Solución Técnica
Implementación modular en Vanilla JS ESM y CSS3 de los 4 frentes de ergonomía clínica dentro de `/panel`, sin cambios de esquema en PostgreSQL:

1. **Toasts No Bloqueantes y Cancelación Diferida (`toastManager.js` + `toasts.css` + `citaState.js`)**:
   - Creación de `panel/js/utils/toastManager.js` construyendo nodos DOM con `createElement` + `textContent` (cero `innerHTML` con textos dinámicos) y estilos en `panel/css/components/toasts.css` importado en `panel/css/panel.css`.
   - En `toggleCancelarCita(id, e)`: actualiza optimísticamente `cita.estado_cita = 'CANCELADA'` guardando `estadoPrevio`, registra un temporizador por `citaId` en `cancelacionesPendientes` (`Map`) a `5000` ms y muestra toast con botón **«Deshacer»**. Si se pulsa antes de los 5 s, cancela el timer y restaura `estadoPrevio`; si expira, ejecuta `PATCH /agenda/citas/:id/estado` con rollback ante fallo.
   - Erradicación de los 2 `window.confirm` restantes en `citaState.js` añadiendo modo `'ELIMINAR_DEFINITIVO'` en `pedirAlcanceSerie()` (y creando una alerta estilizada o modal seguro si `#modalAlcanceSerie` faltara en memoria, asegurando primero su carga vía `asegurarModal`).
2. **Temporizador de Inactividad de 90 Minutos (`idleTimer.js` + `agenda/index.js` + `login.js`)**:
   - Creación de `panel/js/utils/idleTimer.js` con constantes `TIEMPO_INACTIVIDAD_MS = 90 * 60 * 1000`, `TIEMPO_ADVERTENCIA_MS = 89 * 60 * 1000` y `THROTTLE_EVENTOS_MS = 5 * 1000`.
   - Modal `#modalAdvertenciaInactividad` construido con nodos seguros (`createElement` + `textContent`, paleta `#EC5E86`/`#1E94A8`), botones *«Seguir trabajando»* y *«Cerrar sesión ahora»*.
   - Al cumplirse 90 min: limpia `psicolau_token`, escribe aviso en `sessionStorage.setItem('psicolau_mensaje_inactividad', ...)` y redirige a `/panel/index.html`. `login.js` lee y muestra ese aviso vía `textContent` en `#errorMessage` (estilo informativo amigable) y lo limpia de `sessionStorage`.
3. **Ergonomía Móvil y Modo Enfoque (`weeklyTable.js` + `app.js` + `easy-table.css` + `responsive.css`)**:
   - Ampliación invisible de *tap target* en `.chip-status`, `.chip-pay`, `.btn-card-action` mediante `::after { content: ''; position: absolute; inset: -6px; }` y soporte `.has-scroll-right` en `.table-scroll-container`.
   - En `renderEasyTable()`: auto-scroll horizontal suave hacia `.today-header` cuando `window.innerWidth <= 900` y `currentWeekOffset === 0` (con actualización de `.has-scroll-right` al hacer scroll).
   - En `weeklyTable.js` y `app.js`: actualización de `irAFechaDeCita(fechaHoraIso, citaId)` para calcular el `currentWeekOffset` de semana (lunes a domingo), invocar `renderEasyTable()`, esperar `requestAnimationFrame` y centrar `#cita-block-${citaId}` aplicando `.grid-cita-focus-mode` al `#easyTableBody` y `.cita-highlight-target` a la tarjeta durante `3500` ms o hasta clic / `Escape`, exponiendo `window.desactivarModoEnfoque`.
4. **Tarifa Base Configurable (`modal-datos-pago.html` + `config.js` + `pagos/actions/modal.js` + consumidores)**:
   - Añadir `#dp_tarifa_base` (`type="number"`, `min="1"`, `step="any"`) en `panel/partials/modals/modal-datos-pago.html`.
   - En `panel/js/config.js`: añadir `getTarifaBaseConsulta()` (leyendo `psicolau_tarifa_base` o `psicolau_datos_pago.tarifaBase`, validando `> 0` y fallback `500`), manteniendo `getDatosPago()` con `tarifaBase`.
   - En `panel/js/pagos/actions/modal.js`: cargar y guardar `tarifaBase` en `psicolau_tarifa_base` y `psicolau_datos_pago`, refrescando el estado sin alterar citas previas.
   - Sustituir los fallbacks rígidos `500` en `modal.js`, `autocomplete.js`, `submitHandler.js`, `citaState.js`, `weeklyTable.js`, `contabilidad.js` y `whatsapp.js` por `obtenerTarifaBaseConsulta()`, preservando prioridad de `cita.monto` y `paciente.tarifaDefecto` y `4000` en `EVALUACION`.
5. **Versionado y Verificación**:
   - Ejecutar `node scripts/bumpVersion.js 1.03`.
   - Crear `backend/scripts/testErgonomiaUxSpec027.js` (100% en memoria).

---

## 2. Alineación con la Constitución
- **Principio 1 y 2**: Sin cambios en cifrado `AES-256-GCM`, sin tocar PostgreSQL ni Supabase Producción.
- **Principio 3 (Frontend simple)**: JavaScript Vanilla ESM y CSS3 Vanilla sin dependencias externas.
- **Principio 4 y 5 (Auth y CORS)**: Refuerza protección en estación de trabajo sin relajar JWT ni CORS.
- **Principio 6 (No regresión)**: Preserva tarifas existentes de pacientes recurrentes, flujo de agenda, pagos y expedientes.

---

## 3. Módulos y Archivos Afectados

```text
Componente       | Archivos                                                | Tipo de cambio
-----------------|---------------------------------------------------------|------------------
Panel Utils      | panel/js/utils/toastManager.js                          | Crear (ESM)
Panel Utils      | panel/js/utils/idleTimer.js                             | Crear (ESM)
Panel CSS        | panel/css/components/toasts.css                         | Crear
Panel CSS        | panel/css/panel.css, easy-table.css, responsive.css     | Modificar
Panel Modals     | panel/partials/modals/modal-datos-pago.html             | Modificar (#dp_tarifa_base)
Panel Core       | panel/js/config.js, login.js, app.js, whatsapp.js       | Modificar
Agenda / Pagos   | panel/js/agenda/index.js, actions/citaState.js,         | Modificar
                 | form/modal.js, autocomplete.js, submitHandler.js,       |
                 | render/weeklyTable.js, pagos/actions/modal.js,          |
                 | pagos/utils/contabilidad.js                             |
Cache-Busting    | *.html, panel/*.html, panel/css/panel.css, panel/js/**  | Modificar (?v=1.03)
Pruebas          | backend/scripts/testErgonomiaUxSpec027.js               | Crear (en memoria)
```

---

## 4. Modelo de Datos y Esquema
*Sin cambios en `backend/prisma/schema.prisma`.*

---

## 5. Decisiones Técnicas y Alternativas Descartadas

| Decisión tomada | Razón técnica | Alternativa descartada y por qué |
|---|---|---|
| **Cancelación diferida 5 s en cliente (`Map` por `citaId`)** | Evita mutar la base de datos si Laura pulsa «Deshacer» inmediatamente y soporta múltiples cancelaciones seguidas sin colisiones. | *Enviar `PATCH CANCELADA` al instante y revertir con otro `PATCH`*: Descartada por duplicar tráfico HTTP innecesario y posibles errores de red al revertir. |
| **Inactividad `90 min` (aviso a los `89 min`)** | Se adapta a sesiones clínicas de ~50 min con margen para notas posteriores sin interrumpir a Laura en consulta. | *Usar `20 min` como en `demo/`*: Descartada porque cerraría sesión durante una terapia presencial u online sin interacción en pantalla. |
| **`psicolau_tarifa_base` en `localStorage` + `getTarifaBaseConsulta()`** | Cero cambios de esquema SQL (Ola 2 sin DDL) y respeto estricto de `tarifaDefecto` por paciente y `cita.monto` guardado. | *Crear tabla de configuración en PostgreSQL*: Descartada para esta ola (requiere DDL Zero Data Loss, reservado para Ola 3). |
| **Pseudo-elemento `::after` para ampliar tap target** | Cumple ergonomía táctil móvil (`>= 32x32px`) manteniendo intacta la densidad visual compacta de la tabla semanal. | *Aumentar padding físico de chips*: Descartada porque desbordaría las tarjetas de citas de 1 hora en escritorio y móvil. |

---

## 6. Estrategia de Pruebas y Validación
1. `node backend/scripts/testErgonomiaUxSpec027.js`: Valida en memoria `toastManager.js`, cancelación diferida + Deshacer y cero `window.confirm` en `citaState.js`, `idleTimer.js` (`90 min` / `89 min`), `getTarifaBaseConsulta()` y jerarquía de tarifas, auto-scroll/enfoque en `weeklyTable.js` y `app.js`, más prueba adversaria XSS (`ASR = 0%`).
2. Compuertas globales: `npm run test:syntax`, `npm run test:imports`, `npm run test:cachebust`, `npm run test:secrets`, `npm run test:validators`, `npm run lint`, `testBlindajeSpec025.js` y `testContactoWhatsAppSpec026.js`.
