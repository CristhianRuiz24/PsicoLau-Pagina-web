/**
 * backend/scripts/testModularidadSpec031.js
 *
 * Suite automatizada de guardia estructural y paridad modular para Spec 031 (RF-6):
 * "Descomposición Modular de Archivos > 450 Líneas".
 *
 * Cobertura verificada (100% determinista en memoria / análisis estático y dinámico):
 *  1. Techo estricto <= 450 líneas en todos los .js/.mjs bajo panel/js/, js/ y backend/src/,
 *     y cumplimiento de presupuestos específicos para los 6 antiguos monolitos y submódulos.
 *  2. Detección DFS de 0 ciclos en el grafo dirigido de dependencias ESM de panel/js/,
 *     más validación DAG de las capas extraídas en RF-1 y RF-2.
 *  3. Paridad de exportaciones públicas en las 6 fachadas (ESM dinámico + CommonJS require).
 *  4. Invariantes CSP, XSS, UX, §6.10 y ejecución clásica de app.js en node:vm.
 *  5. Sincronización uniforme de cache-busting ?v=1.06 en los imports ESM y vistas del panel.
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT_DIR = path.resolve(__dirname, '../..');
const PANEL_JS_DIR = path.join(ROOT_DIR, 'panel', 'js');

const TARGET_SOURCE_DIRS = [
  path.join(ROOT_DIR, 'panel', 'js'),
  path.join(ROOT_DIR, 'js'),
  path.join(ROOT_DIR, 'backend', 'src')
];

const SPEC031_ARCHIVOS = [
  'panel/js/agenda/actions/citaState.js',
  'panel/js/agenda/actions/citaToggleActions.js',
  'panel/js/agenda/actions/citaModalActions.js',
  'panel/js/expedientes/ui/detalleSesion.js',
  'panel/js/expedientes/ui/detalleExport.js',
  'panel/js/expedientes/ui/detalleEdicion.js',
  'panel/js/app.js',
  'panel/js/agenda/ui/passwordModal.js',
  'panel/js/agenda/index.js',
  'backend/src/controllers/agendaController.js',
  'backend/src/controllers/agendaEdicionController.js',
  'backend/src/controllers/expedienteController.js',
  'backend/src/controllers/directorioPacientesController.js',
  'backend/src/services/emailService.js',
  'backend/src/services/emailTemplates.js'
];

const PRESUPUESTOS_SPEC031 = [
  { file: 'panel/js/agenda/actions/citaState.js', max: 350, req: 'RF-1' },
  { file: 'panel/js/agenda/actions/citaToggleActions.js', max: 350, req: 'RF-1' },
  { file: 'panel/js/agenda/actions/citaModalActions.js', max: 350, req: 'RF-1' },
  { file: 'panel/js/expedientes/ui/detalleSesion.js', max: 350, req: 'RF-2' },
  { file: 'panel/js/expedientes/ui/detalleExport.js', max: 350, req: 'RF-2' },
  { file: 'panel/js/expedientes/ui/detalleEdicion.js', max: 350, req: 'RF-2' },
  { file: 'panel/js/app.js', max: 350, req: 'RF-3' },
  { file: 'panel/js/agenda/ui/passwordModal.js', max: 200, req: 'RF-3' },
  { file: 'panel/js/agenda/index.js', max: 350, req: 'RF-3' },
  { file: 'backend/src/controllers/agendaController.js', max: 360, req: 'RF-4' },
  { file: 'backend/src/controllers/agendaEdicionController.js', max: 360, req: 'RF-4' },
  { file: 'backend/src/controllers/expedienteController.js', max: 350, req: 'RF-5' },
  { file: 'backend/src/controllers/directorioPacientesController.js', max: 350, req: 'RF-5' },
  { file: 'backend/src/services/emailService.js', max: 280, req: 'RF-5' },
  { file: 'backend/src/services/emailTemplates.js', max: 300, req: 'RF-5' }
];

function rel(absPath) {
  return path.relative(ROOT_DIR, absPath).replace(/\\/g, '/');
}

function leer(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function contarLineas(contenido) {
  if (!contenido) return 0;
  return contenido.replace(/\r?\n$/, '').split(/\r?\n/).length;
}

function walkJsFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walkJsFiles(path.join(dir, entry.name), acc);
    } else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.mjs'))) {
      acc.push(path.join(dir, entry.name));
    }
  }
  return acc.sort();
}

function stripJsComments(code) {
  const noBlock = code.replace(/\/\*[\s\S]*?\*\//g, (m) => '\n'.repeat((m.match(/\n/g) || []).length));
  return noBlock.replace(/\/\/[^\r\n]*/g, '');
}

