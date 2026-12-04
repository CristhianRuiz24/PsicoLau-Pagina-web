# AGENTS.md — Web PsicoLau & Suite Clínica

> Instrucciones de contexto operativo para cualquier agente de IA (Antigravity, Claude, etc.) que trabaje en este repositorio.
> Principios innegociables del proyecto: ver [`docs/constitution.md`](./docs/constitution.md).
> Reglas específicas de Antigravity: ver [`GEMINI.md`](./GEMINI.md).
> Bitácora de sesiones y decisiones históricas: ver [`docs/historial.md`](./docs/historial.md).

---

## 🧠 1. Contexto del Proyecto
Sitio web profesional y sistema de gestión clínica para **Ana Laura Gómez Díaz**, psicóloga clínica, bajo la marca **PSICOLAU — Psicología y Resiliencia** (dominio oficial: `psicolau.com`).
Es un espacio de salud mental que prioriza calidez, claridad, ética, confidencialidad médica y confianza clínica por encima de plantillas corporativas genéricas.

---

## 🔁 2. Flujo de Trabajo: Spec-Driven Development (SDD)

El proyecto sigue rigurosamente el flujo SDD para cualquier funcionalidad o cambio:

**Constitución → Spec (EARS) → Clarificación (QA) → Plan → Tareas (atómicas) → Implementación (tests primero) → Validación (RF por RF) → Cambio (spec primero, luego código)**

1. **Constitución**: Principios innegociables en [`docs/constitution.md`](./docs/constitution.md). Nunca se modifican sin solicitud explícita del usuario.
2. **Especificación**: Cada feature nueva se gestiona en `specs/00X-[nombre]/spec.md` con requisitos funcionales numerados (`RF-1`, `RF-2`...) en notación EARS.
3. **Memoria de Sesión Persistente**:
   - `overview/session.md`: Estado actual, qué se logró, próximo paso (ventana deslizante activa).
   - `overview/tasks.md`: Tareas activas, estado y bloqueos (ventana deslizante activa).
   - `overview/archive/`: Historial archivado (`session-history.md`, `tasks-history.md`).
   - `overview/architecture.md`: Diagrama vivo de arquitectura y decisiones técnicas.
   - `overview/learning.md`: Propuestas de reglas para revisión del usuario.

### 🤖 2.1. Arquitectura de Orquestación Multiagente (Spec 023)
En este repositorio, el agente principal opera como un **Orquestador Central (Master)** (regulado por `.agents/rules/orchestrator.md`) que asume la **Skill de Requisitos** y delega fases operativas en **Subagentes Especialistas** en `.agents/agents/`:
1. **Arquitecto de Requisitos** (Skill `spec-generator` en `.agents/skills/`): Asumido directamente por el Orquestador en el chat principal para entrevista interactiva EARS, redacción de specs, planes y tareas atómicas.
2. **Builder Frontend** (Subagente `builder-frontend`): HTML5 semántico, CSS Vanilla con paleta oficial (`#EC5E86`, `#1E94A8`), módulos ESM en `panel/js/`, mobile-first y accesibilidad WCAG 2.1 AA.
3. **Builder Backend** (Subagente `builder-backend`): Express 5, Prisma ORM (Supabase), Zod + LFPDPPP, `AES-256-GCM` + Blind Index `HMAC-SHA256` y TDD en `backend/scripts/`.
4. **Auditor de Calidad** (Subagente `auditor-calidad`): Modo estricto de solo lectura, 5 dimensiones técnicas y trazabilidad SDD RF por RF.
5. **DevOps y Release** (Subagente `devops`): Compuertas de pre-vuelo (`test:syntax`, `test:imports`, `lint`, `test`), CSP segmentada en `_headers`, protocolo Zero Data Loss (§6.11) y despliegues a Cloudflare Pages y Render.
6. **Tester E2E Visual** (Subagente nativo `browser_subagent`): Navegación autónoma en navegador headless.

El flujo cuenta con compuertas automáticas fail-fast en `.agents/hooks.json` (`scripts/hooks/quickCheck.js`) que validan sintaxis ESM tras editar archivos sin interferir en la fluidez del desarrollo.

---

## 🛠️ 3. Stack Tecnológico y Arquitectura

### 🌐 Frontend Público (Multipágina Estática)
- **Tecnologías**: HTML5 semántico, CSS3 Vanilla, JavaScript Vanilla (sin frameworks ni build steps).
- **Alojamiento**: Cloudflare Pages (`psicolau.com`) con cabeceras de seguridad CSP/HSTS en `_headers`.
- **Estructura**: `index.html`, `sobre-mi.html`, `areas-de-atencion.html`, `experiencia.html`, `libros.html`, `preguntas-frecuentes.html`, `terapias-grupales.html`, `testimonios.html`, `contacto.html`, `privacidad.html`.

