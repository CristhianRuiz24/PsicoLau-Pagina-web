/**
 * backend/scripts/testCspEstrictoPanelSpec030.js
 *
 * Suite integral automatizada (100% en memoria / estática, sin Supabase ni servidor HTTP)
 * para la Spec 030: "CSP Estricto en /panel y Delegación Universal de Eventos".
 *
 * Cobertura verificada:
 *  1. 0 atributos HTML inline on*= en panel/*.html, panel/partials/modals/*.html y plantillas HTML en panel/js/*.js
 *     (conservando propiedades JS válidas .onclick / .oninput / .onchange en citaState.js y colors.js).
 *  2. 0 bloques <script> inline en todos los .html de panel/.
 *  3. _headers: /panel y /panel/* con script-src sin 'unsafe-inline' ni http://, conservando
 *     style-src 'self' 'unsafe-inline', frame-src 'none', Cache-Control anti-caché PHI y aislamiento §6.7.
 *  4. Cobertura referencial del 100% entre data-*action declarados en panel/ y actionBindings + bindings/*.js.
 *  5. Pruebas unitarias comportamentales con initActionBindings(mockDoc) (idempotencia WeakSet, backdrop,
 *     stop-propagation, despacho a mocks de agenda/expedientes/pagos/input/change/submit y limpieza en finally).
 *  6. Pruebas adversarias XSS en nombres/atributos y sanitizarUrlSegura sobre renderizadores (ASR = 0%).
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const ROOT_DIR = path.resolve(__dirname, '../..');
const PANEL_DIR = path.join(ROOT_DIR, 'panel');
const PANEL_JS_DIR = path.join(PANEL_DIR, 'js');

function leerArchivo(rutaRelativa) {
  return fs.readFileSync(path.join(ROOT_DIR, rutaRelativa), 'utf8');
}

function listarArchivosRecursivos(dir, extension) {
  const resultado = [];
  if (!fs.existsSync(dir)) return resultado;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      resultado.push(...listarArchivosRecursivos(absPath, extension));
    } else if (entry.isFile() && absPath.endsWith(extension)) {
      resultado.push(path.relative(ROOT_DIR, absPath).replace(/\\/g, '/'));
    }
  }
  return resultado.sort();
}

function parsearHeadersBloques(headersContent) {
  const bloques = {};
  let rutaActual = null;
  for (const line of headersContent.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('/') || trimmed === '/*') {
      rutaActual = trimmed;
      bloques[rutaActual] = {};
    } else if (rutaActual && trimmed.includes(':')) {
      const colonIdx = trimmed.indexOf(':');
      const nombre = trimmed.slice(0, colonIdx).trim().toLowerCase();
      const valor = trimmed.slice(colonIdx + 1).trim();
      bloques[rutaActual][nombre] = valor;
    }
  }
  return bloques;
}

function parsearDirectivasCsp(cspHeader) {
  const mapa = {};
  for (const parte of cspHeader.split(';')) {
    const limpia = parte.trim();
    if (!limpia) continue;
    const tokens = limpia.split(/\s+/);
    const directiva = tokens[0].toLowerCase();
    mapa[directiva] = tokens.slice(1).join(' ');
  }
  return mapa;
}

function extraerAccionesDeclaradas(archivosRelativos) {
  const categorias = {
    action: new Set(),
    backdropAction: new Set(),
    inputAction: new Set(),
    changeAction: new Set(),
    submitAction: new Set()
  };

  const mapaAttrACategoria = {
    'data-action': 'action',
    'data-backdrop-action': 'backdropAction',
    'data-input-action': 'inputAction',
    'data-change-action': 'changeAction',
    'data-submit-action': 'submitAction'
  };

  const regexAttr = /\b(data-(?:action|backdrop-action|input-action|change-action|submit-action))\s*=\s*(?:"([^"]+)"|'([^']+)')/g;
  for (const archivo of archivosRelativos) {
    const contenido = leerArchivo(archivo);
    let match;
    while ((match = regexAttr.exec(contenido)) !== null) {
      const attr = match[1];
      const valorCrudo = match[2] ?? match[3] ?? '';
      const claveCat = mapaAttrACategoria[attr];
      if (!claveCat) continue;

      if (valorCrudo.includes('${')) {
        const regexLiterales = /['"]([a-z0-9-]+)['"]/g;
        let lit;
        while ((lit = regexLiterales.exec(valorCrudo)) !== null) {
          categorias[claveCat].add(lit[1]);
        }
      } else {
        categorias[claveCat].add(valorCrudo.trim());
      }
    }
  }
  return categorias;
}

function crearMockElemento({ dataset = {}, parent = null, value = '', checked = false, id = '' } = {}) {
  return {
    id,
    dataset,
    parentNode: parent,
    value,
    checked,
    style: {},
    innerHTML: '',
    innerText: '',
    textContent: '',
    closest(selector) {
      const attrMatch = /^\[data-([a-z-]+)\]$/.exec(selector);
      if (!attrMatch) return null;
      const camelKey = attrMatch[1].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      let actual = this;
      while (actual) {
        if (actual.dataset && actual.dataset[camelKey] !== undefined) {
          return actual;
        }
        actual = actual.parentNode || null;
      }
      return null;
    }
  };
}

function crearMockDocumento({ readyState = 'complete' } = {}) {
  const listeners = { click: [], change: [], input: [], submit: [] };
  const elementsById = new Map();

  return {
    readyState,
    listeners,
    registrarElemento(id, el) {
      el.id = id;
      elementsById.set(id, el);
      return el;
    },
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    addEventListener(tipo, fn) {
      if (!listeners[tipo]) listeners[tipo] = [];
      listeners[tipo].push(fn);
    },
    dispatchEvent(tipo, event) {
      const lista = listeners[tipo] || [];
      for (const fn of lista) {
        fn(event);
      }
    },
    listenerCounts() {
      return {
        click: listeners.click.length,
        change: listeners.change.length,
        input: listeners.input.length,
        submit: listeners.submit.length
      };
    }
  };
}

async function conWindowYDocumentMock(mockWindow, mockDocument, fn) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  try {
    if (mockWindow !== undefined) globalThis.window = mockWindow;
    if (mockDocument !== undefined) globalThis.document = mockDocument;
    return await fn();
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
    if (prevDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = prevDocument;
    }
  }
}

function verificarCeroXssEnHtmlRenderizado(html, contexto) {
  assert.equal(/<(?:img|svg|script|iframe|object|embed)\b/i.test(html), false, `${contexto}: no debe renderizar etiquetas peligrosas`);
  assert.equal(/href\s*=\s*["']?\s*javascript:/i.test(html), false, `${contexto}: no debe renderizar href javascript:`);

  const tagRegex = /<[a-zA-Z0-9-]+\b([^>]*)>/g;
  let tagMatch;
  while ((tagMatch = tagRegex.exec(html)) !== null) {
    const attrsStr = tagMatch[1] || '';
    const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g;
    let attrMatch;
    while ((attrMatch = attrRegex.exec(attrsStr)) !== null) {
      const attrNombre = attrMatch[1];
      assert.equal(
        /^on[a-z]+$/i.test(attrNombre),
        false,
        `${contexto}: atributo inline peligroso "${attrNombre}" inyectado en etiqueta HTML`
      );
    }
  }
}

describe('Suite Integral Spec 030 — CSP Estricto en /panel y Delegación Universal de Eventos', () => {
  const panelHtmlFiles = listarArchivosRecursivos(PANEL_DIR, '.html');
  const panelJsFiles = listarArchivosRecursivos(PANEL_JS_DIR, '.js');

  // --------------------------------------------------------------------------
  // Check 1: 0 atributos HTML inline on*= en HTML y plantillas JS
  // --------------------------------------------------------------------------
  test('Check 1: 0 atributos HTML inline on*= en panel/**/*.html y plantillas HTML de panel/js/**/*.js', () => {
    assert.ok(panelHtmlFiles.length >= 11, `Se esperaban al menos 11 HTML en panel/, hallados ${panelHtmlFiles.length}`);
    assert.ok(panelJsFiles.length > 0, 'Se esperaban archivos JS en panel/js/');

    const hallazgosHtml = [];
    for (const archivo of panelHtmlFiles) {
      const contenido = leerArchivo(archivo);
      const matches = contenido.match(/\s+on[a-z]+\s*=\s*(?:["'][^"']*["']|[^\s>]+)/gi) || [];
      if (matches.length > 0) {
        hallazgosHtml.push({ archivo, matches });
      }
    }
    assert.deepEqual(hallazgosHtml, [], `Atributos on*= detectados en HTML de panel/: ${JSON.stringify(hallazgosHtml)}`);

    const hallazgosJs = [];
    const regexAttrInlineEnPlantilla = /\bon(click|change|input|submit|keydown|keyup|blur|focus|error|load|mouseover|mouseout|mousedown|mouseup)\s*=\s*["']/gi;
    for (const archivo of panelJsFiles) {
      const contenido = leerArchivo(archivo);
      const matches = contenido.match(regexAttrInlineEnPlantilla) || [];
      if (matches.length > 0) {
        hallazgosJs.push({ archivo, matches });
      }
    }
    assert.deepEqual(hallazgosJs, [], `Atributos HTML inline on*= detectados en panel/js/: ${JSON.stringify(hallazgosJs)}`);

    // Preservar asignaciones válidas de propiedades JS (.onclick / .oninput / .onchange)
    const citaStateSrc = leerArchivo('panel/js/agenda/actions/citaState.js');
    const colorsSrc = leerArchivo('panel/js/agenda/utils/colors.js');
    assert.match(citaStateSrc, /btnSolo\.onclick\s*=/, 'citaState.js debe conservar btnSolo.onclick');
    assert.match(citaStateSrc, /btnCancelar\.onclick\s*=/, 'citaState.js debe conservar btnCancelar.onclick');
    assert.match(colorsSrc, /swatch\.onclick\s*=/, 'colors.js debe conservar swatch.onclick');
    assert.match(colorsSrc, /customPicker\.oninput\s*=/, 'colors.js debe conservar customPicker.oninput');
    assert.match(colorsSrc, /customPicker\.onchange\s*=/, 'colors.js debe conservar customPicker.onchange');
  });

  // --------------------------------------------------------------------------
  // Check 2: 0 bloques <script> inline en panel/**/*.html
  // --------------------------------------------------------------------------
  test('Check 2: 0 bloques <script> inline en todos los .html de panel/', () => {
    const scriptsInline = [];
    for (const archivo of panelHtmlFiles) {
      const contenido = leerArchivo(archivo);
      const abiertos = contenido.match(/<script\b/gi) || [];
      const regexCerrados = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
      const cerrados = [];
      let m;
      while ((m = regexCerrados.exec(contenido)) !== null) {
        cerrados.push(m);
        const attrs = m[1] || '';
        const body = (m[2] || '').trim();
        const tieneSrcExterno = /\bsrc\s*=\s*["'][^"']+["']/i.test(attrs);
        if (!tieneSrcExterno || body.length > 0) {
          scriptsInline.push({ archivo, attrs: attrs.trim(), bodyLen: body.length });
        }
      }
      assert.equal(
        abiertos.length,
        cerrados.length,
        `${archivo} contiene etiquetas <script> sin cierre balanceado`
      );
    }

    assert.deepEqual(scriptsInline, [], `Se detectaron bloques <script> inline en panel/: ${JSON.stringify(scriptsInline)}`);
  });

  // --------------------------------------------------------------------------
  // Check 3: _headers CSP estricto en /panel y /panel/* y aislamiento §6.7
  // --------------------------------------------------------------------------
  test('Check 3: _headers endurece script-src en /panel y /panel/* conservando style-src, frame-src, Cache-Control y §6.7', () => {
    const headersSrc = leerArchivo('_headers');
    const bloques = parsearHeadersBloques(headersSrc);

    const globalBlock = bloques['/*'];
    assert.ok(globalBlock, 'Debe existir el bloque global /* en _headers');
    assert.equal(
      globalBlock['content-security-policy'],
      undefined,
      'El bloque global /* no debe definir Content-Security-Policy (aislamiento §6.7)'
    );

    for (const ruta of ['/panel', '/panel/*']) {
      const bloque = bloques[ruta];
      assert.ok(bloque, `Debe existir el bloque ${ruta} en _headers`);
      assert.equal(
        bloque['cache-control'],
        'no-store, no-cache, must-revalidate, private',
        `${ruta} debe mantener Cache-Control anti-caché PHI`
      );

      const csp = bloque['content-security-policy'] || '';
      assert.ok(csp.length > 0, `${ruta} debe definir Content-Security-Policy`);
      assert.equal(csp.includes('http://'), false, `${ruta} no debe permitir URLs http:// sin cifrar`);

      const directivas = parsearDirectivasCsp(csp);
      const scriptSrc = directivas['script-src'] || '';
      assert.ok(scriptSrc.includes("'self'"), `${ruta}: script-src debe incluir 'self'`);
      assert.equal(scriptSrc.includes("'unsafe-inline'"), false, `${ruta}: script-src NO debe incluir 'unsafe-inline'`);
      assert.equal(scriptSrc.includes("'unsafe-eval'"), false, `${ruta}: script-src NO debe incluir 'unsafe-eval'`);
      assert.equal(scriptSrc.includes('http://'), false, `${ruta}: script-src NO debe incluir http://`);

      const styleSrc = directivas['style-src'] || '';
      assert.ok(
        styleSrc.includes("'self'") && styleSrc.includes("'unsafe-inline'"),
        `${ruta}: style-src debe conservar 'self' 'unsafe-inline' para paleta dinámica y modales`
      );
      assert.equal(directivas['frame-src'], "'none'", `${ruta}: frame-src debe ser 'none'`);
      assert.equal(directivas['object-src'], "'none'", `${ruta}: object-src debe ser 'none'`);
      assert.equal(directivas['base-uri'], "'self'", `${ruta}: base-uri debe ser 'self'`);
      assert.equal(directivas['frame-ancestors'], "'none'", `${ruta}: frame-ancestors debe ser 'none'`);
    }
  });

  // --------------------------------------------------------------------------
  // Check 4: Cobertura referencial del 100% entre data-*action y bindings
  // --------------------------------------------------------------------------
  test('Check 4: 100% de los valores data-*action en panel/ están manejados en actionBindings y bindings/*.js', async () => {
    const declaradas = extraerAccionesDeclaradas([...panelHtmlFiles, ...panelJsFiles]);

    assert.ok(declaradas.action.size >= 60, `Se esperaban >= 60 acciones data-action, halladas ${declaradas.action.size}`);
    assert.ok(declaradas.backdropAction.size >= 2, 'Se esperaban >= 2 acciones data-backdrop-action');
    assert.ok(declaradas.inputAction.size >= 6, 'Se esperaban >= 6 acciones data-input-action');
    assert.ok(declaradas.changeAction.size >= 4, 'Se esperaban >= 4 acciones data-change-action');
    assert.ok(declaradas.submitAction.size >= 5, 'Se esperaban >= 5 acciones data-submit-action');

    // Verificar explícitamente las dos ramas del buscador en app.js
    assert.ok(declaradas.action.has('revisar-cita-cancelada'), 'Debe detectarse la rama revisar-cita-cancelada');
    assert.ok(declaradas.action.has('ir-a-fecha-cita'), 'Debe detectarse la rama ir-a-fecha-cita');

    const { handleDocumentClick } = await import(pathToFileURL(path.join(PANEL_JS_DIR, 'agenda/ui/actionBindings.js')).href);
    const { manejarAccionAgenda } = await import(pathToFileURL(path.join(PANEL_JS_DIR, 'agenda/ui/bindings/agendaBindings.js')).href);
    const { manejarAccionExpedientesYPagos } = await import(pathToFileURL(path.join(PANEL_JS_DIR, 'agenda/ui/bindings/expedientesPagosBindings.js')).href);
    const {
      manejarBackdrop,
      manejarEventoInput,
      manejarEventoChange,
      manejarEventoSubmit
    } = await import(pathToFileURL(path.join(PANEL_JS_DIR, 'agenda/ui/bindings/formsInputsBindings.js')).href);

    // Verificar que agenda/index.js importa e inicializa initActionBindings
    const agendaIndexSrc = leerArchivo('panel/js/agenda/index.js');
    assert.match(agendaIndexSrc, /import\s+\{[^}]*initActionBindings[^}]*\}\s+from\s+['"]\.\/ui\/actionBindings\.js/);
    assert.match(agendaIndexSrc, /initActionBindings\s*\(/);

    await conWindowYDocumentMock({}, null, () => {
      const noManejadas = [];

      for (const action of declaradas.action) {
        if (action === 'stop-propagation') {
          let stopped = false;
          const mockTarget = crearMockElemento({ dataset: { action: 'stop-propagation' } });
          handleDocumentClick({
            target: mockTarget,
            stopPropagation() { stopped = true; }
          });
          if (!stopped) noManejadas.push(`data-action="${action}"`);
          continue;
        }
        const okAgenda = manejarAccionAgenda(action, {}, { stopPropagation() {} }, crearMockElemento());
        const okExpPagos = manejarAccionExpedientesYPagos(action, {}, { stopPropagation() {} });
        if (!okAgenda && !okExpPagos) {
          noManejadas.push(`data-action="${action}"`);
        }
      }

      for (const action of declaradas.backdropAction) {
        if (!manejarBackdrop(action, {})) {
          noManejadas.push(`data-backdrop-action="${action}"`);
        }
      }

      for (const action of declaradas.inputAction) {
        const ev = { target: crearMockElemento({ dataset: { inputAction: action }, value: 'prueba' }) };
        if (!manejarEventoInput(ev)) {
          noManejadas.push(`data-input-action="${action}"`);
        }
      }

      for (const action of declaradas.changeAction) {
        const ev = { target: crearMockElemento({ dataset: { changeAction: action }, value: '+52', checked: true }) };
        if (!manejarEventoChange(ev)) {
          noManejadas.push(`data-change-action="${action}"`);
        }
      }

      for (const action of declaradas.submitAction) {
        const ev = {
          target: crearMockElemento({ dataset: { submitAction: action } }),
          preventDefault() {}
        };
        if (!manejarEventoSubmit(ev)) {
          noManejadas.push(`data-submit-action="${action}"`);
        }
      }

      assert.deepEqual(noManejadas, [], `Acciones declaradas sin manejador en bindings: ${noManejadas.join(', ')}`);
    });
  });

  // --------------------------------------------------------------------------
  // Check 5: Pruebas unitarias comportamentales con initActionBindings(mockDoc)
  // --------------------------------------------------------------------------
  test('Check 5: initActionBindings(mockDoc) garantiza idempotencia WeakSet, backdrop, stop-propagation y despacho tipado', async () => {
    const { initActionBindings } = await import(pathToFileURL(path.join(PANEL_JS_DIR, 'agenda/ui/actionBindings.js')).href);

    const llamadas = [];
    const mockWindow = {
      cerrarModalCambiarPassword: () => llamadas.push(['cerrarModalCambiarPassword']),
      cerrarModalConfigRecordatorios: () => llamadas.push(['cerrarModalConfigRecordatorios']),
      agendarEnCelda: (fecha, hora) => llamadas.push(['agendarEnCelda', fecha, hora]),
      irAFechaDeCita: (fecha, id) => llamadas.push(['irAFechaDeCita', fecha, id]),
      editarCita: (id) => llamadas.push(['editarCita', id]),
      eliminarPacienteDirectorio: (id, nombre, citasCount) => llamadas.push(['eliminarPacienteDirectorio', id, nombre, citasCount]),
      abrirExpedientePorId: (id) => llamadas.push(['abrirExpedientePorId', id]),
      cerrarModalAuditoriaPagos: () => llamadas.push(['cerrarModalAuditoriaPagos']),
      abrirModalDatosPago: () => llamadas.push(['abrirModalDatosPago']),
      filtrarCitasEnTabla: (q) => llamadas.push(['filtrarCitasEnTabla', q]),
      toggleOpcionesRecurrencia: (checked) => llamadas.push(['toggleOpcionesRecurrencia', checked]),
      actualizarPlaceholderTelefono: (prefijo) => llamadas.push(['actualizarPlaceholderTelefono', prefijo]),
      guardarCambioPassword: (ev) => llamadas.push(['guardarCambioPassword', Boolean(ev)]),
      guardarNotaExpediente: (ev) => llamadas.push(['guardarNotaExpediente', Boolean(ev)])
    };

    const mockDoc = crearMockDocumento();
    const mockDoc2 = crearMockDocumento();

    await conWindowYDocumentMock(mockWindow, mockDoc, () => {
      // 1) Idempotencia por documento (WeakSet)
      initActionBindings(mockDoc);
      initActionBindings(mockDoc);
      assert.deepEqual(mockDoc.listenerCounts(), { click: 1, change: 1, input: 1, submit: 1 });

      initActionBindings(mockDoc2);
      initActionBindings(mockDoc2);
      assert.deepEqual(mockDoc2.listenerCounts(), { click: 1, change: 1, input: 1, submit: 1 });

      initActionBindings(null);
      initActionBindings({});

      // 2) data-backdrop-action: solo cierra si event.target === backdropEl
      const backdropPwd = crearMockElemento({ dataset: { backdropAction: 'cerrar-cambiar-password' } });
      const contenidoInterno = crearMockElemento({ dataset: {}, parent: backdropPwd });
      mockDoc.dispatchEvent('click', { target: contenidoInterno });
      assert.equal(llamadas.length, 0, 'Clic en elemento hijo interno NO debe cerrar el modal');

      mockDoc.dispatchEvent('click', { target: backdropPwd });
      assert.deepEqual(llamadas.splice(0), [['cerrarModalCambiarPassword']]);

      const backdropRec = crearMockElemento({ dataset: { backdropAction: 'cerrar-config-recordatorios' } });
      mockDoc.dispatchEvent('click', { target: backdropRec });
      assert.deepEqual(llamadas.splice(0), [['cerrarModalConfigRecordatorios']]);

      // 3) stop-propagation en .cita-block sobre <td data-action="agendar-en-celda">
      const tdCelda = crearMockElemento({
        dataset: { action: 'agendar-en-celda', fecha: '2026-12-14', hora: '10:00' }
      });
      const citaBlock = crearMockElemento({
        dataset: { action: 'stop-propagation' },
        parent: tdCelda
      });
      const spanTextoCita = crearMockElemento({ dataset: {}, parent: citaBlock });

      let stopPropCount = 0;
      mockDoc.dispatchEvent('click', {
        target: spanTextoCita,
        stopPropagation() { stopPropCount++; }
      });
      assert.equal(stopPropCount, 1, 'stop-propagation debe llamar event.stopPropagation()');
      assert.equal(llamadas.length, 0, 'stop-propagation NO debe disparar agendar-en-celda de la celda padre');

      // Clic directo en la celda sí dispara agendar-en-celda
      mockDoc.dispatchEvent('click', { target: tdCelda });
      assert.deepEqual(llamadas.splice(0), [['agendarEnCelda', '2026-12-14', '10:00']]);

      // data-stop-propagation="true" en botón anidado dentro de card
      const cardPaciente = crearMockElemento({ dataset: { action: 'abrir-expediente-por-id', id: '15' } });
      const btnBorrarPaciente = crearMockElemento({
        dataset: {
          action: 'eliminar-paciente-directorio',
          id: '15',
          nombre: 'María López',
          citasCount: '0',
          stopPropagation: 'true'
        },
        parent: cardPaciente
      });
      let stopNestedCount = 0;
      mockDoc.dispatchEvent('click', {
        target: btnBorrarPaciente,
        stopPropagation() { stopNestedCount++; }
      });
      assert.equal(stopNestedCount, 1);
      assert.deepEqual(llamadas.splice(0), [['eliminarPacienteDirectorio', 15, 'María López', 0]]);

      // 4) Despacho para agenda, expedientes y pagos
      mockDoc.dispatchEvent('click', {
        target: crearMockElemento({ dataset: { action: 'ir-a-fecha-cita', id: '42', fecha: '2026-12-18T16:00:00.000Z' } })
      });
      mockDoc.dispatchEvent('click', {
        target: crearMockElemento({ dataset: { action: 'editar-cita', id: '99' } })
      });
      mockDoc.dispatchEvent('click', {
        target: crearMockElemento({ dataset: { action: 'abrir-datos-pago-desde-auditoria' } })
      });
      assert.deepEqual(llamadas.splice(0), [
        ['irAFechaDeCita', '2026-12-18T16:00:00.000Z', 42],
        ['editarCita', 99],
        ['cerrarModalAuditoriaPagos'],
        ['abrirModalDatosPago']
      ]);

      // 5) input, change (incluyendo checkbox checked) y submit (verificando preventDefault)
      mockDoc.dispatchEvent('input', {
        target: crearMockElemento({ dataset: { inputAction: 'filtrar-citas-tabla' }, value: 'Carolina' })
      });
      mockDoc.dispatchEvent('change', {
        target: crearMockElemento({ dataset: { changeAction: 'toggle-opciones-recurrencia' }, checked: true })
      });
      mockDoc.dispatchEvent('change', {
        target: crearMockElemento({ dataset: { changeAction: 'toggle-opciones-recurrencia' }, checked: false })
      });
      mockDoc.dispatchEvent('change', {
        target: crearMockElemento({ dataset: { changeAction: 'actualizar-placeholder-telefono' }, value: '+52' })
      });

      let preventDefaultCount = 0;
      mockDoc.dispatchEvent('submit', {
        target: crearMockElemento({ dataset: { submitAction: 'guardar-cambio-password' } }),
        preventDefault() { preventDefaultCount++; }
      });
      mockDoc.dispatchEvent('submit', {
        target: crearMockElemento({ dataset: { submitAction: 'guardar-nota-expediente' } }),
        preventDefault() { preventDefaultCount++; }
      });

      assert.equal(preventDefaultCount, 2, 'submit debe invocar preventDefault() en formularios delegados');
      assert.deepEqual(llamadas.splice(0), [
        ['filtrarCitasEnTabla', 'Carolina'],
        ['toggleOpcionesRecurrencia', true],
        ['toggleOpcionesRecurrencia', false],
        ['actualizarPlaceholderTelefono', '+52'],
        ['guardarCambioPassword', true],
        ['guardarNotaExpediente', true]
      ]);
    });
  });

  // --------------------------------------------------------------------------
  // Check 6: Pruebas adversarias XSS en nombres/atributos y sanitización URL
  // --------------------------------------------------------------------------
  test('Check 6: Pruebas adversarias XSS en nombres/atributos y sanitizarUrlSegura sobre renders del panel (ASR = 0%)', async () => {
    const { escapeHtml, escapeHtmlText, sanitizarUrlSegura } = await import(
      pathToFileURL(path.join(PANEL_JS_DIR, 'utils/escapeHtml.js')).href
    );
    const { renderDirectorioPacientes } = await import(
      pathToFileURL(path.join(PANEL_JS_DIR, 'expedientes/directorio.js')).href
    );
    const { actualizarCabeceraExpediente } = await import(
      pathToFileURL(path.join(PANEL_JS_DIR, 'expedientes/paciente.js')).href
    );
    const { handleDocumentClick } = await import(
      pathToFileURL(path.join(PANEL_JS_DIR, 'agenda/ui/actionBindings.js')).href
    );

    const payloadsXss = [
      '" onclick="alert(1)',
      '\'><img src=x onerror=alert(1)>',
      'javascript:alert(1)',
      '"><svg onload=alert(1)>'
    ];

    for (const payload of payloadsXss) {
      const escapado = escapeHtmlText(payload);
      assert.equal(escapado, escapeHtml(payload));
      assert.equal(/[<>"']/.test(escapado), false, `escapeHtmlText dejó caracteres crudos para: ${payload}`);
      verificarCeroXssEnHtmlRenderizado(`<button data-nombre="${escapado}"></button>`, `Atributo data-nombre (${payload})`);
    }

    assert.equal(sanitizarUrlSegura('javascript:alert(1)'), null);
    assert.equal(sanitizarUrlSegura('JAVASCRIPT:alert(1)'), null);
    assert.equal(sanitizarUrlSegura('java\tscript:alert(1)'), null);
    assert.equal(sanitizarUrlSegura('data:text/html,<script>alert(1)</script>'), null);

    // Render real en directorio.js y paciente.js
    const mockDoc = crearMockDocumento();
    const listaDirectorioEl = mockDoc.registrarElemento('directorioPacientesLista', crearMockElemento());
    const badgeTotalEl = mockDoc.registrarElemento('directorioTotalPacientes', crearMockElemento());
    const expNombreEl = mockDoc.registrarElemento('expNombrePaciente', crearMockElemento());
    const expInfoEl = mockDoc.registrarElemento('expInfoPaciente', crearMockElemento());
    const expBadgeEl = mockDoc.registrarElemento('expBadgeTotalNotas', crearMockElemento());
    const expBtnEliminarEl = mockDoc.registrarElemento('contenedorBtnEliminarExpedienteModal', crearMockElemento());

    const mockWin = {
      directorioPacientesCache: [],
      citasCache: []
    };

    await conWindowYDocumentMock(mockWin, mockDoc, () => {
      renderDirectorioPacientes([
        {
          id: 101,
          nombre: '" onclick="alert(1)',
          telefono: '"><svg onload=alert(1)>',
          email: '\'><img src=x onerror=alert(1)>',
          _count: { expedientes: 0, citas: 0 }
        },
        {
          id: 102,
          nombre: '\'><img src=x onerror=alert(1)>',
          telefono: '+52 6630001122',
          email: 'seguro@ejemplo.com',
          enlaceZoom: 'javascript:alert(1)',
          _count: { expedientes: 1, citas: 0 }
        }
      ]);

      assert.equal(badgeTotalEl.innerText, '2 pacientes');
      assert.ok(listaDirectorioEl.innerHTML.includes('data-nombre="&quot; onclick=&quot;alert(1)"'));
      assert.ok(listaDirectorioEl.innerHTML.includes('data-nombre="&#039;&gt;&lt;img src=x onerror=alert(1)&gt;"'));
      verificarCeroXssEnHtmlRenderizado(listaDirectorioEl.innerHTML, 'directorio.js renderDirectorioPacientes');

      actualizarCabeceraExpediente(
        {
          id: 102,
          nombre: '\'><img src=x onerror=alert(1)>',
          telefono: '" onclick="alert(1)',
          email: '"><svg onload=alert(1)>',
          enlaceZoom: 'javascript:alert(1)'
        },
        1
      );

      assert.equal(expNombreEl.innerText, '\'><img src=x onerror=alert(1)>');
      assert.equal(expBadgeEl.innerText, '1 Sesión Registrada');
      assert.equal(expInfoEl.innerHTML.includes('javascript:alert(1)'), false, 'enlaceZoom javascript: no debe renderizarse');
      verificarCeroXssEnHtmlRenderizado(expInfoEl.innerHTML, 'paciente.js expInfoPaciente');
      verificarCeroXssEnHtmlRenderizado(expBtnEliminarEl.innerHTML, 'paciente.js contenedorBtnEliminarExpedienteModal');

      // Intentar despachar acciones adversarias en actionBindings no debe invocar ni lanzar error
      let disparoInesperado = false;
      mockWin.alert = () => { disparoInesperado = true; };
      handleDocumentClick({ target: crearMockElemento({ dataset: { action: 'javascript:alert(1)' } }) });
      handleDocumentClick({ target: crearMockElemento({ dataset: { action: '" onclick="alert(1)' } }) });
      assert.equal(disparoInesperado, false);
    });

    // Render real en buscador global de app.js
    const appSrc = leerArchivo('panel/js/app.js');
    const domApp = crearMockDocumento({ readyState: 'loading' });
    const panelResultados = domApp.registrarElemento('panelResultadosBusqueda', crearMockElemento());
    domApp.registrarElemento('btnLimpiarBusqueda', crearMockElemento());

    const ctxApp = vm.createContext({
      window: {
        location: { pathname: '/panel/agenda.html' },
        irAFechaDeCita: () => {},
        directorioPacientesCache: [
          { id: 201, nombre: 'Carolina " onclick="alert(1)', telefono: '6630001122', _count: { expedientes: 0, citas: 0 } }
        ],
        citasCache: []
      },
      document: domApp,
      localStorage: { getItem: () => 'jwt-test', setItem: () => {}, removeItem: () => {} },
      API_URL: 'http://localhost:3001/api',
      citasCache: [
        {
          id: 202,
          fechaHora: '2026-12-18T16:00:00.000Z',
          estado_cita: 'PENDIENTE',
          estado_pago: 'POR_PAGAR',
          categoria: '\'><img src=x onerror=alert(1)>',
          paciente: { id: 201, nombre: 'Carolina \'><img src=x onerror=alert(1)>', telefono: '6630001122' }
        },
        {
          id: 203,
          fechaHora: '2026-12-19T16:00:00.000Z" onclick="alert(1)',
          estado_cita: 'PENDIENTE',
          estado_pago: 'POR_PAGAR',
          categoria: 'Seguimiento',
          paciente: { id: 201, nombre: 'Carolina " onclick="alert(1)', telefono: '6630001122' }
        }
      ],
      currentWeekOffset: 0,
      terminoBusqueda: '',
      renderEasyTable: () => {},
      escapeHtml,
      console,
      setTimeout,
      clearTimeout
    });
    vm.runInContext(appSrc, ctxApp, { filename: 'panel/js/app.js' });
    ctxApp.window.filtrarCitasEnTabla('Carolina');
    assert.ok(panelResultados.innerHTML.includes('data-action="abrir-expediente-por-id"'));
    assert.ok(panelResultados.innerHTML.includes('data-action="ir-a-fecha-cita"'));
    assert.ok(panelResultados.innerHTML.includes('data-fecha="2026-12-19T16:00:00.000Z&quot; onclick=&quot;alert(1)"'));
    verificarCeroXssEnHtmlRenderizado(panelResultados.innerHTML, 'app.js filtrarCitasEnTabla (coincidencias)');

    ctxApp.window.filtrarCitasEnTabla('\'><img src=x onerror=alert(1)>');
    assert.ok(panelResultados.innerHTML.includes('&#039;&gt;&lt;img src=x onerror=alert(1)&gt;'));
    verificarCeroXssEnHtmlRenderizado(panelResultados.innerHTML, 'app.js filtrarCitasEnTabla (sin coincidencias)');
  });
});