function extraerDependenciasRelativasEsm(fileAbsPath, content) {
  const clean = stripJsComments(content);
  const deps = [];
  const patterns = [
    /\bimport\s+(?:(?!\b(?:import|export)\b)[\s\S])*?\s+from\s+['"]([^'"]+)['"]/g,
    /\bexport\s+(?:(?!\b(?:import|export)\b)[\s\S])*?\s+from\s+['"]([^'"]+)['"]/g,
    /\bimport\s+['"]([^'"]+)['"]/g
  ];

  for (const re of patterns) {
    let match;
    while ((match = re.exec(clean)) !== null) {
      const spec = match[1].trim();
      if (!spec.startsWith('.')) continue;
      const cleanSpec = spec.split('?')[0].split('#')[0];
      const targetAbs = path.resolve(path.dirname(fileAbsPath), cleanSpec);
      deps.push({ raw: spec, targetRel: rel(targetAbs), targetAbs });
    }
  }

  return deps;
}

function detectarCiclosDfs(grafo) {
  // Estados: 0 = no visitado, 1 = en pila activa (GRAY), 2 = completado (BLACK)
  const estado = new Map();
  const pila = [];
  const ciclos = [];

  function visitar(nodo) {
    estado.set(nodo, 1);
    pila.push(nodo);

    const vecinos = grafo.get(nodo) || [];
    for (const vecino of vecinos) {
      const st = estado.get(vecino) || 0;
      if (st === 1) {
        const idx = pila.indexOf(vecino);
        ciclos.push([...pila.slice(idx), vecino]);
      } else if (st === 0) {
        visitar(vecino);
      }
    }

    pila.pop();
    estado.set(nodo, 2);
  }

  for (const nodo of grafo.keys()) {
    if ((estado.get(nodo) || 0) === 0) {
      visitar(nodo);
    }
  }

  return ciclos;
}