### 🩺 Panel Administrativo & Suite Clínica (`/panel`)
- **Tecnologías**: HTML5, CSS3, JavaScript modularizado en `panel/js/`:
  - `config.js`: Configuración dinámica de API (local `localhost:3001` vs producción `api.psicolau.com`) y soporte LAN para móviles.
  - `audio.js`: Notificaciones acústicas y retroalimentación armónica con Web Audio API.
  - `whatsapp.js`: Integración de mensajes preformateados para `wa.me` con prefijos internacionales (+20 países).
  - `pagos.js`: Auditoría de pagos en 1 clic y reporte contable mensual con KPIs y exportación (WhatsApp, CSV UTF-8 BOM, Impresión/PDF).
  - `agenda.js`: Matriz semanal interactiva (7:00 a.m. - 12:00 a.m.), citas recurrentes (2 a 12 sesiones), autocompletado y paleta de 24 colores + gotero.
  - `expedientes.js`: Suite de expedientes médicos cifrados, historial cronológico interactivo, buscador y edición in-place (97vh).
  - `app.js`: Inicialización, buscador global a pantalla completa y orquestación de vistas.

### ⚙️ Backend & Base de Datos (`/backend`)
- **Tecnologías**: Node.js, Express, Prisma ORM, CORS, Helmet, dotenv, jsonwebtoken, bcrypt, Resend API / Nodemailer, Zod.
- **Base de Datos**: PostgreSQL en Supabase (`DATABASE_URL`), con proyectos completamente separados para Desarrollo y Producción.
- **Cifrado Clínico**: `AES-256-GCM` simétrico a nivel de aplicación (`backend/src/utils/crypto.js`) con `ENCRYPTION_KEY` de 256 bits y tag de autenticación. Datos sensibles nunca tocan la base de datos en texto plano.
- **Modelos Prisma** (`backend/prisma/schema.prisma`):
  - `Usuario`: Credenciales administrativas con hash bcrypt.
  - `Paciente`: Directorio de pacientes (nombre, email, teléfono, tarifaDefecto, enlaceZoom, notas).
  - `Cita`: Citas programadas y recurrentes (`fechaHora`, `estado_cita`, `estado_pago`, `categoria`, `color`, `monto`, `esGrupal`).
  - `Expediente`: Notas de sesiones con 8 campos clínicos cifrados en AES-256-GCM.

---

## 🎨 4. Identidad Visual y Paleta Oficial
- **Rosa/Coral Marca**: `#EC5E86` — Títulos, identidad institucional y acentos cálidos.
- **Turquesa Acción**: `#1E94A8` (calibrado WCAG 2.1 AA) / `#3EB8CC` — Botones de acción, enlaces activos y foco.
- **Gris Cálido Texto**: `#8C8C8C` / `#4A4A4A` — Texto de lectura (evitar negro puro para reducir fatiga visual).
- **Fondo General**: `#FDFBF9` — Tono marfil suave y cálido.
- **Tipografía**: Sans-serif moderna, legible y accesible (Google Fonts: Outfit / Inter).

> **Prioridad innegociable de la paleta oficial sobre contrastes automáticos**: La identidad visual oficial de Laura (rosa `#EC5E86`, turquesa `#1E94A8`) debe preservarse intacta y prevalecer sobre sugerencias de contraste algorítmicas (Lighthouse/WCAG) que oscurezcan o apaguen los colores del logotipo y alteren la calidez de marca.

---

## 💻 5. Comandos de Desarrollo

- **Iniciar Todo (Frontend + Backend)**: Doble clic en `scripts/iniciar.bat` en Windows, o ejecutar `node scripts/dev.js` (levanta ambos servidores en puertos 5500 y 3001 y abre el panel en el navegador).
- **Frontend local**: Servidor estático en la raíz (ej. `npm start`, Live Server en `http://127.0.0.1:5500` o `npx serve -l 5500`).
- **Backend local**: `cd backend && npm install && npm run dev` (o `npm start`, puerto `3001`).
- **Generar cliente Prisma**: `cd backend && npx prisma generate`.
- **Sincronizar esquema DB Dev**: `cd backend && npx prisma db push`.
- **Crear/actualizar usuario admin real**: `node backend/scripts/seedUser.js <email> <password>`.
- **Validar sintaxis e imports ESM del panel**: `npm run test:syntax` y `npm run test:imports`.
- **Ejecutar linter backend**: `npm run lint` (o `cd backend && npm run lint`).
- **Ejecutar tests automatizados**: `cd backend && npm test` (o `node scripts/runTests.js` que orquesta la suite con `--test-concurrency=1`).

