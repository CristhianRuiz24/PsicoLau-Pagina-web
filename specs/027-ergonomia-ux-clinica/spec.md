# Spec 027 — Ergonomía y UX Clínica: Cancelación con Deshacer, Auto-Bloqueo (90 min), Ergonomía Móvil, Tarifa Base Configurable y Modo Enfoque

## 1. Contexto y Objetivo
Continuando la hoja de ruta de mejora derivada de la comparativa con `demo/` (Ola 2), esta especificación incorpora cuatro mejoras de ergonomía diaria y protección clínica dentro de la suite `/panel`, sin modificar la base de datos ni las 10 páginas públicas de `psicolau.com`:

1. **Cancelación segura con «Deshacer» y eliminación de `window.confirm`**: Evitar cancelaciones accidentales mediante una ventana de gracia de `5` segundos con botón interactivo **«Deshacer»**, y erradicar los últimos 2 diálogos nativos `window.confirm` al eliminar citas en `panel/js/agenda/actions/citaState.js`.
2. **Protección automática por inactividad (90 minutos)**: Cerrar la sesión clínica tras `90` minutos sin actividad (calibrado para sesiones terapéuticas de ~50 minutos sin cortes inesperados), mostrando un aviso institucional durante el último minuto (*89 minutos*).
3. **Ergonomía táctil móvil y auto-scroll a hoy**: Ampliar el área táctil efectiva de los chips pequeños de asistencia y pago sin deformar la tarjeta, y centrar automáticamente la agenda en el día actual al abrirla en pantallas móviles.
4. **Tarifa base configurable y modo enfoque en búsqueda**: Permitir configurar la tarifa base por defecto en *Datos de Pago* (respetando tarifas previas de pacientes recurrentes y citas ya guardadas), y resaltar visualmente la cita objetivo al navegar desde el buscador global (`Ctrl+K`).

---

## 2. Usuarios / Actores
- **Lic. Ana Laura Gómez Díaz (Administradora / Psicóloga)**: Usa el panel clínico desde escritorio y celular entre sesiones, necesitando protección contra clics accidentales, sesiones desatendidas, controles cómodos en pantalla táctil y configuración flexible de su tarifa general.
- **Desarrollador / Administrador (CrisDev)**: Mantiene la suite clínica con pruebas automatizadas en memoria y cero regresiones.

---

## 3. Historias de Usuario
- **H1**: Como Laura, al cancelar una cita por error en la matriz semanal, quiero ver un aviso no bloqueante durante 5 segundos con botón «Deshacer» para revertirla al instante, y que todas las confirmaciones de borrado usen el modal del sistema en lugar de alertas nativas del navegador.
- **H2**: Como Laura, si dejo el panel abierto en el consultorio durante 90 minutos sin actividad, quiero recibir un aviso en el último minuto para extender mi sesión o que se cierre automáticamente para proteger la confidencialidad clínica.
- **H3**: Como Laura, cuando abro la agenda desde mi celular, quiero poder tocar fácilmente los botones de asistencia y pago y ver centrada la columna del día de hoy automáticamente.
- **H4**: Como Laura, quiero definir mi tarifa base en *Datos de Pago* para que nuevas citas la tomen por defecto, sin alterar citas pasadas ni la tarifa particular ya acordada con pacientes recurrentes.
- **H5**: Como Laura, al elegir una cita desde el buscador global (`Ctrl+K`), quiero que la agenda me lleve a su semana y la resalte brevemente para ubicarla al instante.

---

## 4. Requisitos Funcionales (Criterios en Notación EARS)