describe('Suite Estructural Spec 031 — Modularización <= 450 Líneas, DAG y Paridad', () => {
  // --------------------------------------------------------------------------
  // 1. Techo estricto de <= 450 líneas y presupuestos Spec 031
  // --------------------------------------------------------------------------
  test('RF-6 (1/6): Ningún .js/.mjs en panel/js/, js/ ni backend/src/ supera 450 líneas', () => {
    const archivos = TARGET_SOURCE_DIRS.flatMap((dir) => walkJsFiles(dir));
    assert.ok(archivos.length >= 60, `Se esperaban >= 60 archivos fuente, hallados ${archivos.length}`);

    const excedidos = [];
    let maxLineas = 0;
    let archivoMasLargo = '';

    for (const absPath of archivos) {
      const rutaRel = rel(absPath);
      const lineas = contarLineas(fs.readFileSync(absPath, 'utf8'));
      if (lineas > maxLineas) {
        maxLineas = lineas;
        archivoMasLargo = rutaRel;
      }
      if (lineas > 450) {
        excedidos.push({ archivo: rutaRel, lineas });
      }
    }

    assert.deepEqual(
      excedidos,
      [],
      `Archivos que superan el límite de 450 líneas: ${JSON.stringify(excedidos)}`
    );
    assert.ok(
      maxLineas <= 450,
      `El máximo global (${archivoMasLargo}: ${maxLineas} L) debe ser <= 450`
    );
  });

  test('RF-1..RF-5 (2/6): Los 6 antiguos monolitos y sus submódulos cumplen los presupuestos de líneas de Spec 031', () => {
    const fueraDePresupuesto = [];

    for (const { file, max, req } of PRESUPUESTOS_SPEC031) {
      assert.ok(fs.existsSync(path.join(ROOT_DIR, file)), `Falta el archivo esperado (${req}): ${file}`);
      const lineas = contarLineas(leer(file));
      if (lineas > max) {
        fueraDePresupuesto.push({ req, file, lineas, max });
      }
    }

    assert.deepEqual(
      fueraDePresupuesto,
      [],
      `Archivos Spec 031 fuera de presupuesto: ${JSON.stringify(fueraDePresupuesto)}`
    );
  });

  // --------------------------------------------------------------------------
  // 2. Detección DFS de 0 ciclos de importación ESM en panel/js/
  // --------------------------------------------------------------------------
  test('RF-6 (3/6): Grafo ESM de panel/js/ es un DAG con 0 ciclos de importación (DFS completo)', () => {
    // Auto-verificación no trivial del algoritmo DFS sobre grafos sintéticos
    const grafoCiclico = new Map([
      ['a.js', ['b.js']],
      ['b.js', ['c.js']],
      ['c.js', ['a.js']]
    ]);
    const ciclosPrueba = detectarCiclosDfs(grafoCiclico);
    assert.equal(ciclosPrueba.length, 1, 'El detector DFS debe capturar ciclos sintéticos');
    assert.deepEqual(ciclosPrueba[0], ['a.js', 'b.js', 'c.js', 'a.js']);

    const grafoDag = new Map([
      ['a.js', ['b.js', 'c.js']],
      ['b.js', ['d.js']],
      ['c.js', ['d.js']],
      ['d.js', []]
    ]);
    assert.deepEqual(detectarCiclosDfs(grafoDag), [], 'El detector DFS debe aprobar grafos acíclicos');

    // Grafo real de panel/js/
    const panelFiles = walkJsFiles(PANEL_JS_DIR);
    assert.ok(panelFiles.length >= 40, `Se esperaban >= 40 módulos en panel/js/, hallados ${panelFiles.length}`);

    const grafoReal = new Map();
    const dependenciasRotas = [];

    for (const absPath of panelFiles) {
      const nodo = rel(absPath);
      const deps = extraerDependenciasRelativasEsm(absPath, fs.readFileSync(absPath, 'utf8'));
      const vecinosUnicos = new Set();

      for (const dep of deps) {
        if (!fs.existsSync(dep.targetAbs)) {
          dependenciasRotas.push({ desde: nodo, raw: dep.raw, hacia: dep.targetRel });
        } else {
          vecinosUnicos.add(dep.targetRel);
        }
      }

      grafoReal.set(nodo, [...vecinosUnicos]);
    }

    assert.deepEqual(
      dependenciasRotas,
      [],
      `Importaciones relativas rotas en panel/js/: ${JSON.stringify(dependenciasRotas)}`
    );

    const ciclosReales = detectarCiclosDfs(grafoReal);
    assert.deepEqual(
      ciclosReales,
      [],
      `Se detectaron ciclos de importación ESM en panel/js/: ${JSON.stringify(ciclosReales)}`
    );

    // Regla DAG específica de Spec 031: ningún submódulo hijo importa a su fachada padre
    const depsToggle = grafoReal.get('panel/js/agenda/actions/citaToggleActions.js') || [];
    const depsModal = grafoReal.get('panel/js/agenda/actions/citaModalActions.js') || [];
    const depsExport = grafoReal.get('panel/js/expedientes/ui/detalleExport.js') || [];
    const depsEdicion = grafoReal.get('panel/js/expedientes/ui/detalleEdicion.js') || [];

    assert.equal(depsToggle.includes('panel/js/agenda/actions/citaState.js'), false);
    assert.equal(depsToggle.includes('panel/js/agenda/actions/citaModalActions.js'), false);
    assert.equal(depsModal.includes('panel/js/agenda/actions/citaState.js'), false);
    assert.equal(depsExport.includes('panel/js/expedientes/ui/detalleSesion.js'), false);
    assert.equal(depsEdicion.includes('panel/js/expedientes/ui/detalleSesion.js'), false);
  });

  // --------------------------------------------------------------------------
  // 3. Paridad de exportaciones públicas en las 6 fachadas (ESM + CommonJS)
  // --------------------------------------------------------------------------
  test('RF-1..RF-3 (4/6): Paridad completa de exportaciones ESM en fachadas frontend', async () => {
    const citaStateUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/actions/citaState.js')).href;
    const citaToggleUrl = `${pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/actions/citaToggleActions.js')).href}?v=1.06`;
    const citaModalUrl = `${pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/actions/citaModalActions.js')).href}?v=1.06`;

    const citaStateMod = await import(citaStateUrl);
    const citaToggleMod = await import(citaToggleUrl);
    const citaModalMod = await import(citaModalUrl);

    const exportsCitaStateEsperados = [
      'cancelacionesPendientes',
      'getCancelacionesPendientes',
      'abrirZoomSesion',
      'toggleCompletarCita',
      'toggleCancelarCita',
      'toggleReactivarCita',
      'agendarEnCelda',
      'editarCita',
      'revisarCitaCancelada',
      'reactivarCita',
      'detectarCitasFuturasEnMemoria',
      'pedirAlcanceSerie',
      'eliminarCita',
      'eliminarDefinitivamente'
    ];
    assert.deepEqual(Object.keys(citaStateMod).sort(), [...exportsCitaStateEsperados].sort());
    assert.equal(citaStateMod.cancelacionesPendientes, citaToggleMod.cancelacionesPendientes);
    assert.equal(citaStateMod.getCancelacionesPendientes, citaToggleMod.getCancelacionesPendientes);
    assert.equal(citaStateMod.toggleCompletarCita, citaToggleMod.toggleCompletarCita);
    assert.equal(citaStateMod.toggleCancelarCita, citaToggleMod.toggleCancelarCita);
    assert.equal(citaStateMod.toggleReactivarCita, citaToggleMod.toggleReactivarCita);
    assert.equal(citaStateMod.reactivarCita, citaToggleMod.reactivarCita);
    assert.equal(citaStateMod.agendarEnCelda, citaModalMod.agendarEnCelda);

    const detalleSesionUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/expedientes/ui/detalleSesion.js')).href;
    const detalleExportUrl = `${pathToFileURL(path.join(ROOT_DIR, 'panel/js/expedientes/ui/detalleExport.js')).href}?v=1.06`;
    const detalleEdicionUrl = `${pathToFileURL(path.join(ROOT_DIR, 'panel/js/expedientes/ui/detalleEdicion.js')).href}?v=1.06`;

    const detalleSesionMod = await import(detalleSesionUrl);
    const detalleExportMod = await import(detalleExportUrl);
    const detalleEdicionMod = await import(detalleEdicionUrl);

    const exportsDetalleSesionEsperados = [
      'abrirDetalleSesion',
      'actualizarBotonesBarraDetalle',
      'generarHtmlNotaIndividualImprimible',
      'editarNotaDesdeDetalle',
      'guardarEdicionInSituDetalle',
      'cancelarEdicionInSituDetalle',
      'cerrarDetalleSesion',
      'toggleAgrandarDetalleSesion',
      'abrirVentanaImpresion',
      'imprimirNotaIndividual',
      'imprimirNotaActualDetalle',
      'descargarNotaIndividualTxt',
      'descargarNotaActualTxt'
    ];
    assert.deepEqual(Object.keys(detalleSesionMod).sort(), [...exportsDetalleSesionEsperados].sort());
    assert.equal(detalleSesionMod.actualizarBotonesBarraDetalle, detalleEdicionMod.actualizarBotonesBarraDetalle);
    assert.equal(detalleSesionMod.generarHtmlNotaIndividualImprimible, detalleExportMod.generarHtmlNotaIndividualImprimible);
    assert.equal(typeof detalleExportMod.construirContenidoNotaTxt, 'function');
    assert.equal(typeof detalleExportMod.construirNombreArchivoNotaTxt, 'function');
    assert.equal(typeof detalleEdicionMod.editarNotaDesdeDetalle, 'function');
    assert.equal(typeof detalleEdicionMod.guardarEdicionInSituDetalle, 'function');
    assert.equal(typeof detalleEdicionMod.cancelarEdicionInSituDetalle, 'function');

    const passwordModalUrl = `${pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/ui/passwordModal.js')).href}?v=1.06`;
    const agendaIndexUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/index.js')).href;

    const passwordModalMod = await import(passwordModalUrl);
    const agendaIndexMod = await import(agendaIndexUrl);

    const exportsPasswordEsperados = [
      'abrirModalCambiarPassword',
      'cerrarModalCambiarPassword',
      'toggleVerPassword',
      'guardarCambioPassword'
    ];
    assert.deepEqual(Object.keys(passwordModalMod).sort(), [...exportsPasswordEsperados].sort());

    for (const key of exportsPasswordEsperados) {
      assert.equal(typeof passwordModalMod[key], 'function');
      assert.equal(
        agendaIndexMod[key],
        passwordModalMod[key],
        `agenda/index.js debe re-exportar la misma referencia de ${key} desde passwordModal.js`
      );
    }

    for (const exportAgendaCore of ['abrirModal', 'editarCita', 'eliminarCita', 'logout', 'renderEasyTable']) {
      assert.equal(typeof agendaIndexMod[exportAgendaCore], 'function');
    }
  });

  test('RF-4 & RF-5 (5/6): Paridad completa de exportaciones CommonJS e identidad en fachadas backend', () => {
    const agendaController = require('../src/controllers/agendaController');
    const agendaEdicionController = require('../src/controllers/agendaEdicionController');
    const expedienteController = require('../src/controllers/expedienteController');
    const directorioPacientesController = require('../src/controllers/directorioPacientesController');
    const emailService = require('../src/services/emailService');
    const emailTemplates = require('../src/services/emailTemplates');

    assert.deepEqual(
      Object.keys(agendaController).sort(),
      [
        'obtenerCitas',
        'actualizarEstadoCita',
        'actualizarEstadoPago',
        'crearCita',
        'editarCita',
        'actualizarMontoCita',
        'cancelarCita',
        'eliminarCita',
        'obtenerCitasFuturasDeSerie'
      ].sort()
    );
    assert.equal(agendaController.editarCita, agendaEdicionController.editarCita);
    assert.equal(agendaController.actualizarMontoCita, agendaEdicionController.actualizarMontoCita);
    assert.equal(typeof agendaEdicionController.construirUpdatePacienteCita, 'function');

    assert.deepEqual(
      Object.keys(expedienteController).sort(),
      [
        'obtenerExpedientePaciente',
        'crearNotaExpediente',
        'editarNotaExpediente',
        'buscarEnExpediente',
        'eliminarNotaExpediente',
        'listarDirectorioPacientes',
        'eliminarPaciente'
      ].sort()
    );
    assert.equal(expedienteController.listarDirectorioPacientes, directorioPacientesController.listarDirectorioPacientes);
    assert.equal(expedienteController.eliminarPaciente, directorioPacientesController.eliminarPaciente);
    assert.equal(typeof directorioPacientesController.normalizar, 'function');

    assert.deepEqual(
      Object.keys(emailService).sort(),
      [
        'enviarConfirmacionPaciente',
        'enviarAvisoLaura',
        'enviarMensajeContacto',
        'enviarEmailResend',
        'esDominioFicticio',
        'construirPlantillaBase',
        'construirBloquePoliticasEmail'
      ].sort()
    );
    assert.equal(emailService.construirPlantillaBase, emailTemplates.construirPlantillaBase);
    assert.equal(emailService.construirBloquePoliticasEmail, emailTemplates.construirBloquePoliticasEmail);
    assert.equal(typeof emailTemplates.escapeHtml, 'function');
    assert.equal(typeof emailTemplates.construirEmailConfirmacionPaciente, 'function');
    assert.equal(typeof emailTemplates.construirEmailAvisoLaura, 'function');
    assert.equal(typeof emailTemplates.construirEmailMensajeContacto, 'function');
  });

  // --------------------------------------------------------------------------
  // 4. Invariantes CSP, XSS, UX, §6.10, ejecución clásica y cache-busting
  // --------------------------------------------------------------------------
  test('RF-1..RF-6 (6/6): Invariantes CSP, 0 iframe, 0 window.confirm, .onclick preservados, app.js vm.Script, §6.10 y ?v=1.06', () => {
    // 4.1) 0 atributos HTML inline on*= y 0 <script> inline en archivos nuevos/refactorizados
    const regexHtmlOnAttr = /<[^>]*\s+on[a-z]+\s*=\s*["']|<script\b/gi;
    const regexOnInlinePlantilla = /\bon(click|change|input|submit|keydown|keyup|blur|focus|error|load|mouseover|mouseout|mousedown|mouseup)\s*=\s*["']/gi;

    for (const file of SPEC031_ARCHIVOS) {
      const src = leer(file);
      const matchesTag = src.match(regexHtmlOnAttr) || [];
      const matchesAttr = src.match(regexOnInlinePlantilla) || [];
      assert.deepEqual(matchesTag, [], `${file} no debe contener <script> ni atributos HTML on*=`);
      assert.deepEqual(matchesAttr, [], `${file} no debe contener atributos inline on*= en plantillas`);
    }

    // 4.2) 0 referencias a iframe en detalleSesion, detalleExport y detalleEdicion
    for (const file of [
      'panel/js/expedientes/ui/detalleSesion.js',
      'panel/js/expedientes/ui/detalleExport.js',
      'panel/js/expedientes/ui/detalleEdicion.js'
    ]) {
      assert.equal(/iframe/i.test(leer(file)), false, `${file} debe tener 0 ocurrencias de iframe`);
    }
    const detalleSesionSrc = leer('panel/js/expedientes/ui/detalleSesion.js');
    assert.match(detalleSesionSrc, /export\s+function\s+abrirVentanaImpresion\s*\(/);
    assert.match(detalleSesionSrc, /window\.open\s*\(/);

    // 4.3) 0 window.confirm / confirm( en citaState, citaModalActions y citaToggleActions + .onclick preservados
    const citaStateSrc = leer('panel/js/agenda/actions/citaState.js');
    const citaModalSrc = leer('panel/js/agenda/actions/citaModalActions.js');
    const citaToggleSrc = leer('panel/js/agenda/actions/citaToggleActions.js');

    for (const [nombre, src] of [
      ['citaState.js', citaStateSrc],
      ['citaModalActions.js', citaModalSrc],
      ['citaToggleActions.js', citaToggleSrc]
    ]) {
      const sinComentarios = stripJsComments(src);
      assert.equal(/window\.confirm|\bconfirm\s*\(/i.test(sinComentarios), false, `${nombre} no debe usar window.confirm / confirm(`);
    }

    assert.match(citaStateSrc, /\bbtnSolo\.onclick\s*=/);
    assert.match(citaStateSrc, /\bbtnSerie\.onclick\s*=/);
    assert.match(citaStateSrc, /\bbtnCancelar\.onclick\s*=/);
    assert.match(citaModalSrc, /\bbtnEliminar\.onclick\s*=/);
    assert.match(citaModalSrc, /\bbtnDelDef\.onclick\s*=/);
    assert.match(citaModalSrc, /\bbtnReact\.onclick\s*=/);

    // 4.4) app.js: sin sintaxis ESM import/export, compila y ejecuta en node:vm (script clásico)
    const appSrc = leer('panel/js/app.js');
    const appSinComentarios = stripJsComments(appSrc);
    assert.equal(/\bimport\s+[^('"]/m.test(appSinComentarios), false, 'app.js no debe tener sentencias import ESM');
    assert.equal(/\bexport\s+(?:default|function|const|let|var|\{)/m.test(appSinComentarios), false, 'app.js no debe tener sentencias export ESM');

    const appScript = new vm.Script(appSrc, { filename: 'panel/js/app.js' });
    const mockWindow = {
      location: { pathname: '/panel/index.html', href: '' }
    };
    const mockDocument = {
      readyState: 'complete',
      getElementById: () => null,
      addEventListener: () => {}
    };
    const ctx = vm.createContext({
      window: mockWindow,
      document: mockDocument,
      localStorage: { getItem: () => null, removeItem: () => {} },
      console,
      API_URL: '/api',
      citasCache: [],
      terminoBusqueda: '',
      currentWeekOffset: 0,
      escapeHtml: (v) => String(v || ''),
      renderEasyTable: () => {},
      renderSwatches: () => {},
      actualizarUIFiltroDias: () => {},
      cargarNotasConsultorio: () => {}
    });
    appScript.runInContext(ctx);
    assert.equal(typeof mockWindow.initAgenda, 'function');
    assert.equal(typeof mockWindow.filtrarCitasEnTabla, 'function');
    assert.equal(typeof mockWindow.irAFechaDeCita, 'function');
    assert.equal(typeof mockWindow.limpiarBusqueda, 'function');

    // 4.5) passwordModal.js cumple §6.10 (await asegurarModal) y resuelve apiUrl de forma segura; sin duplicación en app.js/agenda/index.js
    const passwordModalSrc = leer('panel/js/agenda/ui/passwordModal.js');
    const agendaIndexSrc = leer('panel/js/agenda/index.js');

    assert.match(passwordModalSrc, /await\s+asegurarModal\(\s*['"]modalCambiarPassword['"]/);
    assert.match(passwordModalSrc, /window\.API_URL/);
    assert.match(passwordModalSrc, /typeof\s+API_URL\s*!==\s*['"]undefined['"]/);
    assert.match(passwordModalSrc, /\/api/);
    assert.equal(/\binnerHTML\b/.test(passwordModalSrc.replace(/btnSubmit\.innerHTML\s*=\s*['"][^'"]*['"]/g, '')), false);

    assert.equal(/function\s+abrirModalCambiarPassword\s*\(/.test(appSrc), false, 'app.js no debe duplicar abrirModalCambiarPassword');
    assert.equal(/function\s+cerrarModalCambiarPassword\s*\(/.test(appSrc), false, 'app.js no debe duplicar cerrarModalCambiarPassword');
    assert.equal(/function\s+abrirModalCambiarPassword\s*\(/.test(agendaIndexSrc), false, 'agenda/index.js no debe duplicar abrirModalCambiarPassword');
    assert.equal(/function\s+cerrarModalCambiarPassword\s*\(/.test(agendaIndexSrc), false, 'agenda/index.js no debe duplicar cerrarModalCambiarPassword');

    // 4.6) Cache-busting sincronizado a ?v=1.06 en panel/js/, panel/*.html, CSS y sitio público
    const archivosConCacheBust = [
      ...walkJsFiles(PANEL_JS_DIR).map((abs) => rel(abs)),
      'index.html',
      'sobre-mi.html',
      'areas-de-atencion.html',
      'experiencia.html',
      'libros.html',
      'preguntas-frecuentes.html',
      'terapias-grupales.html',
      'testimonios.html',
      'contacto.html',
      'privacidad.html',
      'panel/index.html',
      'panel/agenda.html',
      'panel/css/panel.css',
      'panel/panel.css'
    ].filter((r) => fs.existsSync(path.join(ROOT_DIR, r)));

    const versionesEncontradas = new Set();
    for (const r of archivosConCacheBust) {
      const raw = leer(r);
      const content = r.endsWith('.js') ? stripJsComments(raw) : raw;
      const matches = content.match(/[?&]v=(\d+\.\d+(?:\.\d+)?)/g) || [];
      for (const m of matches) {
        versionesEncontradas.add(m.replace(/^[?&]v=/, ''));
      }
    }
    assert.deepEqual([...versionesEncontradas], ['1.06'], `Se esperaba versión uniforme 1.06, encontrado: ${JSON.stringify([...versionesEncontradas])}`);
  });
});