---

## 🔐 6. Reglas Innegociables de Seguridad y Despliegue
1. **Cifrado de datos sensibles**: Todo dato clínico de expedientes se cifra/descifra exclusivamente en backend con AES-256-GCM.
2. **Separación Dev / Producción**: Nunca ejecutar pruebas, scripts de seed o migraciones contra la base de datos de producción de Supabase.
3. **Autenticación real**: Sin bypasses ni usuarios por defecto (`admin/admin`). Tokens JWT de 8h con `JWT_SECRET` criptográfico.
4. **CORS explícito**: Lista blanca estricta (`psicolau.com`, `www.psicolau.com`, `api.psicolau.com` y `FRONTEND_URL` local). Sin `*` en producción.
5. **Protección de Secretos**: `.env` completamente blindado en `.gitignore`. Nunca registrar credenciales ni datos clínicos en Git.
6. **No push prematuro**: No ejecutar `git push` a `origin/main` sin verificación y aprobación explícita del usuario tras probar en local.
7. **Aislamiento explícito de CSP en Cloudflare Pages**: En `_headers`, nunca aplicar directivas restrictivas de `Content-Security-Policy` bajo el comodín global `/*` si existen subdirectorios con requerimientos interactivos (como `/panel`). Dado que los navegadores aplican la intersección más restrictiva de cabeceras, la CSP pública y la CSP del panel deben definirse explícitamente en bloques de ruta separados para evitar romper la funcionalidad clínica.
8. **Validación Semántica Estricta (Defensa en Profundidad)**: Todo campo de entrada público o administrativo debe contar con validación por lista blanca (ej. regex Unicode para nombres, validación estricta de dominios).
9. **Descifrado Transparente y Búsqueda Ciega**: El backend siempre se encarga de descifrar la PII antes de enviarla al cliente autorizado. Las búsquedas en base de datos sobre PII cifrada deben utilizar índices ciegos (Blind Indexing) como `emailHash` vía HMAC-SHA256.
10. **Carga Dinámica Asíncrona Obligatoria en Modales Desacoplados**: Cuando se extraigan modales HTML a partials independientes (lazy loading vía fetch), toda función global, helper o manejador de eventos que interactúe con el modal debe asegurar su existencia en el DOM mediante el helper asíncrono (`await asegurarModal(...)`) y jamás asumir la presencia estática del elemento en el HTML base. Asimismo, queda prohibido duplicar funciones de apertura o gestión de modales en scripts auxiliares (ej. `app.js`) que sobreescriban módulos ESM con salidas sincrónicas prematuras (`if (!modal) return;`).
11. **Protocolo Seguro de Migración en Base de Datos de Producción (Zero Data Loss)**: Toda modificación estructural de esquema (DDL) o migración de datos en la base de datos de producción de Supabase debe seguir obligatoriamente el protocolo de 4 fases antes del despliegue de código:
    1. *Respaldo preventivo*: Exportación física de seguridad (CSV o SQL dump) de todas las tablas descargada en local antes de iniciar.
    2. *DDL pre-despliegue en SQL Editor*: Aplicación manual de cambios estructurales no destructivos (ej. añadir columnas con soporte `NULL` o eliminar constraints antiguos) antes de compilar o arrancar el backend en producción.
    3. *Simulación `--dry-run`*: Todo script de migración de datos debe contar con un modo `--dry-run` de solo lectura que reporte con precisión los registros afectados antes de mutar la base de datos.
    4. *Transacción Atómica (`prisma.$transaction`)*: Las mutaciones deben ejecutarse en un bloque transaccional ACID con verificación post-migración que certifique la integridad de los datos.