- **RF-1 (Evento — Cancelación Segura con «Deshacer» de 5 segundos)**: CUANDO Laura pulse el botón de cancelar en una cita (`toggleCancelarCita`), EL SISTEMA reflejará de inmediato la cancelación en la tabla semanal, mostrará un toast no bloqueante con botón **«Deshacer»** durante `5` segundos y diferirá el envío `PATCH` al servidor hasta que expire dicha ventana; SI Laura pulsa **«Deshacer»** antes de los `5` segundos, ENTONCES EL SISTEMA cancelará el temporizador pendiente y restaurará el estado anterior de la cita en memoria y en la tabla.
- **RF-2 (Ubicuo — Erradicación de Diálogos Nativos `window.confirm` en Citas)**: EL SISTEMA eliminará los 2 `window.confirm` remanentes en `panel/js/agenda/actions/citaState.js` (`eliminarDefinitivamente` y el respaldo de `pedirAlcanceSerie`), resolviendo todas las confirmaciones de eliminación mediante el modal estilizado `#modalAlcanceSerie` (incluyendo modo `'ELIMINAR_DEFINITIVO'`) y notificaciones toast construidas con `textContent` (`ASR = 0%`).
- **RF-3 (Estado — Protección Automática por Inactividad de 90 Minutos)**: MIENTRAS exista una sesión activa (`psicolau_token`) en `/panel/agenda.html`, EL SISTEMA monitorizará eventos de actividad (`mousemove`, `keydown`, `touchstart`, `scroll`, `click` con *throttle* de `5` segundos); al cumplirse `89` minutos sin actividad mostrará un modal institucional (*«¿Sigues trabajando?»*, aviso de cierre en `1 minuto`, botones *«Seguir trabajando»* y *«Cerrar sesión ahora»*); SI se alcanzan `90` minutos sin respuesta, ENTONCES EL SISTEMA eliminará `psicolau_token`, guardará un aviso institucional en `sessionStorage` (`psicolau_mensaje_inactividad`) y redirigirá a `/panel/index.html`, donde `login.js` mostrará el aviso mediante `textContent`.
- **RF-4 (Ubicuo — Ergonomía Móvil Táctil y Auto-Scroll a Hoy)**: EL SISTEMA ampliará el área táctil efectiva (`>= 32x32px`) de los chips pequeños de acción en tarjetas de agenda mediante pseudo-elementos `::after` sin alterar su apariencia compacta, y en pantallas móviles (`<= 900px`) desplazará automáticamente el scroll horizontal hacia la columna de hoy (`.today-header`) al renderizar la semana actual mostrando un indicador visual `.has-scroll-right` cuando exista contenido desplazable a la derecha.
- **RF-5 (Ubicuo — Tarifa Base Configurable y Jerarquía de Tarifas)**: EL SISTEMA incorporará el campo numérico `#dp_tarifa_base` en `modal-datos-pago.html`, persistido en `localStorage` (`psicolau_tarifa_base` y `psicolau_datos_pago.tarifaBase`) y consultado vía `getTarifaBaseConsulta()` (respaldo seguro `500`), aplicándose únicamente al agendar pacientes nuevos o citas sin tarifa previa; EL SISTEMA preservará con prioridad la tarifa particular acordada con pacientes recurrentes (`tarifaDefecto`), la tarifa diferenciada de Evaluaciones (`4000`) y los montos ya guardados en citas existentes sin modificarlos retroactivamente.
- **RF-6 (Evento — Modo Enfoque Visual al Saltar desde Buscador Global)**: CUANDO Laura seleccione una cita activa desde el buscador global (`Ctrl+K`), EL SISTEMA navegará a la semana de esa cita, centrará suavemente la tarjeta objetivo (`scrollIntoView`), atenuará temporalmente las demás citas (`.grid-cita-focus-mode`) y destacará la tarjeta seleccionada (`.cita-highlight-target` en paleta oficial `#EC5E86`/`#1E94A8`) durante `3.5` segundos o hasta recibir un clic o la tecla `Escape`.
- **RF-7 (Ubicuo — Integridad, Cache-Busting y Cero Regresiones)**: EL SISTEMA actualizará uniformemente el cache-busting del frontend (`?v=1.03`), aprobará `test:syntax`, `test:imports`, `test:cachebust`, `test:secrets`, `test:validators` y `lint` con `0` errores, e incluirá la suite automatizada en memoria `backend/scripts/testErgonomiaUxSpec027.js`.

---

## 5. Requisitos No Funcionales & Seguridad
- **Identidad Visual Oficial**: Paleta `#EC5E86`, `#1E94A8` y `#FDFBF9` respetada al 100% en toasts, modal de inactividad y halo de enfoque.
- **Construcción Segura en DOM (`ASR = 0%`)**: Todo texto dinámico en toasts, modal de inactividad y alertas se inyecta con `textContent` / `createElement` sin interpolaciones HTML crudas.
- **Stack Simple**: Vanilla JS ESM + CSS3 puro, sin dependencias externas ni cambios en `schema.prisma`.

---

## 6. Casos Límite y Manejo de Errores
- **Cancelación consecutiva de 2 o más citas en < 5 s**: Cada `citaId` mantiene su propio temporizador en un `Map`, de modo que deshacer una no interfiere con la otra ni dispara envíos cruzados.
- **Cierre manual de sesión antes de 90 min**: Limpia los temporizadores o solo actúa mientras exista `psicolau_token` sin dejar avisos falsos de inactividad.
- **Tarifa base vacía, `0`, negativa o no numérica en `localStorage` o input**: `getTarifaBaseConsulta()` valida `Number.isFinite(val) && val > 0` y devuelve el respaldo seguro `500`.
- **Cita cancelada seleccionada en buscador global**: Conserva la apertura directa de `revisarCitaCancelada(id)` sin romperse.

---

## 7. Fuera de Alcance (Out of Scope)
- Modificaciones a `backend/prisma/schema.prisma` o migraciones en Supabase.
- Cambios en las 10 páginas públicas (`*.html`) fuera del incremento uniforme de `?v=1.03` en su script `js/main.js`.
- Revocación de JWT en servidor (`tokenVersion`) o bitácora `LogAuditoriaClinica` (reservado para Ola 3).
- Descomposición completa de archivos `> 450` líneas o retiro de `'unsafe-inline'` en `/panel/*` (reservado para Ola 4).

---

## 8. Criterios de Finalización (Definition of Done)
- [x] `panel/js/utils/toastManager.js` y `panel/css/components/toasts.css` creados, cancelación con «Deshacer» (5 s) operativa y 0 `window.confirm` en `citaState.js`.
- [x] `panel/js/utils/idleTimer.js` implementado (90 min / aviso a 89 min) e integrado en `panel/js/agenda/index.js` y `panel/js/login.js`.
- [x] Ergonomía táctil (`::after`), `.has-scroll-right` + auto-scroll a `.today-header`, y modo enfoque desde buscador global (`irAFechaDeCita` + `desactivarModoEnfoque`) funcionando.
- [x] `#dp_tarifa_base` y `getTarifaBaseConsulta()` implementados respetando la jerarquía de tarifas sin alterar citas guardadas ni tarifas de pacientes recurrentes.
- [x] Cache-busting `?v=1.03` uniforme, suite `backend/scripts/testErgonomiaUxSpec027.js` y todas las compuertas aprobadas al 100% con dictamen `✅ APROBADO` de `auditor-calidad`.

---

## 9. Dudas Abiertas / Pendientes de Aclaración
*Ninguna. Tiempos de inactividad (90 min) y reglas de aplicación de tarifa base confirmados por el usuario.*
