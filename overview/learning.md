# Aprendizajes / propuestas de regla

Cuando el agente nota un patrón que debería volverse regla fija
(en GEMINI.md, AGENTS.md o la constitución) pero no está autorizado a
aplicarlo solo, lo anota aquí para que tú decidas si lo promueves.

## Propuestas pendientes

*Ninguna por el momento.*

## Reglas promovidas y aplicadas

- [x] **Desacoplamiento de Liveness Probe y Database Keep-Alive Probe**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.14). En arquitecturas con bases de datos en la nube sujetas a suspensión por inactividad (ej. Supabase Free Tier) y monitores externos (UptimeRobot), se debe desacoplar siempre `GET /api/health` (liveness probe ultraligero e incondicional en memoria) de `GET /api/health/db` (readiness & keep-alive con `await prisma.$queryRaw\`SELECT 1\`` para reactivar el contador de inactividad 24/7 y generar alertas reales ante caídas de datos). — [Aprobado y promovido: 2026-12-02]

- [x] **Sanitización Estricta de Errores por Diseño (Secure by Default / OWASP CWE-209)**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.13). Ninguna respuesta HTTP de error (500/503) del backend debe incluir `stack`, consultas SQL, nombres de esquemas ni rutas locales independientemente de `NODE_ENV`. En frontend, todo error se sanitiza con `sanitizarMensajeError` e inyección segura (`textContent`). — [Aprobado y promovido: 2026-12-02]

- [x] **Validación Semántica Obligatoria de Consentimiento Informado en Formularios Web**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.12). Todo formulario que capture datos de contacto, solicitud de cita o consulta psicológica debe validar la aceptación expresa del Aviso de Privacidad (`privacyCheck: true`) con defensa en profundidad (en el DOM del cliente mediante atributo `required` y en el esquema del servidor con `z.literal(true)`), rechazando con HTTP 400 cualquier solicitud sin consentimiento antes de persistir o remitir información, garantizando certeza y trazabilidad jurídica bajo la LFPDPPP. — [Aprobado y promovido: 2026-09-13]

- [x] **Protocolo Seguro de Migración en Base de Datos de Producción (Zero Data Loss)**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.11). Toda modificación estructural de esquema o migración en producción requiere respaldo preventivo local, DDL previo no destructivo en SQL Editor, simulación `--dry-run` y mutación atómica en `prisma.$transaction`. — [Aprobado y promovido: 2026-09-11]
- [x] **Carga Dinámica Asíncrona Obligatoria en Modales Desacoplados**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.10). Toda interacción con modales desacoplados debe asegurar su inyección en el DOM mediante `await asegurarModal(...)` y evitar sobreescrituras sincrónicas en scripts auxiliares (`if (!modal) return;`). — [Aprobado y promovido: 2026-09-11]
- [x] **Validación Semántica Estricta y Pruebas Adversarias Obligatorias (Defensa en Profundidad)**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.8 y §7.8). Todo campo de entrada se valida por lista blanca y la suite de pruebas incluye ataques adversarios (XSS/DAST). — [Aprobado y promovido: 2026-09-11]
- [x] **Descifrado Transparente en Controladores y Búsqueda Ciega de PII**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.9). Backend siempre descifra la PII; búsquedas en DB cifrada se hacen vía Blind Indexing (`emailHash`). — [Aprobado y promovido: 2026-09-11]
- [x] **Aislamiento explícito de CSP en Cloudflare Pages para suites privadas**: Promovida a [`AGENTS.md`](../AGENTS.md) (§6.7). En proyectos de Cloudflare Pages, nunca declarar directivas restrictivas de `Content-Security-Policy` bajo el comodín global `/*` si existen subdirectorios con requerimientos interactivos (como `/panel`). Dado que los navegadores aplican la intersección más restrictiva de cabeceras, la CSP pública y la CSP del panel deben definirse explícitamente en bloques de ruta separados. — [Aprobado y promovido: 2026-09-11]
- [x] **Ejecución secuencial determinista en suites de integración contra base de datos (`--test-concurrency=1`)**: Promovida a [`AGENTS.md`](../AGENTS.md) (§5 y §7.7). Al ejecutar pruebas automatizadas contra la base de datos de desarrollo, debe mantenerse la ejecución secuencial (`--test-concurrency=1` en `runTests.js`) para prevenir condiciones de carrera, falsos positivos por colisiones de datos y bloqueos en contadores globales. — [Aprobado y promovido: 2026-09-11]
- [x] **Limpieza obligatoria en scripts de test**: Promovida a [`AGENTS.md`](../AGENTS.md) (§7.6). Todo script en `backend/scripts/` debe contar con limpieza automática de registros de prueba en bloque `finally` para mantener limpio el entorno de desarrollo y evitar pacientes huérfanos. — [Aprobado y promovido: 2026-09-04]
- [x] **Prohibición de timers en bucle (`schedule`) durante comandos CLI**: Promovida a [`GEMINI.md`](../GEMINI.md) (Reglas fijas). Prohibido encadenar temporizadores de sondeo `schedule` en comandos de desarrollo o auditoría que emitan notificaciones reactivas. — [Aprobado y promovido: 2026-09-04]
- [x] **Prioridad innegociable de la paleta oficial de marca sobre contrastes automáticos**: Promovida a [`AGENTS.md`](../AGENTS.md) (§4) y [`GEMINI.md`](../GEMINI.md) (Reglas fijas). La identidad visual institucional de Laura (rosa `#EC5E86`, turquesa `#1E94A8`) debe preservarse intacta frente a sugerencias algorítmicas de contraste. — [Aprobado y promovido: 2026-09-04]