12. **Validación Semántica Obligatoria de Consentimiento Informado en Formularios Web**: Todo formulario que capture datos de contacto, solicitud de cita o consulta psicológica debe validar la aceptación expresa del Aviso de Privacidad (`privacyCheck: true`) con defensa en profundidad (en el DOM del cliente mediante atributo `required` y en el esquema del servidor con `z.literal(true)`), rechazando con HTTP 400 cualquier solicitud sin consentimiento antes de persistir o remitir información, garantizando certeza y trazabilidad jurídica bajo la LFPDPPP.
13. **Sanitización Estricta de Errores por Diseño (Secure by Default / OWASP CWE-209)**: Ninguna respuesta HTTP de error (500/503) del backend debe incluir la propiedad `stack`, consultas SQL, nombres de esquemas ni rutas locales de archivos bajo ninguna circunstancia, independientemente del valor de `NODE_ENV`. Las trazas completas pertenecen exclusivamente a `logger.error` para auditoría interna. En frontend, todo mensaje de error debe sanitizarse antes de insertarse en el DOM mediante `sanitizarMensajeError` con inyección segura (`textContent`), sustituyendo fugas técnicas por mensajes institucionales empáticos.
14. **Desacoplamiento de Liveness Probe y Database Keep-Alive Probe**: En arquitecturas con bases de datos en la nube sujetas a suspensión por inactividad (ej. Supabase Free Tier) y monitores externos (UptimeRobot), se debe desacoplar siempre `GET /api/health` (liveness probe ultraligero e incondicional en memoria, para que runners de pruebas y despliegues no fallen si la BD está temporalmente inalcanzable) de `GET /api/health/db` (readiness & keep-alive con `await prisma.$queryRaw\`SELECT 1\`` para reactivar el contador de inactividad 24/7 y generar alertas reales inmediatas ante caídas de datos).
15. **Prohibición de Interpolar Datos de Usuario en Manejadores Inline (`onclick` / `on*=`)**: Dado que el parser HTML decodifica entidades (`&#039;` → `'`) antes de entregar el código al motor JavaScript, escapar HTML dentro de `onclick="fn('${...}')"` no evita ruptura de comillas ni XSS. Toda cadena de usuario en eventos del DOM debe pasarse mediante atributos `data-*` escapados (`data-nombre="${escapeHtmlText(...)}"`) leídos vía `dataset` bajo delegación centralizada de eventos (`addEventListener`) y CSP estricto sin `'unsafe-inline'`, coaccionando IDs numéricos con `Number(...)`.


---

## ✅ 7. Verificación Obligatoria al Terminar Cualquier Tarea

Ningún cambio o tarea se da por terminado sin comprobar:
1. **No-regresión en la suite clínica**: La agenda semanal, login, creación de citas, visualización de expedientes y cálculo de pagos continúan funcionando al 100%.
2. **Cumplimiento de la Constitución**: Verificar cifrado, autenticación JWT, CORS y aislamiento dev/prod.
3. **Verificación de la Spec**: Cada Requisito Funcional (`RF-x`) de la spec activa cuenta con su prueba (script o verificación guiada) superada.
4. **Validación de tests backend**: Ejecutar la suite unificada con `npm test` dentro de `backend/`.
5. **Revisión de no-exposición de secretos**: Ningún secreto, token o variable sensible queda expuesta en código ni commits.
6. **Limpieza obligatoria en scripts de test**: Todo script de prueba o verificación en `backend/scripts/` que inserte registros temporales en base de datos debe incluir un bloque `finally` con limpieza automática (`delete`) o ejecutarse en transacción revertida para evitar registros huérfanos o duplicados en el entorno de desarrollo que confundan el directorio clínico.
7. **Ejecución secuencial determinista (`--test-concurrency=1`)**: Al ejecutar pruebas automatizadas contra la base de datos de desarrollo, debe mantenerse la ejecución secuencial (`--test-concurrency=1` en `runTests.js`) para prevenir condiciones de carrera, falsos positivos por colisiones de datos y bloqueos en contadores globales.
8. **Pruebas Adversarias Obligatorias**: La suite de pruebas de integración debe incluir pruebas adversarias negativas que simulen ataques (XSS, inyección CSV, payloads DAST) y aseguren que el servidor los bloquea con HTTP 400 sin alterar la base de datos.

---

## ⚡ 8. Eficiencia de Contexto y Gestión de Tokens (Spec 023)

1. **Memoria Activa Deslizante**: `overview/session.md` y `overview/tasks.md` mantienen únicamente las últimas 4-5 specs activas. Toda la historia previa vive en `overview/archive/session-history.md` y `overview/archive/tasks-history.md` para evitar lecturas masivas en `$boot`.
2. **Lecturas Acotadas**: En archivos mayores a 100 líneas, usar rangos precisos (`StartLine`/`EndLine`) al invocar `view_file` / `read_file` en lugar de volcar archivos completos al contexto.
3. **Ciclo de Vida de Conversaciones**: Tras cerrar una spec mayor y validar sus criterios, se recomienda abrir un chat limpio (`$boot`) para reiniciar la ventana de tokens sin arrastrar el historial de herramientas y comandos pasados.